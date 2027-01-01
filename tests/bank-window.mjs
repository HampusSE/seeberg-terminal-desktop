// Använd riktig Chrome och MCP:s läsare. Samtliga nätverksanrop besvaras lokalt.
import { modules, bankWindow } from "../bank-link.mjs";
import { bankUrl } from "../bank-pages.mjs";
import assert from "node:assert/strict";
if (!process.env.AVANZA_MCP_DIR) throw Error("Ange AVANZA_MCP_DIR.");
const m = await modules(process.env.AVANZA_MCP_DIR);
const browser = await m.stock.newChrome(false);
const calls = [];
const first = {
  id: "10011",
  type: "ISK",
  owner: true,
  balance: { unit: "SEK", value: 400 },
  name: { userDefinedName: "Exempelkonto" },
};
const second = { ...first, id: "10022", name: { userDefinedName: "Bortvalt" } };
let ctx;
const fake = {
  ...m,
  stock: {
    ...m.stock,
    newChrome: async () => ({
      once: (...a) => browser.once(...a),
      close: () => browser.close(),
      async newContext(args) {
        ctx = await browser.newContext(args);
        const attach = ctx.route.bind(ctx);
        ctx.route = async (pattern, handler) => {
          await attach(pattern, (route) => {
            const req = route.request(),
              u = new URL(req.url());
            calls.push(req.method() + " " + u.pathname);
            if (u.origin !== m.nav.bankOrigin || req.method() !== "GET") return route.abort();
            if (u.pathname === m.bank.overviewPath)
              return route.fulfill({ json: { accounts: [first, second] } });
            if (u.pathname === m.bank.positionsPath)
              return route.fulfill({
                json: {
                  withOrderbook: [
                    {
                      id: "1",
                      account: { id: "10011" },
                      volume: { value: 2 },
                      value: { value: 500, unit: "SEK" },
                      instrument: { type: "STOCK", name: "Exempel", orderbook: { id: "123456" } },
                    },
                  ],
                  withoutOrderbook: [],
                },
              });
            if (u.pathname === "/_api/watchlist/watchlist")
              return route.fulfill({ json: [{ orderbookIds: ["123456"] }] });
            const list = u.pathname === "/hall-koll/bevakningslistor.html";
            const overview = u.href === m.nav.overviewUrl;
            const load = overview
              ? '<script>fetch("' +
                m.bank.overviewPath +
                '"); fetch("' +
                m.bank.positionsPath +
                '")</script>'
              : list
                ? '<main><h1>Mina bevakningar</h1></main><script>fetch("/_api/watchlist/watchlist")</script>'
                : "";
            return route.fulfill({
              contentType: "text/html; charset=utf-8",
              body: "<button>Logga ut</button>" + load,
            });
          });
          // Behåll tjänstens spärr mot orderformulär. Inget fall får nå nätet.
          await attach(pattern, (r) =>
            handler({
              request: () => r.request(),
              continue: () => r.fallback(),
              abort: () => r.abort(),
            }),
          );
        };
        return ctx;
      },
    }),
  },
};
try {
  const win = await bankWindow(fake, { lists: true, history: false }, () => {}, {
    top: 0,
    left: 0,
    width: 1300,
    height: 850,
  });
  const codes = [];
  for (let i = 0; i < 2; i++) {
    const data = await win.read(
      async (choices) => {
        assert.equal(i, 0);
        assert.equal(choices.length, 2);
        return [0];
      },
      () => {},
      (c) => codes.push(c),
    );
    assert.deepEqual(
      data.accounts.map((a) => [a.bankId, a.name]),
      [["10011", "Exempelkonto"]],
    );
    assert.ok(!JSON.stringify(data).includes("Bortvalt"));
    assert.equal(data.positions[0]?.quantity, 2);
    assert.deepEqual(data.lists, [{ id: "L1", books: ["123456"] }]);
  }
  assert.equal(calls.filter((c) => c === "GET /hall-koll/bevakningslistor.html").length, 2);
  await win.openBank("deposit");
  await win.openBank("deposit");
  assert.equal(ctx.pages().filter((p) => p.url() === bankUrl("deposit")).length, 1);
  await assert.rejects(win.openBank("pay"));
  assert.ok(calls.every((c) => c.startsWith("GET ")));
  assert.equal(calls.filter((c) => c === "GET /overforingar/insattningar.html").length, 1);
  await win.close();
  assert.equal(browser.isConnected(), false);
  console.log(
    "Godkänt · simulerad kontoläsning, meny, omläsning, insättningslänk bara en gång, avslut.",
  );
} finally {
  await browser.close();
}
