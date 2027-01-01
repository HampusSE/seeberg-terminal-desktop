import { createServer } from "vite";
import { createElement as el } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  logLevel: "error",
});
try {
  const { PortfolioView, Deal, Automation } = await server.ssrLoadModule("/src/portfolio.tsx");
  const { Profile } = await server.ssrLoadModule("/src/profile.tsx");
  const p = {
    accounts: [
      {
        account: "K1",
        name: "Exempelkonto",
        kind: "ISK",
        bankId: "10010010",
        cashSek: 600,
        totalSek: 1400,
        holdingsSek: 800,
        count: 2,
        availableWithoutCreditSek: 422,
      },
    ],
    positions: [
      {
        id: "K1-P1",
        type: "STOCK",
        book: "100",
        name: "Exempel A",
        valueSek: 500,
        averageCostSek: 200,
        quantity: 2,
        unrealizedSek: 100,
        account: "K1",
      },
      {
        id: "K1-P2",
        account: "K1",
        book: "101",
        name: "Exempelfond",
        type: "FUND",
        quantity: 1.75,
        valueSek: 300,
      },
    ],
    observed: 1780344000000,
    performance: [{ account: "K1", period: "ONE_WEEK", sek: -55 }],
    history: true,
    transactions: null,
  };
  const html = render(el(PortfolioView, { p }));
  assert.ok(html.indexOf("Exempel A") < html.indexOf("Exempelfond"));
  for (const text of [
    "62,5 %",
    "37,5 %",
    "1,75",
    "100,00 kr",
    "422,00 kr",
    "1 v",
    "Exempelkonto",
    "Avanzas konto-id",
    "10010010",
  ])
    assert.ok(html.includes(text), text);
  assert.match(render(el(PortfolioView, { p, transactions: true })), /okänt/);
  const v = {
    ...p.positions[0],
    exchange: "XSTO",
    currency: "SEK",
    last: 250,
    at: p.observed,
    asOf: p.observed,
    span: "today",
    freshness: "realtime",
    bars: [
      { timestamp: p.observed - 60000, open: 249, high: 251, low: 248, close: 249 },
      { timestamp: p.observed, open: 249, high: 251, low: 248, close: 250 },
    ],
  };
  assert.match(render(el(Deal, { p, v, now: p.observed })), /Granska förslag/);
  assert.match(
    render(el(Automation, { s: { state: "ready" }, v, now: p.observed })),
    /Granska lokalt pass/,
  );
  const live = render(el(Profile, { v, now: p.observed }));
  assert.match(live, /Verifierad realtid/);
  assert.doesNotMatch(live, /NaN|Infinity/);
  assert.doesNotMatch(render(el(Profile, { v, now: p.observed + 31000 })), /Verifierad realtid/);
  assert.match(
    render(
      el(Profile, {
        v: { ...v, type: "FUND", freshness: "nav", navDate: "2026-01-02", bars: [] },
        now: p.observed,
      }),
    ),
    /NAV · 2026-01-02/,
  );
  console.log(
    "Godkänt · portfölj, transaktioner, orderförslag, automatik, tidsgräns för realtid och fondens NAV.",
  );
} finally {
  await server.close();
}
