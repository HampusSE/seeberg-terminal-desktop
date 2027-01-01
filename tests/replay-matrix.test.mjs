import test from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setup, start } from "./insights-fixture.mjs";

const day = { run: 1, rule: "S05000", day: "2026-12-30", afterLock: true };
function* settings() {
  for (const capital of [500, 1000, 10000])
    for (const size of [10, 25, 50])
      for (const feeMode of ["base", "zero"])
        for (const wait of [0, 5, 30, 60])
          for (const slip of [0, 5, 15, 50])
            for (const stress of ["recorded", "gap", "halt", "shock"])
              yield { ...day, mode: "exercise", capital, size, feeMode, slip, wait, stress };
}
const ore = (x) => Math.round(x * 100);

// Reconstruct the ledger from receipts and the input book only. No imports
// from execution.mjs: a fee, rounding or timing change must be visible here.
function check(plan, frames, source, counts) {
  const { capital, size, feeMode, slip, wait } = plan;
  let cash = capital * 100,
    pos;
  assert.equal(frames.length, source.length);
  for (const [i, t] of frames.entries()) {
    counts.observations++;
    assert.equal(t.fetched, source[i].fetched);
    assert.ok(t.at >= t.fetched);
    if (t.stress === "gap" || t.stress === "halt") {
      assert.ok(!t.fill);
      counts.blocks++;
    }
    if (t.stress === "shock") counts.shocks++;
    const f = t.fill;
    if (f) {
      assert.equal(f.at, t.fetched);
      assert.equal(f.delayMs, f.at - f.signalAt);
      assert.ok(f.delayMs >= wait * 1000);
      assert.ok(f.qty > 0 && Number.isSafeInteger(f.qty));
      const amount = ore(f.price) * f.qty;
      const commission = feeMode === "zero" ? 0 : Math.max(100, Math.ceil(amount * 0.001));
      assert.equal(ore(f.fee), commission);
      const q = source[i].rows.find((r) => r.book === f.book);
      assert.ok(q);
      if (f.side === "buy") {
        assert.ok(!pos);
        assert.ok(f.signalAt < f.at && f.at - f.signalAt <= 150000);
        assert.ok(amount + commission <= capital * size);
        assert.equal(ore(f.price), ore(q.ask) + Math.ceil((ore(q.ask) * slip) / 10000));
        cash -= amount + commission;
        counts.buys++;
        pos = { book: f.book, qty: f.qty, cost: amount + commission };
      } else {
        assert.equal(f.side, "sell");
        assert.equal(f.book, pos.book);
        assert.equal(f.qty, pos.qty);
        assert.ok(ore(f.price) <= ore(q.bid));
        cash += amount - commission;
        assert.equal(ore(f.result), amount - commission - pos.cost);
        pos = undefined;
        counts.sells++;
      }
    }
    assert.ok(cash >= 0);
    assert.equal(cash, ore(t.cash));
    assert.equal(!!pos, !!t.position);
    if (pos) assert.equal(t.position.qty, pos.qty);
    else assert.equal(ore(t.net), cash - capital * 100);
  }
  if (pos) counts.open++;
}

test("Kassan stämmer vid varje observation i alla 1 152 kombinationer av övningsvillkor", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "st-positions-"));
  const app = setup(dir, { session: false });
  t.after(() => {
    app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  app.begin();
  const source = [];
  for (let i = 0; i < 42; i++) {
    assert.ok(
      app.frame(i, (packet) => {
        for (const [j, row] of packet.rows.entries()) {
          const px = ore(7 + 3 * j + 0.15 * Math.sin(i / 3 + j) + i * 0.02);
          row.bid = px / 100;
          row.ask = (px + 1) / 100;
          row.price = px / 100;
        }
        source.push(packet);
      }),
    );
  }
  app.set(start + 86400000);
  const bytes = readFileSync(app.archive);
  const counts = { runs: 0, observations: 0, buys: 0, sells: 0, open: 0, blocks: 0, shocks: 0 };
  for (const plan of settings()) {
    const { frames } = await app.run("replay", plan);
    counts.runs++;
    check(plan, frames, source, counts);
  }
  assert.equal(counts.runs, 1152);
  assert.equal(counts.observations, 48384);
  assert.ok(counts.sells && counts.open && counts.blocks && counts.shocks);
  assert.equal(counts.buys, counts.open + counts.sells);
  for (const rule of ["S00001", "S05000", "S10000"]) {
    const { frames } = await app.run("replay", { ...day, rule, afterLock: false, mode: "strict" });
    assert.ok(frames.every((f) => !f.fill && f.cash === 1000 && f.net === 0 && !f.position));
  }
  assert.ok(readFileSync(app.archive).equals(bytes));
  assert.equal(app.calls, 0);
});
