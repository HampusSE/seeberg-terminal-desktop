import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";
import { inflateRawSync, deflateRawSync } from "node:zlib";
import { start, minute, setup } from "./insights-fixture.mjs";
import { dailyBalance, summarizePoints } from "../forward-report.mjs";
import { dayBounds } from "../day-run.mjs";
const day = "2026-12-30";
const id = { run: 1 };
function run(t) {
  const path = mkdtempSync(join(tmpdir(), "st-forward-"));
  const x = setup(path);
  t.after(() => {
    x.close();
    rmSync(path, { recursive: true, force: true });
  });
  x.begin();
  for (let i = 0; i < 55; i++) x.frame(i);
  return x;
}
const point = (move, control = 0) => ({ move, control });
const rows = (...results) =>
  summarizePoints(results.map((result, i) => ({ at: start + i * minute, result })));
test("Ett glest stickprov bestäms innan bortfall och väntande beslut tas bort", () => {
  const a = rows(
    null,
    point(10),
    point(-6),
    null,
    point(12),
    point(1),
    point(3, 1),
    point(9),
    null,
    point(0),
    point(2),
    null,
    undefined,
  );
  assert.deepEqual(a.spaced, {
    total: 3,
    pending: 1,
    done: 2,
    missing: 1,
    n: 1,
    above: 1,
    move: 3,
    control: 1,
    edge: 2,
  });
  assert.equal(a.all.total, 13);
  assert.equal(a.all.n, 8);
  assert.equal(a.all.missing, 4);
  assert.equal(a.all.pending, 1);
  assert.throws(() => summarizePoints([{ at: start }, { at: start }]), /ordning/);
});
test("Dagar väger lika. Tomma dagar döljs inte, pågående dagar hålls utanför snittet", () => {
  const days = [
    {
      day: "2026-01-02",
      finished: true,
      partial: true,
      ...rows(point(4, 2), point(10, 4), point(12, 5)),
    },
    { day: "2026-01-05", finished: true, ...rows(point(-4, -2)) },
    { day: "2026-01-07", finished: true, ...rows(null, null) },
    { day: "2026-01-08", finished: false, ...rows(point(100), point(10)) },
    { day: "2026-01-09", finished: true, ...rows(point(5, 0)) },
  ];
  const a = dailyBalance(days, "all");
  assert.deepEqual([a.days, a.partial, a.points, a.done, a.beat, a.flat], [3, 1, 5, 7, 2, 0]);
  assert.equal(a.edge, 8 / 3);
  assert.equal(a.weighted, 18 / 5);
  assert.equal(a.median, 5);
  assert.equal(a.strongest, days[0].day);
  assert.equal(a.weakest, days[1].day);
  assert.equal(a.low, 1.5);
  assert.equal(a.high, 5);
  assert.equal(dailyBalance(days.slice(0, 2), "all").median, 1.5);
  assert.equal(dailyBalance(days.slice(0, 1), "all").low, null);
  assert.equal(dailyBalance([], "all").edge, null);
});
test("Dagens mätningar redovisas separat fram till hela uppföljningens slut", async (t) => {
  const x = run(t);
  const summary = await x.run("report", id);
  const r = summary.rows[0];
  assert.equal(summary.all.days, 0);
  assert.equal(summary.all.move, null);
  assert.equal(r.late, true);
  assert.equal(r.short, false);
  const stats = x.lab.handle("view", {}).run.selected;
  assert.deepEqual(
    [r.all.n, r.all.move, r.all.control, r.all.edge],
    [stats.n, stats.move, stats.control, stats.edge],
  );
  assert.equal(r.all.total, 49);
  assert.equal(r.all.pending, 26);
  assert.equal(r.spaced.n, 4);
  assert.equal(r.spaced.pending, 5);
  x.set(dayBounds(day).close + 25 * minute - 1);
  x.lab.handle("view", {});
  const during = await x.run("report", id);
  assert.equal(during.rows[0].all.pending, 0);
  assert.equal(during.all.days, 0);
  x.set(dayBounds(day).close + 25 * minute);
  const after = await x.run("report", id);
  assert.equal(after.rows[0].short, true);
  assert.equal(after.elapsed, 1);
  assert.equal(after.all.days, 1);
  assert.equal(after.all.partial, 1);
  assert.equal(after.all.points, 30);
  assert.equal(after.all.done, 49);
  assert.equal(after.all.low, null);
  assert.equal(after.all.edge, after.rows[0].all.edge);
  assert.equal(x.calls, 0);
  assert.doesNotMatch(JSON.stringify(after), /TEST|A01|nyckel|orderbok/);
  x.restart();
  assert.deepEqual(await x.run("report", id), after);
});
test("Förbjuder regelskifte, arkivet, okänt prov och ändrade dagspoäng", async (t) => {
  const x = run(t);
  for (const args of [{ ...id, rule: "S00001" }, { run: 7 }, { ...id, day }, {}])
    await assert.rejects(x.run("report", args));
  const a = x.run("report", id),
    b = x.run("report", id);
  await assert.rejects(a, /avbröts/);
  await b;
  const db = new DatabaseSync(x.archive);
  try {
    const data = inflateRawSync(db.prepare("SELECT totals FROM scores LIMIT 1").get().totals);
    data.writeDoubleLE(10000000, 4999 * 32);
    db.prepare("UPDATE scores SET totals=?").run(deflateRawSync(data));
    await assert.rejects(x.run("report", id), /Dagsresultatet/);
    db.exec("UPDATE runs SET body=json_set(body,'$.archive',1)");
    await assert.rejects(x.run("report", id), /framåttest/);
  } finally {
    db.close();
  }
});
test("En omstart med tillbakaställd klocka avslöjar inga senare val eller utfall", async (t) => {
  const x = run(t);
  x.set(start + 12 * minute + 500);
  const a = await x.run("report", id);
  assert.equal(a.rows[0].all.total, 7);
  assert.equal(a.rows[0].all.pending, 7);
  assert.equal(a.rows[0].all.n, 0);
  assert.equal(a.rows[0].all.move, null);
  assert.equal(a.rows[0].spaced.edge, null);
  assert.equal(a.all.points, 0);
});
