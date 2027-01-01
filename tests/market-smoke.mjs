import assert from "node:assert/strict";
import { modules, inspect, withPublic } from "../bank-link.mjs";
if (!process.env.AVANZA_MCP_DIR || process.argv[2] !== "--public-read")
  throw new Error("Ange AVANZA_MCP_DIR och välj --public-read för ett publikt läsprov.");
const m = await modules(process.env.AVANZA_MCP_DIR);
const entries = [
  ["Avanza Global", "FUND", "878733"],
  ["Nvidia", "STOCK", "4478"],
  ["XACT Norden", "EXCHANGE_TRADED_FUND", "159464"],
  ["OMXS30", "INDEX", "19002"],
];
await withPublic(m, async (page) => {
  for (const [text, type, book] of entries) {
    const items = await m.stock.searchResults(page, text, type);
    assert.ok(
      items.instruments.some((x) => x.type === type && x.book === book),
      text + " hittades inte med väntat id.",
    );
    const v = await inspect(page, m, { type, book }, "today");
    assert.equal(v.book, book);
    assert.equal(v.type, type);
    assert.ok(Number.isFinite(v.last) && v.last > 0);
    assert.ok(
      v.bars.length > 1 &&
        v.bars.every(
          (b, i) => Number.isFinite(b.close) && (!i || b.timestamp > v.bars[i - 1].timestamp),
        ),
    );
    if (type === "FUND") {
      assert.equal(v.freshness, "nav");
      assert.ok(v.navDate);
    }
    console.log(type, book, v.bars.length, "punkter", v.freshness);
  }
});
