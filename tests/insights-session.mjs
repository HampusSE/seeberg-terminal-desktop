// Twenty synthetic XSTO sessions. Offline and isolated from real experiments.
// Run explicitly with node tests/insights-session.mjs.
import { insights } from "../insights.mjs";
import { newsEvent } from "../pulse.mjs";
import { strategyLab } from "../strategy-lab.mjs";
import { verifySession } from "../experiments/verify-session.mjs";
import { reviewPairs } from "../experiments/panel-pairs.mjs";
import { dayBounds } from "../day-run.mjs";
import { mkdtempSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
let d = mkdtempSync(join(tmpdir(), "seeberg-lab-bench-")),
  file = join(d, "test.sqlite");
let desk;
let now = Date.parse("2026-12-29T22:00:00+01:00"),
  app;
function launch() {
  desk?.close();
  app?.close();
  app = strategyLab({ file, clock: () => now, auto: false, onDecision: (x) => desk.decision(x) });
  desk = insights({
    file: join(d, "home.sqlite"),
    archive: file,
    clock: () => now,
    session: () => null,
  });
  app.handle("feed", { running: true });
}
launch();
const p = app.handle("preview", { days: 20, rule: "S05000" });
app.handle("start", { token: p.token });
const timings = [];
let total = 0,
  peak = 0;
try {
  for (const [i, day] of p.dates.entries()) {
    const { open, close } = dayBounds(day),
      num = (close - open) / 60000 + 25;
    for (let j = 0; j < num; j++) {
      const fetched = open + j * 60000;
      now = fetched + 500;
      const rows = Array.from({ length: 413 }, (_, k) => {
        let price = (k >= 65 ? 260 : 10) + (k % 105) + Math.cos(j / 5 + k) * 0.4;
        return {
          book: String(2000 + k),
          ticker: "T" + k,
          name: "Test " + k,
          pe: 20,
          companyId: String(2000 + k),
          fund: {
            eps: 2,
            shorts: 1 + i / 10,
            cash: 100,
            earnings: 70,
            debt: 2.1,
            roe: 20,
            roce: 22,
            margin: 12,
          },
          venue: "XSTO",
          currency: "SEK",
          bid: price - 0.01,
          ask: price + 0.01,
          turnover: k < 100 ? 1100000 + ((k % 40) + 1) * j * 12 : 2000,
          day: k % 7,
          price,
          time: fetched - 935000 - (k >= 40 && k < 65 ? 60000 * (j % 2) : 0),
        };
      });
      const start = performance.now();
      const packet = { rows, fetched, stale: false, expected: 413 };
      assert.equal(app.record(packet), true);
      desk.observe(packet);
      if (j % 15 === 0)
        desk.news([
          newsEvent(
            { title: "Rapport svenska aktier", publisher: "Källa", at: now - 2000 },
            "company",
            String(2000 + (j % 15)),
            now,
          ),
        ]);
      timings.push(performance.now() - start);
      if (j === 15 || j === 122) launch();
      total++;
      // Let native compression handles close between lists, as in the actual app.
      await new Promise((resolve) => setImmediate(resolve));
      if (j % 10 === 0) peak = Math.max(peak, process.memoryUsage().rss);
    }
    now = close + 1500000;
    const x = app.handle("view", { breadth: true }).run;
    assert.equal(x.breadth.complete, true);
    assert.equal(x.done, x.steps);
    assert.equal(x.frames, total);
    assert.ok(x.selected.n > 0);
    const v = await desk.handle("rounds");
    assert.equal(v.settled, v.rounds.length);
    assert.equal(v.ai.used, false);
    assert.equal(v.active.aiState, null);
    for (const row of v.overlap) assert.equal(row.n + row.same + row.missing, row.both);
    assert.equal((await desk.handle("day")).warning, false);
    console.log(
      day,
      num,
      x.selected.n,
      x.steps,
      v.rounds.length,
      v.rows[0].n,
      "rss MB",
      Math.round(peak / 1e6),
    );
  }
  launch();
  const start = performance.now(),
    r = app.handle("view", { breadth: true }).run;
  assert.equal(r.state, "finished");
  assert.equal(r.covered, 10000);
  assert.equal(r.steps, 9590);
  assert.equal(total, 10330);
  assert.equal(r.frames, total);
  assert.equal(r.dates.filter((x) => x.stats.n).length, 20);
  assert.equal(
    r.selected.n,
    r.dates.reduce((s, d) => s + d.stats.n, 0),
  );
  assert.equal(r.recent.length, 100);
  timings.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      coldMs: performance.now() - start,
      mb: statSync(file).size / 1e6,
      p95: timings[Math.floor(timings.length * 0.95)],
      max: timings.at(-1),
      selected: r.selected.n,
      steps: r.steps,
      frames: r.frames,
      covered: r.covered,
      breadth: r.breadth.groups,
      paths: r.breadth.distinct,
    }),
  );
  const began = performance.now(),
    ar = await desk.handle("replay", {
      run: 1,
      day: p.dates[0],
      rule: "S05000",
      mode: "exercise",
      slip: 5,
    });
  const v = await desk.handle("rounds");
  assert.equal(v.settled, 331);
  assert.equal(v.settled, v.rows[0].n);
  assert.equal(ar.frames.length, 530);
  console.log({
    replayMs: performance.now() - began,
    frames: ar.frames.length,
    exerciseTrades: ar.frames.filter((f) => f.fill).length,
    size: JSON.stringify(ar).length,
    eventDb: statSync(join(d, "home.sqlite")).size / 1e6,
    rounds: v.settled,
    measurable: v.rows[0].n,
    events: (await desk.handle("events")).count,
  });
  let decisions = 0,
    rounds = 0,
    checked = 0,
    maxQualityMs = 0,
    maxQualityBytes = 0;
  for (const day of p.dates) {
    const audit = verifySession({
      archive: file,
      file: join(d, "home.sqlite"),
      day,
      run: 1,
      clock: () => now,
    });
    assert.equal(audit.pending, 0);
    assert.equal(audit.comparison.pending, 0);
    assert.equal(audit.comparison.attempts, 0);
    assert.equal(audit.votes.measured, audit.votes.total);
    assert.equal(audit.votes.pathTable, true);
    assert.equal(audit.afterLock.measured, audit.decisions);
    assert.ok(audit.afterLock.nonOverlapping > 0);
    const t = performance.now();
    const quality = await desk.handle("quality", { run: 1, day });
    maxQualityMs = Math.max(maxQualityMs, performance.now() - t);
    maxQualityBytes = Math.max(maxQualityBytes, JSON.stringify(quality).length);
    assert.equal(quality.measured, audit.afterLock.measured);
    assert.equal(quality.done, audit.decisions);
    assert.equal(quality.pending, 0);
    assert.equal(quality.nonOverlapping, audit.afterLock.nonOverlapping);
    assert.equal(quality.diversity.paths, audit.votes.paths);
    assert.equal(quality.diversity.chosen, audit.distinct.choices);
    assert.equal(quality.diversity.printPairs, audit.distinct.printPairs);
    assert.equal(quality.diversity.withPair, audit.distinct.measured);
    assert.equal(quality.diversity.matchedVotes, audit.votes.measured);
    assert.equal(quality.comparison.all.both, audit.decisions);
    assert.equal(quality.comparison.spaced.n, Math.ceil(audit.decisions / 6));
    assert.equal(quality.gaps.length, 0);
    assert.deepEqual(
      quality.periods.map((p) => p.measured),
      quality.periods.map((p) => p.total),
    );
    assert.ok(quality.ended);
    assert.ok(quality.rows.every((r) => r.at >= quality.open && r.at + 360000 <= quality.close));
    decisions += audit.decisions;
    rounds += audit.comparison.settled;
    checked += audit.votes.total;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(decisions, r.steps);
  assert.equal(rounds, v.settled);
  assert.equal(checked, 95900000);
  const reportStart = performance.now();
  const report = await desk.handle("report", { run: 1 });
  const reportMs = performance.now() - reportStart;
  assert.equal(report.rows.length, 20);
  assert.equal(report.all.points, r.selected.n);
  assert.equal(report.all.days, 20);
  assert.equal(report.all.partial, 0);
  assert.ok(Math.abs(report.all.weighted - r.selected.edge) < 1e-8);
  assert.ok(report.all.low <= report.all.edge && report.all.high >= report.all.edge);
  assert.equal(report.spaced.points, 19 * Math.ceil(493 / 6) + Math.ceil(223 / 6));
  assert.equal(report.spaced.days, 20);
  assert.equal(report.spaced.done, report.spaced.points);
  const panelStart = performance.now();
  const panel = await desk.handle("panel", { run: 1 });
  const panelMs = performance.now() - panelStart;
  assert.equal(panel.state, "ready");
  assert.equal(panel.group.length, 12);
  assert.equal(panel.group[0].rule, "S05000");
  assert.equal(panel.days, 19);
  assert.equal(panel.n, 9590 - 493);
  assert.ok(panel.rows.every((x) => x.n === x.over + x.equal + x.under));
  assert.ok(Math.abs(panel.actual - panel.expected - panel.difference) < 1e-8);
  console.log({ panelMs, confirmedDays: panel.days, observedDecisions: panel.n });
  const pairStart = performance.now();
  const pairs = reviewPairs({ archive: file, file: join(d, "home.sqlite"), run: 1, now });
  assert.equal(pairs.days, 19);
  assert.equal(pairs.decisions, panel.n);
  assert.deepEqual(
    pairs.group,
    panel.group.map((g) => g.rule),
  );
  assert.ok(
    pairs.rows.every((x) => x.state === "ready" && x.measured === x.distinct && x.reused === 0),
  );
  assert.ok(Math.abs(pairs.expected - panel.expected) < 1e-8);
  assert.ok(Math.abs(pairs.actual - panel.actual) < 1e-8);
  console.log({
    pairMs: performance.now() - pairStart,
    days: pairs.days,
    decisions: pairs.decisions,
  });
  const startExport = performance.now();
  const document = desk.handle("export", { run: 1, day: p.dates.at(-1) });
  const current = await desk.handle("day", { books: [] });
  const responsiveMs = performance.now() - startExport;
  assert.equal(current.study.steps, decisions);
  const saved = await document;
  assert.equal(saved.done, 493);
  assert.equal(saved.pending, 0);
  assert.ok(saved.html.includes("S05000"));
  assert.ok(Buffer.byteLength(saved.html) < 180000);
  assert.doesNotMatch(saved.html, /Test [0-9]|<script|https?:|\.sqlite/i);
  console.log({
    checked,
    decisions,
    rounds,
    maxQualityMs,
    maxQualityBytes,
    reportMs,
    exportMs: performance.now() - startExport,
    responsiveMs,
  });
} finally {
  desk.close();
  app.close();
  rmSync(d, { recursive: true, force: true });
}
