import test from "node:test";
import assert from "node:assert/strict";
import { overview } from "../public/market.mjs";
import { projection, lineGraph } from "../public/overview.mjs";

const accounts = [
  {
    broker: "Avanza",
    cash: 530010,
    lots: { "INVE B": { qty: 8, cost: 300000 }, "VOLV B": { qty: 6, cost: 160000 } },
  },
  { broker: "Nordnet", cash: 680000, lots: { "INVE B": { qty: 4, cost: 125000 } } },
  { broker: "Montrose", cash: 1000000, lots: {} },
];
const t = 119600001;
test("Översiktens tre perioder slutar på samma summa som kontona, även för en ren kassa", () => {
  for (const a of [accounts, ...accounts.map((row) => [row])]) {
    const p = overview(a, t);
    for (const span of [480, 1920, 5760]) {
      const series = projection(p, t, span);
      assert.equal(series.length, 193);
      assert.deepEqual(series.at(-1), { time: t, sum: p.total });
      assert.equal(series[0].sum, overview(a, t - span).total);
      assert.ok(
        series.every(
          ({ sum, time }, i) => Number.isSafeInteger(sum) && (!i || series[i - 1].time < time),
        ),
      );
    }
  }
  const p = overview(accounts, t);
  assert.equal(p.allocation.find((a) => a.id === "INVE B").value, p.rows[0].price * 12);
  assert.equal(
    p.total,
    accounts.reduce((v, a) => v + overview([a], t).total, 0),
  );
});
test("Grafen läser upp belopp vid start, sluttid och steg med piltangenterna", (tst) => {
  globalThis.devicePixelRatio = 1;
  globalThis.document = { documentElement: { dataset: {} } };
  tst.after(() => {
    delete globalThis.devicePixelRatio;
    delete globalThis.document;
  });
  const attrs = {};
  const ctx = new Proxy(
    { measureText: () => ({ width: 56 }), createLinearGradient: () => ({ addColorStop() {} }) },
    { get: (obj, key) => obj[key] || (() => {}) },
  );
  const canvas = {
    getContext: () => ctx,
    getBoundingClientRect: () => ({ width: 520, height: 175 }),
    setAttribute: (key, v) => (attrs[key] = v),
  };
  const p = overview(accounts, t);
  const series = projection(p, t, 480);
  lineGraph(canvas, series, String);
  for (const [key, i] of [
    ["Home", 0],
    ["ArrowLeft", 0],
    ["ArrowRight", 1],
    ["PageUp", 17],
    ["End", 192],
    ["ArrowRight", 192],
  ]) {
    canvas.onkeydown({ key, preventDefault() {} });
    assert.equal(Number(attrs["aria-valuenow"]), i);
    assert.ok(attrs["aria-valuetext"].endsWith(", " + series[i].sum));
  }
});
