// Exercise the installed MCP's freshness and paper sizing alongside Terminal's decimal crossover.
// All observations are synthetic. No browser, accounts, remote calls or persistent jobs.
import assert from "node:assert/strict";
import { modules } from "../bank-link.mjs";
import { firstShare } from "../day-run.mjs";
import { scanPlan, scanner } from "../scan.mjs";

if (!process.env.AVANZA_MCP_DIR) throw Error("Ange AVANZA_MCP_DIR.");
const m = await modules(process.env.AVANZA_MCP_DIR);
let boundaries = 0;
for (const budget of [1000, 10000, 50000, 100000]) {
  for (const price of [
    0.01, 0.125, 248.87, 248.88, 250, 426.65, 427.3, 2495.31, 2499.99, 12478, 24960, 24961, 1000000,
  ]) {
    const p = new m.analysis.Paper(budget);
    p.observe(1, price, "up");
    assert.equal(firstShare(budget, price).fits, p.result().quantity >= 1);
    boundaries++;
  }
}
const start = Date.parse("2026-12-29T11:00:05Z");
let at = start,
  queried = [],
  condition;
const plan = scanPlan({ mode: "scan", capital: 1000, duration: 10 }, start, start + 600000);
const trial = scanner({
  clock: () => at,
  marketList: async () => ({
    stale: false,
    fetched: at,
    expected: 3,
    rows: ["103", "102", "101"].map((book) => ({
      book,
      name: "Exempel " + book,
      venue: "XSTO",
      currency: "SEK",
      time: at - 950000,
      bid: 99.85,
      ask: 100,
      day: 1.9,
      turnover: 2e6,
    })),
  }),
  read: async (book) => {
    queried.push(book);
    const age = condition === "stale" ? 44000 : 4000;
    const final = Math.floor((at - age) / 60000) * 60000;
    const bars = Array.from({ length: 21 }, (_, i) => ({
      timestamp: final - (21 - i) * 60000,
      close: i < 20 ? 100 : condition === "exit" ? 99 : 101,
    }));
    if (condition === "gap") bars.splice(10, 1);
    // A close from the current minute has the opposite sign. It cannot trigger a fill.
    bars.push({ timestamp: final, close: condition === "exit" ? 125 : 75 });
    const bid = condition === "exit" ? 100.5 : 99.95;
    return {
      m,
      s: {
        book,
        mic: "XSTO",
        currency: "SEK",
        period: "today",
        resolution: "minute",
        retrieved: at,
        market: { marketOpen: true, currentStatus: "OPEN" },
        bars,
        quote: {
          timeOfLast: at - age,
          updated: at - 1000,
          isRealTime: condition !== "unverified",
          last: bid,
          buy: bid,
          sell: bid + 0.05,
          changePercent: condition === "exit" ? -1 : 1,
          totalVolumeTraded: 20000,
          volumeWeightedAveragePrice: 100,
        },
      },
    };
  },
});
trial.arm(plan, 15000);
await trial.advance();
assert.deepEqual(queried, []);
for (const [i, mode] of [
  "start",
  "stale",
  "gap",
  "buy",
  "unverified",
  "exit",
  "stale",
  "late",
  "late",
  "late",
].entries()) {
  condition = mode;
  at = start + 15000 + i * 61000;
  await Promise.all([trial.advance(), trial.advance()]);
  const view = trial.view();
  assert.equal(queried.length, i + 1);
  assert.equal(view.fills.length, i < 3 ? 0 : i < 5 ? 1 : 2);
  assert.equal(view.quantity, i >= 3 && i < 5 ? 2 : 0);
}
at = plan.end;
const end = trial.view();
assert.equal(end.state, "finished");
assert.equal(end.checks, 10);
assert.equal(end.verified, 7);
assert.equal(end.history.length, 10);
assert.deepEqual(
  end.fills.map((f) => [f.book, f.side, f.qty, f.price, f.fee]),
  [
    ["101", "buy", 2, 100, 1],
    ["101", "sell", 2, 100.5, 1],
  ],
);
assert.equal(end.cash, 999);
assert.equal(end.pnl, -1);
assert.deepEqual(queried.slice(0, 6), ["101", "102", "103", "101", "101", "101"]);
console.log(
  "Godkänt ·",
  boundaries,
  "budgetprov och tio syntetiska kurskontroller. +1 kr före avgifter, −1 kr efter avgifter.",
);
