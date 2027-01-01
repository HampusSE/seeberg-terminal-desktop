import test from "node:test";
import assert from "node:assert/strict";
import { selectPanel, comparePanel, decodePanel } from "../experiments/rule-panel.mjs";
test("Välj störst marginalt bidrag och lägst regel-id vid lika antal", () => {
  const rows = [
    [1, 1, 1, 3, 2],
    [0, 2, 2, 1, 1],
    [0, 2, 2, 0, 0],
  ];
  assert.deepEqual(selectPanel(rows, "S00001", 5), [
    { rule: "S00001", gain: 3 },
    { rule: "S00002", gain: 2 },
    { rule: "S00004", gain: 2 },
    { rule: "S00005", gain: 1 },
    { rule: "S00003", gain: 0 },
  ]);
});
test("Exakt förväntan kontrolleras med alla paneler om tre som har samma ankare", () => {
  for (const r of [
    [1, 1, 1, 1, 1],
    [1, 1, 3, 5, 4],
    [1, 2, 3, 4, 5],
    [5, 1, 1, 5, 1],
    [0, 2, 1, 2, 3],
  ]) {
    const g = selectPanel([r], "S00004", 3);
    const a = comparePanel(r, g);
    const x = [0, 1, 2, 4];
    const possible = [];
    for (const i of x)
      for (const j of x) if (j > i) possible.push(new Set([r[i], r[j], r[3]]).size);
    assert.ok(Math.abs(a.expected - possible.reduce((a, b) => a + b) / possible.length) < 1e-12);
    assert.equal(a.actual, Math.max(...possible));
  }
});
test("Regel-id och val måste vara fullständiga, varje regel får en plats", () => {
  assert.throws(() => selectPanel([], "S00001"));
  assert.throws(() => selectPanel([[1, 2], [2]], "S00002", 2));
  assert.throws(() => selectPanel([[0, 1]], "S00000", 2));
  assert.throws(() => comparePanel([0, 1], [{ rule: "S00001" }, { rule: "S00001" }]));
  assert.throws(() => decodePanel(Buffer.alloc(2)));
  const b = Buffer.alloc(20000);
  b.writeUInt16LE(300, 19998);
  assert.equal(decodePanel(b)[9999], 300);
});
