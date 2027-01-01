import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { summarizeWindow } from "../experiments/coverage-window.mjs";
import fixed from "../experiments/coverage-window.json" with { type: "json" };
const a = Date.parse(fixed.from),
  b = Date.parse(fixed.until);
function row(at, first = true, second = false) {
  return {
    at,
    due: at + 26 * 60000,
    activity: { book: "11", measured: first },
    volume: { book: "22", measured: second },
  };
}
const sample = (rows) => ({
  archive: false,
  now: b + 26 * 60000,
  day: fixed.day,
  run: 2,
  rows,
  gaps: [],
  comparison: { version: fixed.version },
});
test("Förutbestämd start ingår, sluttid ingår inte. Luckor fylls aldrig i.", () => {
  const q = sample([
    row(a - 1),
    row(a),
    row(a + 100000, true, true),
    row(a + 360000, false, true),
    row(b - 1, false, false),
    row(b),
  ]);
  q.gaps = [
    { before: a - 10, after: a + 100000 },
    { before: b, after: b + 110000 },
  ];
  const s = summarizeWindow(q);
  assert.deepEqual([s.first, s.last, s.listGaps, s.complete, s.all.n], [a, b - 1, 1, true, 4]);
  assert.deepEqual(
    [s.all.both, s.all.volumeOnly, s.all.activityOnly, s.all.neither, s.all.difference],
    [1, 1, 1, 1, 0],
  );
  assert.deepEqual([s.spaced.n, s.spaced.done, s.spaced.neither, s.spaced.both], [3, 3, 1, 0]);
  assert.equal(s.receipts, null);
  assert.equal(summarizeWindow(sample([])).complete, false);
});
test("Inga förtida utfall, ensidig mätning eller arkivresultat i tidsprovet", () => {
  const pending = row(b - 1, null, null),
    q = sample([pending]);
  q.now = b;
  assert.equal(summarizeWindow(q).complete, false);
  assert.equal(summarizeWindow(q).all.difference, null);
  assert.throws(() => summarizeWindow({ ...q, archive: true }), /dag och framåttest/);
  assert.throws(() => summarizeWindow({ ...q, rows: [row(b - 1)] }), /fel tid/);
  assert.throws(() => summarizeWindow(sample([row(a, null, true)])), /fel tid/);
  const impossible = row(a);
  impossible.activity.book = impossible.volume.book;
  assert.throws(() => summarizeWindow(sample([impossible])), /fel tid/);
});
test("Ett lokalt kvitto måste vara komplett och stämma med exakt val, tid och prov", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "st-timing-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const x = row(a),
    q = sample([x]),
    file = join(dir, "s" + a + ".json");
  const choice = { spec: fixed.version, run: 2, at: a, volume: "22", activity: "11" };
  const write = (recorded, extra = {}) =>
    writeFileSync(file, JSON.stringify({ recorded, choice: { ...choice, ...extra } }));
  assert.throws(() => summarizeWindow(q, dir), /Kvitto saknas/);
  write(x.due);
  assert.throws(() => summarizeWindow(q, dir), /för sent/);
  write(a - 1);
  assert.throws(() => summarizeWindow(q, dir), /för sent/);
  write(a + 500, { activity: "22" });
  assert.throws(() => summarizeWindow(q, dir), /avviker/);
  write(a + 500);
  assert.deepEqual(summarizeWindow(q, dir).receipts, { checked: 1, maxLagMs: 500 });
  writeFileSync(join(dir, "s" + (a + 10000) + ".json"), "{}");
  assert.throws(() => summarizeWindow(q, dir), /utan motsvarande/);
});
