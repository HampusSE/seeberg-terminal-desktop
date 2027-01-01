import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditStart, evaluateGrid, frame, grid } from "../experiments/signal-grid.mjs";
import { receipt, record, verify } from "../experiments/signal-receipt.mjs";
import { collect, plan } from "../experiments/signal-session.mjs";
import { summary } from "../experiments/signal-summary.mjs";
import { recentActivity } from "../experiments/signal-activity.mjs";
import { byEventTime, pair } from "../experiments/signal-time.mjs";

const start = Date.parse("2026-12-29T17:00:00+01:00");
function sample(n, equal = false) {
  return Array.from({ length: n }, (_, i) => {
    const fetched = start + i * 60000;
    return {
      fetched,
      expected: 3,
      source: "avanza-public",
      freshness: "unverified",
      rows: ["203", "12", "9"].map((book, j) => {
        const direction = equal ? 0 : j - 1;
        const price = (1000 + direction * i) / 10;
        return {
          venue: "XSTO",
          currency: "SEK",
          time: fetched - 940000,
          book,
          price,
          day: direction,
          bid: price - 0.05,
          ask: price + 0.05,
          turnover: 2000000 + (10 + direction) * i * 1000,
        };
      }),
    };
  });
}
test("10 000 unika regel-id och parametrar i stabil ordning", () => {
  const g = grid();
  assert.equal(g.length, 10000);
  assert.equal(new Set(g.map((r) => r.id)).size, 10000);
  assert.equal(new Set(g.map(({ id, ...rest }) => JSON.stringify(rest))).size, 10000);
  assert.equal(g[0].id, "S00001");
  assert.equal(g.at(-1).id, "S10000");
});
test("Lika poäng väljer lägsta numeriska id, lika resultat väljer lägsta regel-id", () => {
  const frames = sample(19, true);
  const a = evaluateGrid(frames, { detail: true });
  assert.equal(a.uniquePaths, 1);
  assert.equal(a.uniqueBooks, 1);
  assert.equal(a.byRule.length, 10000);
  assert.equal(a.fit.complete, 10000);
  assert.equal(a.fit.sameBest, 10000);
  assert.equal(a.fit.choice.id, "S00001");
  assert.equal(a.audit.metrics.n, 1);
  assert.equal(a.audit.metrics.meanBps, 0);
  assert.ok(a.audit.metrics.meanBidVsAskBps < 0);
  assert.equal(a.history[0].controlBps, 0);
  assert.deepEqual(a.history[0].selections, [["9", 10000]]);
  assert.equal(a.signals, 130000);
  assert.equal(a.scored, 100000);
  assert.equal(a.pending, 30000);
  assert.equal(a.missing, 0);
  assert.equal(a.researchOnly, true);
  assert.equal(a.freshness, "unverified");
});
test("Utfallet är okänt tills tre nya bilder finns. Urvalet går inte tillbaka i tiden", () => {
  const snapshots = sample(19);
  const first = evaluateGrid(snapshots.slice(0, 7));
  assert.equal(first.pending, 10000);
  assert.equal(first.scored, 0);
  assert.equal(first.fit.choice, null);
  const locked = evaluateGrid(snapshots.slice(0, auditStart));
  assert.ok(locked.fit.choice);
  assert.equal(locked.fit.metrics.n, 6);
  assert.equal(locked.audit.metrics.n, 0);
  assert.equal(locked.fit.lockedAt, snapshots[14].fetched);
  assert.equal(evaluateGrid(snapshots.slice(0, 14)).fit.choice, null);
  const a = evaluateGrid(snapshots);
  assert.equal(a.audit.decisions[0].index, 15);
  assert.equal(a.audit.decisions[0].target, snapshots[18].fetched);
  assert.deepEqual(a.history[0].selections, first.history[0].selections);
  const changed = structuredClone(snapshots);
  for (const r of changed[18].rows) r.price *= 0.9;
  const b = evaluateGrid(changed);
  assert.deepEqual(b.fit, locked.fit);
  assert.deepEqual(a.fit, locked.fit);
  assert.equal(b.audit.decisions[0].book, a.audit.decisions[0].book);
  assert.ok(b.audit.metrics.meanBps < a.audit.metrics.meanBps);
});
test("Saknat utfall räknas aldrig som oförändrad kurs eller som en ny kandidat", () => {
  const frames = sample(16, true);
  frames[9].rows[2].time = frames[6].rows[2].time;
  const a = evaluateGrid(frames);
  assert.equal(a.history[0].priced, 2);
  assert.deepEqual(a.history[0].selections, [["9", 10000]]);
  assert.ok(a.missing >= 10000);
  assert.equal(a.signals, a.pending + a.missing + a.scored);
  assert.equal(a.fit.choice, null);
  assert.equal(a.audit, null);
});
test("Tidsluckor, dubletter, bakåttid, fel källa och ogiltig börstid stoppas", () => {
  const frames = sample(12);
  const base = frames[0];
  const duplicate = structuredClone(base);
  duplicate.rows[2].book = duplicate.rows[0].book;
  assert.throws(() => frame(duplicate));
  assert.throws(() => frame({ ...base, expected: 4 }));
  assert.throws(() => frame({ ...base, freshness: "realtime" }));
  assert.throws(() => frame({ ...base, source: "other" }));
  assert.throws(() => frame({ ...base, fetched: start + 30 * 60000 }));
  assert.throws(() => evaluateGrid([frames[1], frames[0]]));
  assert.throws(() => evaluateGrid([base, base]));
  frames.splice(8, 1);
  const a = evaluateGrid(frames);
  assert.equal(a.history[0].status, "gap");
  assert.equal(a.history[2].status, "no-signal");
  assert.equal(a.scored, 0);
  assert.equal(a.missing, 20000);
});
test("Inget nytt avslut och ingen jämförelsegrupp ger inga signaler", () => {
  const frames = sample(10);
  for (const r of frames[6].rows.slice(1)) r.time -= 60000;
  const a = evaluateGrid(frames);
  assert.equal(a.history[0].eligible, 1);
  assert.equal(a.history[0].status, "no-signal");
  assert.equal(a.scored, 0);
  assert.equal(a.signals, a.pending);
});
test("Beslut kan kontrolleras mot varje historisk delserie. En repris ersätter inga kvitton", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "seeberg-signal-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const frames = sample(19);
  for (let i = 6; i < frames.length; i++) {
    const time = frames[i].fetched;
    const prefix = frames.slice(0, i + 1);
    if (i === 8) continue;
    const saved = record(dir, prefix, time + 500);
    assert.deepEqual(record(dir, prefix, time + 2000), saved);
    if (i < auditStart - 1) assert.equal(saved.choice, null);
    else assert.ok(saved.choice);
  }
  assert.deepEqual(verify(dir, frames), { checked: 12, absent: [8], total: 13 });
  const changed = structuredClone(frames);
  changed.at(-1).rows[0].price = 102;
  assert.throws(() => record(dir, changed, frames.at(-1).fetched + 3000));
  assert.throws(() => verify(dir, changed));
  assert.throws(() => receipt(frames, frames.at(-1).fetched + 45000));
  assert.throws(() => receipt(frames, frames.at(-1).fetched - 1));
});
test("En delad lista per varv, lagrar enbart valda publika fält och startar inte om ett pass", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "seeberg-public-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const output = join(dir, "run");
  let now = start + 10 * 60000,
    calls = 0;
  const deps = {
    clock: () => now,
    pause: async (ms) => {
      now += ms;
    },
    list: async () => {
      calls++;
      const { rows } = sample(1)[0];
      rows.forEach((r) => {
        r.time = now - 940000;
        r.extra = "utelämna";
      });
      rows.push({ venue: "FNSE", book: "98" });
      return { rows, fetched: now, expected: 4, stale: false };
    },
  };
  assert.throws(() => plan(start + 15 * 60000));
  assert.equal(plan(now).maximumSnapshots, 20);
  const report = await collect(output, deps);
  assert.equal(calls, 20);
  assert.equal(report.rows, 60);
  assert.equal(report.confirmation.checked, 14);
  assert.equal(report.signals, 140000);
  assert.ok(report.to < start + 30 * 60000);
  assert.doesNotMatch(readFileSync(join(output, "xsto.jsonl"), "utf8"), /extra|FNSE/);
  now = start;
  await assert.rejects(collect(output, deps), { code: "EEXIST" });
  assert.equal(calls, 20);
});
test("Tre misslyckade hämtningar i följd stoppar provet", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "seeberg-retry-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let calls = 0,
    now = start;
  await assert.rejects(
    collect(join(dir, "run"), {
      clock: () => now,
      pause: async (ms) => {
        now += ms;
      },
      list: async () => {
        calls++;
        return { stale: true };
      },
    }),
    /Inga observationer/,
  );
  assert.equal(calls, 3);
});
test("Kontrollperioden summerar alla regler. Gles kontroll börjar med första beslutet", () => {
  const frames = sample(24);
  const out = summary(frames);
  assert.equal(out.group.settledAuditRounds, 6);
  assert.equal(out.group.complete, 10000);
  assert.equal(out.group.above + out.group.tied + out.group.below, out.group.complete);
  assert.equal(out.frozen.all.n, 6);
  assert.equal(out.frozen.spaced.n, 2);
  assert.equal(out.frozen.all.excessBps, out.audit.metrics.excessBps);
  assert.equal(out.frozen.all.meanBps, out.audit.metrics.meanBps);
  assert.equal(out.ageSeconds.median, 940);
  const beforeAudit = summary(frames.slice(0, 15));
  assert.equal(beforeAudit.group.complete, 0);
  assert.equal(beforeAudit.group.incomplete, 10000);
  assert.equal(beforeAudit.frozen.spaced.meanBps, null);
});
test("Avslutsaktivitet räknar bara tidigare uppdateringar och skiljer saknat pris från oförändrat", () => {
  const frames = sample(17);
  for (const [i, f] of frames.entries()) {
    f.rows = Array.from({ length: 7 }, (_, j) => ({
      ...f.rows[0],
      book: String(20 - j),
      day: 1,
      turnover: j < 5 ? 5000000 : 4000000,
      time: f.fetched - 840000 - (j < 2 && i > 10 ? (i - 10) * 60000 : 0),
    }));
    f.expected = f.rows.length;
  }
  const a = recentActivity(frames);
  assert.equal(a.intervals, 1);
  assert.equal(a.overlap, 3);
  assert.equal(a.baseline.advanced, 3);
  assert.equal(a.baseline.same, 2);
  assert.equal(a.active.advanced, 5);
  assert.equal(a.active.rate, 1);
  frames[16].rows[6].time = null;
  const b = recentActivity(frames);
  assert.equal(b.active.measured, 4);
  assert.equal(b.active.missing, 1);
  assert.equal(b.active.same, 0);
  assert.deepEqual(
    a.results[0].active.map((r) => r.book),
    b.results[0].active.map((r) => r.book),
  );
  assert.deepEqual(a.baseline, b.baseline);
  assert.equal(recentActivity(frames.slice(0, 16)).active.rate, null);
});
test("En ny hämtning räcker inte. Båda avsluten ska vara efter beslutet och före auktionen", () => {
  const at = start;
  const of = (ms, price = 100) => ({
    byBook: new Map([["12", { time: at + ms, currency: "SEK", price }]]),
  });
  const close = at + 360000;
  const rows = [of(-1, 120), of(0, 110), of(90000), of(269999, 130), of(270000, 104)];
  const ok = pair(rows, "12", at, close);
  assert.equal(ok.from, at + 90000);
  assert.equal(ok.to, at + 270000);
  assert.ok(Math.abs(ok.moveBps - 400) < 1e-8);
  assert.equal(pair(rows, "12", at, close - 1), null);
  assert.equal(pair([of(90000), of(360000)], "12", at, close), null);
  assert.equal(pair([of(90001), of(320000)], "12", at, close), null);
  assert.equal(pair([of(1), of(270002)], "12", at, close), null);
});
test("Efterkontrollen får tillföra tidsstämplade utfall men aldrig nya beslut", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "seeberg-time-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const all = sample(47);
  const frames = all.slice(0, 30),
    rest = all.slice(30);
  for (let i = 6; i < frames.length; ++i)
    record(dir, frames.slice(0, i + 1), frames[i].fetched + 3000);
  const before = byEventTime(frames, dir);
  const after = byEventTime(frames, dir, rest, { detail: true });
  assert.equal(before.snapshotLabels.later, 0);
  assert.equal(before.snapshotLabels.earlier, 210000);
  assert.equal(before.frozen.measured, 0);
  assert.equal(after.frozen.measured, 4);
  assert.equal(after.frozen.possible, 4);
  assert.equal(after.frozen.id, before.frozen.id);
  assert.deepEqual(after.snapshotLabels, before.snapshotLabels);
  assert.equal(after.eventLabels.measured, 130000);
  assert.equal(after.variants.full, 10000);
  assert.equal(after.variants.none, 0);
  assert.equal(after.byRule.length, 10000);
  assert.equal(
    after.byRule.find((r) => r.id === after.frozen.id).auditExcessBps,
    after.frozen.excessBps,
  );
  assert.ok(after.rows.every((r) => !r.result || r.at < r.result.from));
  assert.throws(() => byEventTime(frames, dir, [rest[0], rest[0]]));
  assert.throws(() => byEventTime(frames, dir, [{ ...rest[0], fetched: start + 3000000 }]));
});
