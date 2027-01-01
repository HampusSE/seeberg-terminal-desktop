import test from "node:test";
import assert from "node:assert/strict";
import { quoteFrom } from "../market-link.mjs";
import { stocks } from "../public/market.mjs";
const s = stocks[0];
function example(names, patch = {}, server = "avanza-market") {
  const calls = [];
  const now = Date.now();
  const client = {
    getServerVersion: () => ({ name: server }),
    listTools: async () => ({
      tools: names.map((name) => ({
        name,
        annotations: { readOnlyHint: true, destructiveHint: false },
      })),
    }),
    callTool: async (args) => {
      calls.push(args);
      return {
        structuredContent: {
          book: s.book,
          name: s.name,
          source: "Avanza",
          currency: "SEK",
          retrieved: now,
          freshness: "closed",
          quote: { last: 250, timeOfLast: now - 60000, buy: 243, sell: 246, updated: now - 60000 },
        },
        ...patch,
      };
    },
  };
  return { client, calls };
}
test("Avanza MCP väljer den lilla kursfrågan, även om äldre analys finns", async () => {
  const { calls, client } = example(["stock_analysis", "stock_quote"]);
  const r = await quoteFrom(client, s);
  assert.deepEqual(calls, [{ name: "stock_quote", arguments: { book: s.book } }]);
  assert.equal(r.last, 25000);
  assert.equal(r.bid, null);
  assert.equal(r.ask, null);
  assert.equal(r.status, "Stängd marknad");
});
test("Äldre marknadsserver kan läsas men ett fel utlöser aldrig ett alternativt uppslag", async () => {
  const older = example(["stock_analysis"]);
  await quoteFrom(older.client, s);
  assert.deepEqual(older.calls, [
    { name: "stock_analysis", arguments: { book: s.book, period: "today" } },
  ]);
  const bad = example(["stock_analysis", "stock_quote"], { isError: true });
  await assert.rejects(quoteFrom(bad.client, s));
  assert.equal(bad.calls.length, 1);
});
test("Ingen bank- eller orderkanal godtas som marknadsserver", async () => {
  for (const r of [example(["submit_order"]), example(["stock_quote"], {}, "avanza-live")]) {
    await assert.rejects(quoteFrom(r.client, s));
    assert.equal(r.calls.length, 0);
  }
  const r = example(["stock_quote"]);
  r.client.listTools = async () => ({ tools: [{ name: "stock_quote" }] });
  await assert.rejects(quoteFrom(r.client, s));
  assert.equal(r.calls.length, 0);
});
