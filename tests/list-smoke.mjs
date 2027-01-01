// Frivilligt prov i en tom, tillfällig Chrome. Endast fasta resultatkoder.
import assert from "node:assert/strict";
import { modules } from "../bank-link.mjs";
import { readLists, listReason } from "../bank-pages.mjs";
const mode = process.argv[2];
if (!process.env.AVANZA_MCP_DIR || !["--fixture", "--bankid"].includes(mode))
  throw new Error(
    "Ange AVANZA_MCP_DIR och välj --fixture för ett lokalt prov eller --bankid för Avanza.",
  );
const m = await modules(process.env.AVANZA_MCP_DIR);
const path = "/hall-koll/bevakningslistor.html";
function fixturePage(scenario) {
  const table =
    '<table><tbody><tr><td><a href="/aktier/om-aktien.html/12345/exempel">Exempel</a></td></tr><tr><td><a href="/fonder/om-fonden.html/54321">Fond</a></td></tr><tr hidden><td><a href="/aktier/om-aktien.html/176">Dold</a></td></tr></tbody></table>';
  const fetchData = ["ok", "denied", "limited", "format"].includes(scenario);
  return (
    "<button>Logga ut</button><main><h1>Mina bevakningar</h1>" +
    table +
    (scenario === "ambiguous" ? table : "") +
    '<script>history.replaceState(null,"","?id=10015' +
    (scenario === "parameters" ? "&unknown=1" : "") +
    '");' +
    (fetchData
      ? 'fetch("/_api/watchlist/watchlist")'
      : scenario === "deniedOther"
        ? 'fetch("/_api/watchlist/another")'
        : "") +
    "</script></main>"
  );
}
async function probe(browser, fixture, emit) {
  const ctx = await browser.newContext({
    locale: "sv-SE",
    serviceWorkers: "block",
    acceptDownloads: false,
    viewport: null,
  });
  const obs = m.views.observeLists(ctx);
  try {
    await ctx.route("**/*", (route) => {
      const req = route.request(),
        u = new URL(req.url());
      if (fixture) {
        if (u.origin !== m.nav.bankOrigin || req.method() !== "GET") return route.abort();
        if (u.pathname.startsWith("/_api/watchlist/"))
          return route.fulfill({
            status: fixture.startsWith("denied") ? 403 : fixture === "limited" ? 429 : 200,
            json:
              fixture === "format"
                ? [{ private: "testdata" }]
                : [{ name: "testdata", orderbookIds: ["12345"] }],
          });
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: u.pathname === path ? fixturePage(fixture) : "<button>Logga ut</button>",
        });
      }
      if (
        u.origin === m.nav.bankOrigin &&
        /^\/(?:handla\/order|_api\/(?:trading|order-entry))/i.test(u.pathname)
      )
        return route.abort();
      return route.continue();
    });
    const p = await ctx.newPage();
    await p.goto(m.nav.bankLogin, { waitUntil: "domcontentloaded", timeout: 20000 });
    if (new URL(p.url()).origin !== m.nav.bankOrigin) throw Error();
    emit("login");
    await m.nav.signedIn(p, 180000);
    emit("signed_in");
    const extra = await readLists(p, m, obs, emit);
    if (fixture === "visible") {
      assert.deepEqual(extra.watchlists, [{ id: "L1", books: ["12345", "54321"] }]);
      assert.deepEqual(extra.visibleTypes, { 12345: "STOCK", 54321: "FUND" });
      assert.doesNotMatch(JSON.stringify(extra), /10015|Exempel|Dold/);
    }
    emit(
      extra.watchlists
        ? extra.watchlistProbe?.source === "visible" || extra.listIssues?.omitted
          ? "lists_partial"
          : "lists_ok"
        : "lists_" + listReason(extra),
    );
  } finally {
    obs.stop();
    await ctx.close();
  }
}
const live = mode === "--bankid";
const browser = await m.stock.newChrome(live);
try {
  if (!live) {
    for (const [fixture, expected] of [
      ["ok", "lists_ok"],
      ["visible", "lists_partial"],
      ["denied", "lists_denied"],
      ["deniedOther", "lists_denied"],
      ["limited", "lists_limited"],
      ["format", "lists_format"],
      ["parameters", "table_address"],
      ["ambiguous", "table_ambiguous"],
    ]) {
      const signals = [];
      await probe(browser, fixture, (v) => signals.push(v));
      assert.ok(signals.includes(expected), JSON.stringify(signals));
      if (!["visible", "ok"].includes(fixture))
        assert.ok(!signals.some((x) => x === "lists_ok" || x === "lists_partial"));
      assert.doesNotMatch(JSON.stringify(signals), /testdata|12345|10015|https:/);
      console.log(fixture, expected);
    }
  } else {
    try {
      await probe(browser, null, (code) => console.log(code));
    } catch {
      console.log("failed");
      process.exitCode = 1;
    }
  }
} finally {
  await browser.close();
  console.log("closed");
}
