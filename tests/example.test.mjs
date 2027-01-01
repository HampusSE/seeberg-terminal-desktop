import test from "node:test";
import assert from "node:assert/strict";
import { example } from "../desktop/src/example.ts";

test("Första starten går från minus 400 till plus 200 vid den sjunde uppgången", () => {
  const first = example(6, 2, 4, 0);
  assert.equal(first.net, -400);
  assert.equal(first.required, 7);
  assert.equal(example(7, 2, 4, 0).net, 200);
  const fees = example(7, 2, 4, 10);
  assert.equal(fees.net, 0);
  assert.equal(fees.fees, 200);
  assert.equal(fees.required, 7);
  assert.equal(example(10, 0.5, 6, 25).net, 0);
});

test("Alla 41 184 kombinationer på reglagen har en avstämd kassa och minsta antal uppgångar", () => {
  let checks = 0;
  for (let u = 1; u <= 12; u++)
    for (let d = 1; d <= 12; d++)
      for (let c = 0; c <= 25; c++) {
        const net = (w) => (u * w - d * (10 - w)) * 50 - 20 * c;
        const min = Array.from({ length: 11 }, (_, i) => i).find((i) => net(i) >= 0);
        for (let w = 0; w <= 10; w++) {
          const row = example(w, u / 2, d / 2, c);
          assert.equal(row.net, net(w));
          assert.equal(row.required, min);
          assert.equal(row.levels.length, 11);
          assert.equal(row.trades.length, 10);
          let cash = 0;
          row.trades.forEach((v, i) => assert.equal(row.levels[i + 1], (cash += v)));
          checks++;
        }
      }
  assert.equal(checks, 41184);
});

test("Felaktig indata stoppas före beräkningen", () => {
  for (const args of [
    [-1, 2, 4, 0],
    [11, 2, 4, 0],
    [6, 0, 1, 1],
    [6, 1, 6.5, 2],
    [6, 1, 1, 26],
    [4, 2.1, 1, 0],
    [NaN, 2, 2, 0],
  ])
    assert.throws(() => example(...args));
});
