// Built UI with fresh browser storage and synthetic desktop data. All remote requests fail the run.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "../desktop/node_modules/vite/dist/node/index.js";
import { modules } from "../bank-link.mjs";
import { serve } from "../server.mjs";
import { strategyLab } from "../strategy-lab.mjs";
const chrome = await modules(process.env.AVANZA_MCP_DIR);
const dir = mkdtempSync(join(tmpdir(), "seeberg-ui-"));
const root = fileURLToPath(new URL("../desktop/", import.meta.url));
const catalog = JSON.parse(
  readFileSync(new URL("../src-tauri/catalog.json", import.meta.url), "utf8"),
);
const stocks = Array.from({ length: 1000 }, (_, i) => ({
  book: String(30000 + i),
  name: "Exempel " + i,
  ticker: "TEST " + i,
  venue: i === 0 ? "FNSE" : "XSTO",
  currency: "SEK",
  companyId: String(2000 + i),
  day: i % 2 ? 1 : -2,
  price: 100.125,
  week: 2,
  month: 3,
  year: 5,
  time: Date.now() - 4000,
  turnover: 1e6 - i,
  pe: 19,
  cap: null,
  yield: null,
  report: null,
  volume: 2000,
}));
let app,
  server,
  browser,
  release,
  broken = false;
const pending = new Promise((resolve) => {
  release = resolve;
});
const faults = [],
  lookups = [];
