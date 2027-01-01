import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { start, minute, setup } from "./insights-fixture.mjs";
import { describePair } from "../quality.mjs";
import { tapeStore } from "../replay.mjs";
import { dayBounds } from "../day-run.mjs";

const day = "2026-12-30",
  key = { run: 1, day };
function fixture(t, end = 6) {
  const dir = mkdtempSync(join(tmpdir(), "st-quality-"));
  const x = setup(dir);
  t.after(() => {
    x.close();
    rmSync(dir, { recursive: true, force: true });
  });
  assert.equal(x.begin(), 1);
  for (let i = 0; i <= end; i++) assert.equal(x.frame(i), true);
  return x;
}
function fingerprint(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return db
      .prepare("SELECT day,at,deadline,ids,picks,labels,control FROM decisions ORDER BY day,at")
      .all();
  } finally {
    db.close();
  }
}
test("Min dag och laboratoriet byter fas samtidigt vid sista möjliga beslutet", async (t) => {
  const x = fixture(t);
  const close = dayBounds(day).close;
  const last = close - 6 * minute,
    until = close + 25 * minute;
  const transitions = [
    [last, "Samlar data", "collecting"],
    [last + 1, "Följer upp", "settling"],
    [close, "Följer upp", "settling"],
    [until - 1, "Följer upp", "settling"],
    [until, "Färdigt", "finished"],
  ];
  for (const [ts, visible, phase] of transitions) {
    x.set(ts);
    const status = (await x.run("day")).study;
    assert.equal(status.state, visible);
    assert.equal(status.decisionUntil, ts < until ? last : null);
    assert.equal(status.followUntil, ts < until ? until : null);
    assert.equal(x.lab.handle("view", {}).runs[0].state, phase);
  }
});
test("Min dag visar inga pågående tider för ett pausat prov", async (t) => {
  const x = fixture(t);
  x.lab.handle("pause", { id: 1 });
  const status = (await x.run("day")).study;
  assert.equal(status.state, "Pausat");
  assert.equal(status.decisionUntil, null);
  assert.equal(status.followUntil, null);
});
test("Läser en dag skrivskyddat och räknar varje beslut, jämförelse och tidspar en gång", async (t) => {
  const x = fixture(t, 50);
  const before = fingerprint(x.archive),
    bytes = readFileSync(x.archive);
  const q = await x.run("quality", key);
  assert.deepEqual(fingerprint(x.archive), before);
  assert.deepEqual(readFileSync(x.archive), bytes);
  assert.equal(x.calls, 0);
  assert.equal(x.prompts.length, 0);
  assert.equal(q.rule, "S05000");
  assert.deepEqual(
    [q.total, q.done, q.measured, q.pending, q.missing, q.nonOverlapping],
    [45, 19, 19, 26, 0, 5],
  );
  assert.equal(q.coverage, 100);
  assert.equal(q.diversity.votes, 450000);
  assert.equal(q.diversity.matchedVotes, 190000);
  assert.ok(q.diversity.paths > 0 && q.diversity.paths <= 10000);
  assert.equal(q.diversity.withPair, q.diversity.printPairs);
  assert.equal(
    q.diversity.chosen,
    q.rows.reduce((n, r) => n + r.choices, 0),
  );
  assert.equal(q.comparison.all.both, 19);
  assert.equal(q.comparison.spaced.both, 4);
  assert.equal(q.comparison.spaced.n, 8);
  assert.deepEqual(
    q.periods.map((p) => p.total),
    [24, 21],
  );
  assert.equal(q.medianLag, 15 * minute);
  assert.equal(q.medianAge, 15 * minute + 100);
  assert.deepEqual(q.gaps, []);
  assert.equal(q.next, start + 51 * minute + 100);
  assert.equal(q.rows.filter((r) => r.separate).length, 5);
  assert.equal(q.rows[0].first, start + 7 * minute);
  assert.equal(q.rows[0].firstSeen, start + 22 * minute);
  assert.equal(q.rows[0].second, start + 10 * minute);
  for (const r of q.rows.slice(19)) {
    assert.equal(r.reason, "pending");
    assert.equal(r.first, null);
    assert.equal(r.secondSeen, null);
    assert.equal(r.activity.measured, null);
    assert.equal(r.volume.measured, null);
  }
  assert.deepEqual((await x.run("day")).study.sample, { day, done: 19, measured: 19, pending: 26 });
  x.restart();
  assert.deepEqual(await x.run("quality", key), q);
});
test("Tidsgränserna gäller själva avsluten och hålls åtskilda från när de syntes", () => {
  const f = (dt, delay = 900000) => ({
    fetched: start + dt + delay,
    byBook: new Map([["1", { currency: "SEK", time: start + dt, price: 100 }]]),
  });
  const run = (frames, label = null) => describePair(frames, "1", start, start + 3600000, label);
  assert.equal(run([f(0), f(18000, 1560000)]).reason, "noFirst");
  assert.equal(run([f(90001)]).reason, "lateFirst");
  assert.equal(run([f(90000), f(269999)]).reason, "noSecond");
  assert.equal(run([f(90000), f(360001)]).reason, "lateSecond");
  const ok = run([f(90000), f(360000)], { from: start + 90000, to: start + 360000, moveBps: 0 });
  assert.equal(ok.reason, "ok");
  assert.equal(ok.secondSeen, start + 1260000);
  assert.throws(() => run([f(90000), f(360000)]), /stämmer inte/);
});
test("Kräver en jämförelsegrupp för resultatet men bara två avslut för mätbarhetsprovet", async (t) => {
  const x = fixture(t);
  const book = (await x.run("quality", key)).rows[0].book;
  for (let i = 7; i <= 32; i++)
    x.frame(i, (b) => {
      for (const r of b.rows) if (r.book !== book) r.time = start;
    });
  const q = await x.run("quality", key);
  assert.equal(q.done, 1);
  assert.equal(q.measured, 0);
  assert.equal(q.missing, 1);
  assert.equal(q.reasons.noControl, 1);
  assert.equal(q.rows[0].reason, "noControl");
  assert.equal(q.rows[0].volume.measured, q.rows[0].volume.book === book);
  assert.equal(q.rows[0].activity.measured, q.rows[0].activity.book === book);
  assert.equal(q.diversity.matchedVotes, 0);
  assert.equal((await x.run("day")).study.sample.measured, 0);
});
test("Tom dag, datalucka och omgångar utan prognos återger inga falska värden", async (t) => {
  const x = fixture(t, 2);
  const empty = await x.run("quality", key);
  assert.deepEqual(
    [
      empty.total,
      empty.coverage,
      empty.diversity.paths,
      empty.medianAge,
      empty.medianLag,
      empty.next,
    ],
    [0, null, 0, null, null, null],
  );
  assert.equal((await x.run("day")).study.sample, null);
  for (let i = 8; i < 17; i++) x.frame(i);
  const after = await x.run("quality", key);
  assert.deepEqual(after.gaps, [{ before: start + 2 * minute, after: start + 8 * minute }]);
  assert.equal(after.total, 3);
  assert.equal(after.pending, 3);
  assert.equal(after.coverage, null);
  assert.equal(after.comparison.all.difference, null);
  assert.equal((await x.run("rounds", { explain: true })).active.explanation, undefined);
});
test("Visar förklaringar bara på begäran och bara när modellomgången följts upp", async (t) => {
  const x = fixture(t, 40);
  const view = await x.run("rounds", { id: 1 });
  assert.ok(view.active.labels);
  assert.equal(view.active.explanation, undefined);
  const result = (await x.run("rounds", { id: 1, explain: true })).active;
  assert.equal(Object.keys(result.explanation).length, result.items.length);
  for (const { id } of result.items) {
    const reason = result.explanation[id];
    assert.equal(reason.reason, "ok");
    assert.equal(reason.first, result.labels[id].from);
    assert.equal(reason.second, result.labels[id].to);
  }
  x.set(result.due - 1);
  const earlier = await x.run("rounds", { id: 1, explain: true });
  assert.equal(earlier.active.labels, null);
  assert.equal(earlier.active.explanation, undefined);
  assert.equal(x.calls, 0);
});
test("Ett nytt datum avbryter den förra läsningen utan att påverka laboratoriet", async (t) => {
  const x = fixture(t, 18);
  for (const request of [
    { ...key, extra: true },
    { ...key, run: 2 },
    { ...key, day: "2026-02-29" },
    { ...key, day: "2026-12-29" },
    {},
  ])
    await assert.rejects(x.run("quality", request));
  const a = x.run("quality", key);
  const b = x.run("quality", key);
  await assert.rejects(a, /avbröts/);
  assert.equal((await b).total, 13);
  const store = tapeStore(x.archive, x.clock);
  const c = store.quality(key);
  store.close();
  await assert.rejects(c, /avbröts/);
  assert.ok(x.frame(19));
});
test("Felaktig etikett i testdatabasen får inte räknas som ett uteblivet avslut", async (t) => {
  const x = fixture(t, 32);
  const db = new DatabaseSync(x.archive);
  try {
    db.prepare("UPDATE decisions SET labels=? WHERE labels IS NOT NULL").run(
      deflateRawSync(JSON.stringify(Array(6).fill(null))),
    );
  } finally {
    db.close();
  }
  await assert.rejects(x.run("quality", key), /Prisparet/);
  assert.equal(x.calls, 0);
});
