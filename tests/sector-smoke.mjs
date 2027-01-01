// Run deliberately, outside npm test. No bank session and no persistent data.
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { stockList } from "../stockholm.mjs";
import { investments } from "../investments.mjs";
import { initialScenario, outline, scenarios } from "../public/valuation.mjs";

export async function inspectSectors(request, pause) {
  let requests = 0;
  async function read(url, options) {
    assert.equal(url, "https://www.avanza.se/_api/market-stock-filter/stocks");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.ok(!Object.keys(options.headers).some((key) => /cookie|authorization/i.test(key)));
    const { filter } = JSON.parse(options.body);
    assert.deepEqual(filter.marketPlaces, ["se"]);
    assert.ok(filter.sectors.length <= 1);
    requests++;
    return request(url, options);
  }
  const board = await stockList(read)();
  const xsto = board.rows.filter((r) => r.venue === "XSTO");
  const sek = xsto.filter((r) => r.currency === "SEK");
  const possible = sek.filter((r) => scenarios(r, initialScenario));
  assert.ok(possible.length, "Saknar användbar vinst per aktie och P/E.");
  for (const r of possible) {
    const { years, required } = initialScenario;
    for (const s of scenarios(r, initialScenario)) {
      const growth = (1 + s.implied / 100) ** years;
      const discounted = (r.fund.eps * growth * s.multiple) / (1 + required / 100) ** years;
      assert.ok(
        Math.abs(discounted / r.price - 1) < 1e-8,
        "Omvänd värdering avviker från utgångskursen.",
      );
    }
  }
  const db = new DatabaseSync(":memory:");
  let svc;
  try {
    svc = investments({
      db,
      clock: Date.now,
      board: () => board,
      readSector: async (id) => {
        assert.ok(board.sectors.some((s) => s.id === id));
        await pause(450);
        return stockList(read, Date.now, id)();
      },
    });
    const result = await svc.refresh();
    assert.equal(Object.keys(result.rows).length, board.expected);
    assert.ok(board.rows.every((r) => result.rows[r.book]));
    const count = requests;
    await assert.rejects(svc.refresh(), /per dygn/);
    assert.equal(requests, count);
    assert.deepEqual(svc.sectors(), result);
    return {
      fetched: board.fetched,
      requests,
      stocks: board.expected,
      groups: board.sectors.length,
      assigned: Object.keys(result.rows).length,
      xsto: xsto.length,
      sek: sek.length,
      complete: sek.filter((r) => outline(r).coverage === 4).length,
      eps: possible.length,
      valuations: 3 * possible.length,
      report: sek.filter((r) => r.report).length,
    };
  } finally {
    svc?.close();
    db.close();
  }
}

if (import.meta.main) {
  const [flag, ...rest] = process.argv.slice(2);
  if (flag === "--public-read" && !rest.length) console.log(await inspectSectors(fetch, wait));
  else {
    console.log(
      "Förhandsvisning. Läser Avanzas publika Sverigelista och en lista per bransch. Upp till 16 branscher och fyra sidor per lista. Kontrollerar branschkarta, nyckeltal och omvänd värdering i minnet. Kör med --public-read för att hämta listorna.",
    );
    if ((flag && flag !== "--preview") || rest.length) process.exitCode = 2;
  }
}