let fetches = 0;
let trial;
let sessionTime = Date.parse("2026-12-29T22:00:00+01:00");
const lab = strategyLab({ file: ":memory:", auto: false, clock: () => sessionTime });
const noSession = { state: "offline", configured: true };
const trialJob = () => ({
  state: "running",
  count: 1,
  skipped: 0,
  next: Date.now() + 60000,
  plan: { book: "5247", end: Date.now() + 120000 },
  capacity: { limit: 250, minimum: 427.87, fits: false },
  reference: { at: Date.now(), traded: Date.now() - 960000, seconds: 960 },
  checks: [
    { at: Date.now(), traded: Date.now() - 2000, seconds: 2, flagged: true, reason: "verified" },
  ],
});
try {
  app = await serve({ dir, ai: true, desktop: true, market: null, port: 0 });
  server = await preview({ root, preview: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
  const url = server.resolvedUrls.local[0];
  browser = await chrome.stock.newChrome(false);
  const page = await browser.newPage({ viewport: { width: 980, height: 670 } });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (err) => faults.push(err.message));
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === new URL(url).origin) return route.continue();
    faults.push("unexpected external request");
    return route.abort();
  });
  await page.exposeFunction("localOnly", async (cmd, { action, args } = {}) => {
    if (cmd === "desk_snapshot")
      return { market: { rows: catalog, dates: [], basket: [] }, online: true };
    if (cmd === "desk_call") {
      if (action.startsWith("lab/")) return lab.handle(action.slice(4), args);
      if (action === "stockholm") {
        fetches++;
        if (broken) throw Error("Avbrott i testet");
        return { rows: stocks, expected: stocks.length, fetched: Date.now(), stale: false };
      }
      if (action === "news" || action === "notices")
        return { groups: [], expires: Date.now() + 300000 };
      if (action === "headlines") return { book: args.book, stories: [], fetched: Date.now() };
      if (action === "hub/warm") return {};
      if (action === "hub/status") return trial ?? noSession;
      if (action === "hub/review" && args.mode === "test")
        return {
          options: args,
          token: args.compare ? "compare" : args.scan ? "screen" : "test",
          expires: Date.now() + 120000,
        };
      if (action === "hub/connect" && ["screen", "compare"].includes(args.token))
        return (trial = {
          id: "local-only",
          state: "scanning",
          configured: true,
          scan: {
            plan: {
              capital: 1000,
              start: Date.now() - 40000,
              end: Date.now() + (args.token === "compare" ? 1760000 : 560000),
            },
            ...(args.token === "compare"
              ? {
                  held: true,
                  name: "Exempel",
                  at: Date.now() - 8000,
                  ledgers: ["cross", "breakout", "recovery"].map((id, i) => ({
                    id,
                    stopped: false,
                    cash: i === 1 ? 799 : 1000,
                    quantity: i === 1 ? 2 : 0,
                    pnl: i === 1 ? -2.1 : 0,
                    fees: i === 1 ? 1 : 0,
                    feesIfClosed: i === 1 ? 1 : 0,
                    position: i === 1 ? "Exempel" : undefined,
                    fills:
                      i === 1
                        ? [
                            {
                              side: "buy",
                              name: "Exempel",
                              qty: 2,
                              price: 100,
                              fee: 1,
                              book: "100",
                              at: Date.now(),
                              traded: Date.now() - 8000,
                            },
                          ]
                        : [],
                  })),
                }
              : {}),
            state: "running",
            cash: 1000,
            quantity: 0,
            pnl: 0,
            reason: "Ingen köpsignal",
            eligible: 35,
            checks: 1,
            verified: 1,
            fills: [],
            history: [
              {
                name: "Exempel",
                book: "100",
                at: Date.now(),
                listAge: 945,
                age: 8,
                pairAge: 2,
                decisions:
                  args.token === "compare"
                    ? ["Ingen köpsignal", "Köpt till säljbudet", "Ingen köpsignal"]
                    : undefined,
                verified: true,
                reason: "Ingen köpsignal",
              },
            ],
            next: Date.now() + 40000,
          },
          until: Date.now() + 600000,
        });
      if (action === "hub/connect" && args.token === "test")
        return (trial = {
          id: "local-only",
          state: "testing",
          configured: true,
          job: trialJob(),
          until: Date.now() + 120000,
        });
      if (action === "hub/close") return (trial = noSession);
      if (action === "hub/instrument") {
        lookups.push(args.book);
        if (lookups.length === 1) {
          await pending;
          throw Error("Gammalt svar");
        }
        throw Error("Simulerat avbrott");
      }
      if (
        [
          "insights/day",
          "brief/view",
          "brief/save",
          "brief/shown",
          "state",
          "active/view",
          "ideas/view",
          "board/view",
          "studies/view",
        ].includes(action)
      )
        return app.desktopCall(action, args);
    }
    faults.push("Unexpected " + cmd + "/" + action);
    throw Error("Ej tillåtet i provet");
  });
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = { invoke: (c, a) => window.localOnly(c, a) };
  });
  const click = (name) => page.getByRole("button", { name, exact: true }).first().click();
  const key = (k) => page.keyboard.press("Alt+" + k);
  const find = page.getByLabel("Sök på listan", { exact: true });
  const main = page.getByRole("table", { name: "Svenska aktier" });
  await page.goto(url);
  await page.locator(".terminal-start").waitFor({ state: "detached" });
  assert.equal(fetches, 0);
  const intro = page.locator("main.lesson");
  await intro.waitFor();
  assert.ok(await intro.evaluate(el=>el.scrollWidth <= el.clientWidth+1));
  if (process.env.LAB_PREVIEW) await page.screenshot({path:join(process.env.LAB_PREVIEW,"initial-small.png")});
  await click("Starta marknadsflödet");
  await click("Starta flödet");
  await click("Översikt och notiser");
  await click("Fortsätt utan AI");
  await click("Stäng översikt");
  await key(4);
  await click("Planera första provet");
  await click("Granska prov");
  await click("Aktivera prov");
  await page.getByText("Redo för nästa handelsdag").waitFor();
  await click("Pausa prov");
  await click("Fortsätt");
  await page.getByRole("button", { name: "Pausa prov" }).waitFor();
  if (process.env.LAB_PREVIEW) {
    await page.setViewportSize({ width: 1400, height: 890 });
    await page.screenshot({ path: join(process.env.LAB_PREVIEW, "plan.png") });
  }
  for (let i = 0; i < 42; i++) {
    sessionTime = Date.parse("2026-12-30T09:00:00+01:00") + 60000 * i;
    lab.record({
      stale: false,
      fetched: sessionTime,
      expected: 6,
      rows: Array.from({ length: 6 }, (_, j) => {
        const price = 110 + j + Math.sin(j + i / 8) * 0.4;
        return {
          book: String(200 + j),
          ticker: "TEST " + j,
          venue: "XSTO",
          currency: "SEK",
          bid: price - 0.02,
          ask: price + 0.02,
          turnover: 3000000 + i * (j + 10) * 1000,
          day: j,
          price,
          time: sessionTime - 910000 - (j===5 ? i%2*60000 : 0),
        };
      }),
    });
  }
  await click("Jämför regler");
  await page.getByRole("table", { name: "Jämför regler" }).waitFor();
  await page.getByRole("columnheader",{name:"Antal regler"}).waitFor();
  await page.getByLabel("Visa regler",{exact:true}).selectOption("all");
  await page.getByRole("columnheader",{name:"Antal regler"}).waitFor({state:"detached"});
  await click("Nästa sida");
  await page.getByText(/2 \/ 1\s000/).waitFor();
  await page.getByLabel("Sök regel").fill("10000");
  await click("Visa regel");
  await page.getByText("Regel S10000", { exact: true }).waitFor();
  await click("Beslut");
  await page.getByRole("table", { name: "Beslut och utfall" }).waitFor();
  await page.getByLabel("Kostnad tur och retur").selectOption("50");
  await page.getByLabel("Visa handelsdag").selectOption("2026-12-30");
  await click("S05000");
  await page.getByText("Regel S05000", { exact: true }).waitFor();
  assert.equal(await page.locator(".lab-stats strong").first().innerText(), "42");
  await page.getByText("10 / 10", { exact: true }).waitFor();
  if (process.env.LAB_PREVIEW)
    await page.screenshot({ path: join(process.env.LAB_PREVIEW, "lab.png") });
  await click("Breddprov");
  await page.getByRole("table", {name:"Bredd per grupp"}).waitFor();
  assert.equal(await page.getByRole("table", {name:"Kompletterande regler"}).locator("tbody tr").count(),6);
  assert.match(await page.locator(".lab-breakdown strong").first().innerText(),/\d/);
  await page.locator(".lab-breadth").evaluate((el)=>el.scrollIntoView({block:"start"}));
  if(process.env.LAB_PREVIEW)await page.screenshot({path:join(process.env.LAB_PREVIEW,"breadth.png")});
  await page.setViewportSize({ width: 980, height: 670 });
  assert.ok(await page.locator(".lab-view").evaluate((el) => el.scrollWidth === el.clientWidth));
  await click("Beslut");
  await page.getByRole("table", {name:"Beslut och utfall"}).waitFor();
  if (process.env.LAB_PREVIEW)
    await page.screenshot({ path: join(process.env.LAB_PREVIEW, "small.png") });
  await click("Avsluta prov");
  await page.locator(".lab-dialog").getByRole("button", { name: "Avsluta prov" }).click();
  await page.locator(".lab-indicator.stopped").waitFor();
  await click("Dagskurser");
  await page.getByText("Testa en strategi", { exact: true }).waitFor();
  await key(1);
  const venue = page.getByLabel("Handelsplats", { exact: true });
  await venue.selectOption("ALL");
  for (const [name, count] of [
    ["Nyckeltal", 8],
    ["Alla kolumner", 12],
    ["Utveckling", 8],
  ]) {
    await click(name);
    assert.equal(await main.getByRole("columnheader").count(), count);
    if (count === 8)
      assert.equal(
        await page.locator(".equity-scroll").evaluate((el) => el.scrollWidth - el.clientWidth),
        0,
      );
  }
  await main.locator('tr[data-book="30000"]').waitFor();
  const scroll = page.locator(".equity-scroll");
  await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await main.locator('tr[data-book="30999"]').waitFor();
  assert.equal(await main.getAttribute("aria-rowcount"), "1001");
  assert.ok((await main.locator("tr[data-book]").count()) < 80);
  await find.fill("Exempel 0");
  await click("Lägg till i Min lista · Exempel 0");
  await key(8);
  await page.locator(".desk-company").first().waitFor();
  await key(1);
  await find.waitFor();
  assert.equal(await find.inputValue(), "Exempel 0");
  assert.equal(await venue.inputValue(), "ALL");
  await find.fill("Exempel 1");
  await click("Lägg till i Min lista · Exempel 1");
  await key("a");
  await click("Prova realtid · 2 min");
  await click("Öppna BankID och starta provet");
  const check = page.locator(".quote-trial");
  await check.getByText("Realtid vid mätningen").waitFor();
  await check.getByText(/Köpgränsen är/).waitFor();
  assert.equal(await check.locator(".checkrow").count(), 2);
  assert.equal(await page.getByRole("button", { name: "Sätt in pengar" }).count(), 0);
  assert.ok(await check.evaluate((el) => el.scrollWidth <= el.clientWidth));
  trial = { ...noSession, trialResult: { ...trial.job, state: "finished" } };
  await click("Stäng resultat");
  await check.waitFor({ state: "detached" });
  await click("Prova urval · 10 min");
  await page.getByText("Urval på Stockholmsbörsen · 10 min").waitFor();
  await click("Öppna BankID och starta provet");
  await check.getByText("945 s").waitFor();
  await check.getByText("8 s", { exact: true }).waitFor();
  assert.ok(await check.evaluate((el) => el.scrollWidth <= el.clientWidth));
  assert.equal(await page.getByRole("button", { name: "Sätt in pengar" }).count(), 0);
  trial = { ...noSession, scanResult: { ...trial.scan, state: "finished" } };
  await click("Stäng resultat");
  await check.waitFor({ state: "detached" });
  await click("Jämför strategier · 30 min");
  await page.getByText("Tre strategier · 30 min").waitFor();
  await click("Öppna BankID och starta provet");
  const cards = check.getByRole("group", { name: "Välj strategi för detaljer" });
  await cards.getByRole("button", { name: /Utbrott/ }).click();
  await check.getByRole("button", { name: "Avbryt och koppla från" }).waitFor();
  assert.ok(
    await check
      .getByRole("button", { name: "Avbryt och koppla från" })
      .evaluate((el) => el.getBoundingClientRect().top >= 48),
  );
  await check.getByText(/Köp 2 Exempel/).waitFor();
  await check.locator("tbody").getByText("Köpt till säljbudet").waitFor();
  assert.equal(await page.getByRole("button", { name: "Sätt in pengar" }).count(), 0);
  for (const w of [980, 1400]) {
    await page.setViewportSize({ width: w, height: 820 });
    assert.ok(await check.evaluate((el) => el.scrollWidth <= el.clientWidth));
    if (process.env.SEEBERG_UI_PREVIEW)
      await page.screenshot({
        path: join(process.env.SEEBERG_UI_PREVIEW, "strategier-" + w + ".png"),
      });
  }
  await cards.getByRole("button", { name: /Återhämtning/ }).click();
  assert.equal(await check.getByText(/Köp 2 Exempel/).count(), 0);
  await click("Avbryt och koppla från");
  await check.waitFor({ state: "detached" });
  await click("Utforska");
  await click("Listor");
  await page.locator(".bcol .bhit").first().waitFor();
  await click("Min lista i Bevakning");
  await page.locator(".desk-company").first().waitFor();
  assert.equal(await page.locator(".desk-company").count(), 2);
  await key(5);
  const editor = page.getByLabel("Fråga", { exact: true });
  await editor.fill("Tidigare fråga");
  await key(2);
  await click("Jämför alla 2");
  const pair = page.getByRole("table", { name: "Aktier sida vid sida" });
  await pair.waitFor();
  assert.equal(await pair.getByRole("columnheader").count(), 3);
  await click("Jämför i AI-chatten");
  await page.getByLabel("Lämna jämförelsen").waitFor();
  assert.match(await editor.inputValue(), /Exempel 0, Exempel 1/);
  await click("Lämna jämförelsen");
  assert.equal(await editor.inputValue(), "Tidigare fråga");
  await key(2);
  await click("Räkna på Exempel 1");
  await page.getByLabel("Köpkurs", { exact: true }).fill("100");
  await page.getByLabel("Courtage per affär").fill("5");
  await page.locator(".desk-scenarios button").last().click();
  assert.match(await page.locator(".desk-result").innerText(), /80,00 kr/);
  const open = async (text) => {
    await page.keyboard.press("Control+k");
    const q = page.getByLabel("Sök bolag eller verktyg", { exact: true });
    await q.fill(text);
    await q.press("Enter");
    await page
      .locator(".instrument-wait")
      .getByRole("heading", { name: text, exact: true })
      .waitFor();
  };
  await open("Exempel 0");
  await open("Exempel 1");
  release();
  await page.getByText(/Simulerat avbrott/).waitFor();
  assert.deepEqual(lookups, ["30000", "30001"]);
  assert.equal(await page.getByText(/Gammalt svar/).count(), 0);
  await key(1);
  await find.waitFor();
  broken = true;
  await page.getByTitle(/Läs om sparade data/).click();
  await page.getByText(/Visar föregående lista/).waitFor();
  await key(2);
  await page.locator(".versus").getByText("Visar tidigare lista", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Jämför i AI-chatten" }).isDisabled(), true);
  broken = false;
  await page.getByTitle(/Läs om sparade data/).click();
  await page.locator(".versus .desk-status").getByText("Avanza · publika uppgifter").waitFor();
  assert.ok(fetches >= 3);
  assert.deepEqual(faults, []);
  console.log(
    "Godkänt · 1 000 aktier, gemensamma stjärnor, jämförelse, utkast, kalkyl, sena svar, avbrott och återhämtning.",
  );
} finally {
  lab.close();
  release();
  await browser?.close();
  await server?.close();
  await app?.close();
  rmSync(dir, { recursive: true, force: true });
}
