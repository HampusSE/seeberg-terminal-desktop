import test from "node:test";
import assert from "node:assert/strict";
import { stocks, brokers } from "../public/market.mjs";
import { compare } from "../public/lab.mjs";
const profiles = brokers.map((broker, i) => ({ broker, fees: { min: 100 * i, bps: 10 * i } }));
test("60 jämförelser med samma tider och antal, exakt resultat efter avgifter", () => {
  for (const s of stocks)
    for (const capital of [100000, 1000000])
      for (const minutes of [30, 120, 480]) {
        const result = compare(s.id, 119000000, minutes, capital, profiles);
        for (const run of [result.signal, result.hold]) {
          assert.ok(run.trades.length % 2 === 0 && run.trades.length <= 20);
          assert.equal(
            run.trades.reduce((q, t) => q + (t.side === "buy" ? 1 : -1) * t.qty, 0),
            0,
          );
          for (const r of run.rows) {
            assert.equal(r.cash - capital, run.raw - run.slip - run.spread - r.totalFees);
            assert.ok(r.cash >= 0 && r.worst >= 0);
          }
          assert.ok(run.rows[0].cash >= run.rows[1].cash && run.rows[1].cash >= run.rows[2].cash);
        }
      }
});
