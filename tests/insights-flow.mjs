// The only browser in this test loads the built frontend. The service runs
// in a new directory. No user state, credentials or external requests.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "../desktop/node_modules/vite/dist/node/index.js";
import { modules } from "../bank-link.mjs";
import { serve } from "../server.mjs";
import { lab as outlookLab } from "../outlook-store.mjs";
import { base, seed, board, at, start as nextDay } from "./outlook-fixture.mjs";
import { setup, snapshot, start, minute } from "./insights-fixture.mjs";
const chrome = await modules(process.env.AVANZA_MCP_DIR);
const dir = mkdtempSync(join(tmpdir(), "st-insights-ui-"));
const root = fileURLToPath(new URL("../desktop/", import.meta.url));
const catalog = JSON.parse(
  readFileSync(new URL("../src-tauri/catalog.json", import.meta.url), "utf8"),
);
let browser, server, app, page, lab, movement, publicBoard;
const requests = [];
const faults = [],
  thumbs = process.env.LAB_PREVIEW;
let exportsCount = 0,
  folderCount = 0;
try {
  const size = 40;
  const live = snapshot(50, size);
  live.fetched = start + 9 * 60 * minute;
  live.rows.forEach((r) => {
    r.report = "2027-01-19";
    r.time = live.fetched - 65 * minute;
  });
  lab = setup(dir, {
    sector: async (id) => ({
      stale: false,
      rows: live.rows.filter((_, i) => i % 2 === Number(id !== "8")),
    }),
  });
  lab.begin();
  lab.news("Exempel 2 höjer prognosen efter starkare efterfrågan");
  for (let i = 0; i < 50; i++) lab.frame(i);
  lab.set(live.fetched);
  lab.restart();
  lab.desk.observe(live);
  lab.news("Delårsrapport för fjärde kvartalet", "30002");
  lab.news("Exempel 4 får order från europeisk industrikund", "30004");
  lab.news("Riktkursen för Exempel 1 höjs till 124 kronor", "30001");
  app = await serve({ dir: join(dir, "app"), ai: true, desktop: true, market: null, port: 0 });
  server = await preview({ root, preview: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
  const url = server.resolvedUrls.local[0];
  browser = await chrome.stock.newChrome(false);
  page = await browser.newPage({ viewport: { width: 1400, height: 890 } });
  page.setDefaultTimeout(4500);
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
      requests.push(action);
      if (action.startsWith("lab/")) return lab.lab.handle(action.slice(4), args);
      if (action === "insights/export") {
        assert.deepEqual(args, { run: 1, day: "2026-12-30" });
        const { html, done, pending, now } = await lab.run("export", args);
        assert.ok(html.includes("Vad gick att mäta?"));
        assert.doesNotMatch(
          html,
          /Unikt lokalt utkast|Alternativ|Årsrapport|höjer prognosen|<script/i,
        );
        exportsCount++;
        return { name: "Seeberg 2026-12-30 - prov 1 - 20261230 18.30.00.html", done, pending, now };
      }
      if (action === "insights/folder") {
        assert.deepEqual(args, {});
        folderCount++;
        return { opened: true };
      }
      if (action.startsWith("insights/")) return lab.run(action.slice(9), args);
      if (action === "stockholm") return publicBoard ?? live;
      if (action === "outlook/view" && movement) return movement.handle("view", args);
      if (action === "news" || action === "notices")
        return { groups: [], expires: Date.now() + 300000 };
      if (action === "headlines") return { book: args.book, stories: [], fetched: Date.now() };
      if (action === "hub/warm") return {};
      if (action === "hub/status") return { state: "offline", configured: true };
      if (action === "chat/context")
        return {
          book: args.book,
          cut: lab.clock(),
          gaps: [],
          facts: [
            {
              id: "R1",
              title: "Testad rapport",
              type: "reports",
              text: "Underlag för prov.",
              at: start,
              source: "Prov",
            },
          ],
        };
      if (
        [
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
    throw Error("Utanför provet");
  });
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = { invoke: (c, a) => window.localOnly(c, a) };
    localStorage.setItem(
      "seeberg.library.v2",
      JSON.stringify({ ids: ["30001", "30002", "30003"], instruments: [] }),
    );
  });
  const click = (name) => page.getByRole("button", { name, exact: true }).first().click();
  const key = (k) => page.keyboard.press("Alt+" + k);
  const photo = async (name, selector = "main.insight:visible") => {
    const main = page.locator(selector).first();
    await main.waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      );
    });
    const overflow = await main.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(overflow <= 1, name + " has horizontal overflow " + overflow);
    if (thumbs) await page.screenshot({ path: join(thumbs, "desk-" + name + ".png") });
    assert.deepEqual(faults, []);
  };
  await page.goto(url);
  await page.locator(".terminal-start").waitFor({ state: "detached" });
  await page.getByText("−400 kr", { exact: true }).waitFor();
  await photo("example", "main.lesson");
  await page.getByLabel("Antal uppgångar").press("ArrowRight");
  await page.getByText("+200 kr", { exact: true }).waitFor();
  for (let i = 0; i < 10; i++) await page.getByLabel("Courtage per order").press("ArrowRight");
  assert.equal(await page.locator(".ex-overview strong").innerText(), "0 kr");
  await click("Återställ");
  await click("Starta marknadsflödet");
  await click("Avbryt");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.deepEqual(
    requests.filter((x) =>
      ["stockholm", "news", "notices", "headlines", "hub/warm", "brief/auto"].includes(x),
    ),
    [],
  );
  await click("Starta marknadsflödet");
  await click("Starta flödet");
  await click("Översikt och notiser");
  await click("Fortsätt utan AI");
  await click("Stäng översikt");
  await page.getByRole("table", { name: "Sedan senaste besöket" }).waitFor();
  await photo("home");
  await page.locator(".i-home .i-story").first().click();
  await page.locator(".i-timeline .i-context").waitFor();
  await click("Hela arkivet");
  await page.locator(".i-timeline .i-story").first().waitFor();
  await photo("news");
  await click("Jämför reaktioner");
  await page.getByRole("table", { name: "Kursreaktioner per typ av händelse" }).waitFor();
  await click("5 min");
  await page.getByText("Medräknad", { exact: true }).first().waitFor();
  await photo("reaction");
  await click("5 dagar");
  await page
    .getByText(/Ingår 0 av 4 · Överlappar 0/)
    .first()
    .waitFor();
  await click("Jämför reaktioner");
  await page.getByLabel("Typ av händelse").selectOption("riktkurs");
  await page.getByRole("heading", { name: "1 händelse" }).waitFor();
  await key("b");
  await click("Hämta branscher");
  await page.getByLabel("Bransch", { exact: true }).waitFor();
  await photo("screen");
  await page.getByLabel("Sök för bolagsanalys").fill("TEST 2");
  await click("Exempel 2");
  await page.getByRole("table", { name: "Branschjämförelse" }).waitFor();
  await photo("profile");
  await click("Värdering");
  const rate = page.getByLabel("Bas tillväxt", { exact: true });
  await rate.fill("6");
  await photo("valuation");
  await click("Min tes");

  await page.getByPlaceholder("Vad är det marknaden missbedömer?").fill("Unikt lokalt utkast");
  await key("d");
  await key("b");
  assert.equal(
    await page.getByPlaceholder("Vad är det marknaden missbedömer?").inputValue(),
    "Unikt lokalt utkast",
  );
  await page.getByPlaceholder("Vilken annan förklaring håller bäst?").fill("Alternativ");
  await page.getByPlaceholder("Ange ett mätbart villkor").fill("Villkor");
  await page.getByPlaceholder("Rapport, period och sida").fill("Årsrapport");
  await page.locator(".i-paper input[type=date]").fill("2027-01-29");
  await click("Spara tes");
  await page.getByText(/Tesen är sparad/).waitFor();
  await click("Rapporter och ägare");
  await page.locator(".i-docs .kit-list summary").first().click();
  await page.getByText("Testad rapport").waitFor();
  await photo("sources");
  await key(4);
  await click("Jämför modeller");
  await page.getByRole("table", { name: "Modellresultat" }).waitFor();
  await photo("models");
  await click("Val per omgång");
  await page.getByRole("table", { name: "Låsta modellval" }).waitFor();
  await page.getByLabel("Visa omgång").selectOption("1");
  await page
    .getByRole("table", { name: "Låsta modellval" })
    .getByText("Mätbar", { exact: true })
    .first()
    .waitFor();
  const evidence = page.getByLabel("Underlag vid låsningen");
  assert.match(await evidence.innerText(), /Bolagsnyheter · 1 av 6/);
  assert.match(await evidence.innerText(), /1 av 6 aktieslag i det ursprungliga/);
  await photo("model-detail");
  await click("AI mot övriga");
  await page.getByRole("table", { name: "AI jämfört med övriga" }).waitFor();
  await click("Olika val");
  await page.getByRole("table", { name: "Överlapp mot låst regel" }).waitFor();
  await photo("overlap");
  await click("Laboratorium");
  await click("Granska data för S05000");
  assert.equal(await page.getByLabel("Handelsdag för datakvalitet").inputValue(), "1@2026-12-30");
  await page.locator(".q-period").first().waitFor();
  await photo("quality");
  await click("Spara rapport");
  await click("Avbryt");
  assert.equal(exportsCount, 0);
  await click("Spara rapport");
  await click("Spara lokalt");
  await page.getByText(/^Sparad · Seeberg/).waitFor();
  await photo("quality-save");
  assert.equal(exportsCount, 1);
  assert.equal(folderCount, 0);
  await click("Öppna mappen");
  await page.getByLabel("Lokal dagsrapport").getByRole("button", { name: "Stäng" }).click();
  assert.equal(folderCount, 1);
  assert.equal(exportsCount, 1);
  await click("Hela provet");
  await page.getByRole("table", { name: "Dag för dag" }).waitFor();
  await photo("whole-run");
  await page.getByRole("button", { name: /^Hur många olika aktier väljer tolv regler/ }).click();
  await page.getByLabel("Valda regel-id").waitFor();
  assert.equal(await page.locator(".q-rules span").count(), 12);
  assert.match(await page.locator(".q-rules span").first().innerText(), /S05000/);
  await page.locator(".q-panel").scrollIntoViewIfNeeded();
  await photo("rules-group");
  await click("Minst 6 min emellan");
  await page.getByRole("button", { name: /^Granska 30 dec/ }).click();
  await page.locator(".q-period").first().waitFor();
  await page.locator(".q-period").first().click();
  const logTable = page.getByRole("table", { name: "Beslutslogg" });
  await logTable.waitFor();
  assert.equal(await logTable.locator("tbody tr").count(), 24);
  await page.getByLabel("Filtrera beslut").selectOption("separate");
  await logTable
    .getByRole("button", { name: /^Detaljer / })
    .first()
    .click();
  await page.getByText("Första avslutet syntes").waitFor();
  await photo("quality-log");
  await click("Stäng detaljer");
  await click("Rensa");
  await click("Jämför urval");
  const compareTable = page.getByRole("table", { name: "Mätbarhet per urval" });
  await compareTable.waitFor();
  await click("Minst 6 min emellan");
  assert.equal(await compareTable.locator("tbody tr").count(), 8);
  await photo("quality-compare");
  await click("Spela upp dagen");
  await click("Spela upp");
  await page.waitForFunction(() => +document.querySelector(".i-track input")?.value > 0);
  await click("Pausa återspelning");
  await click("Till slutet");
  await page.getByText("Slut på inspelningen", { exact: true }).waitFor();
  assert.ok(!(await page.locator(".i-replay-log").innerText()).includes("Köp "));
  await page.getByLabel("Filtrera uppspelning").selectOption("missed");
  await page.getByTitle("Gå till beslutet").first().waitFor();
  await photo("missed");
  await page.getByTitle("Gå till beslutet").last().click();
  assert.equal(await page.getByLabel("Filtrera uppspelning").inputValue(), "signals");
  assert.ok(!(await page.locator(".i-replay-log").innerText()).includes("mottaget"));
  await click("Övning");
  const costPreview = page.getByRole("table", { name: "Övningskassor vid dagens slut" });
  assert.equal(await costPreview.count(), 0);
  await click("Till slutet");
  await page.locator(".i-logitem .i-tag").first().waitFor();
  await costPreview.waitFor();
  assert.equal(await costPreview.locator("tbody tr").count(), 4);
  await photo("replay");
  await click("Granska första skillnad · Utan courtage");
  await costPreview.waitFor({ state: "detached" });
  await click("Till slutet");
  await costPreview.waitFor();
  await page.getByLabel("Stresstest").selectOption("shock");
  await click("Till slutet");
  await page
    .getByText(/Konstruerat/)
    .first()
    .waitFor();
  await page.setViewportSize({ width: 980, height: 670 });
  await photo("small-play");
  const positions = await page
    .locator(".i-replay .cost-inputs select")
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  assert.equal(positions.length, 3);
  assert.equal(
    new Set(positions).size,
    1,
    "Alla tre kostnadsfält ska rymmas på en rad i återspelningen",
  );
  await key("d");
  await page.getByText("1 sparat bolag").first().waitFor();
  const agenda = await page
    .locator(".i-home .i-card")
    .filter({ hasText: "Nästa hållpunkter" })
    .locator(".i-row")
    .allTextContents();
  assert.ok(agenda[0].includes("Rapport"));
  assert.ok(agenda.at(-1).includes("Följ upp tes"));
  await photo("small");
  await page.getByTitle("Ljust tema", { exact: true }).click();
  await page.getByRole("button", { name: /Datakvalitet ·/ }).click();
  await page.locator(".q-period").first().waitFor();
  assert.equal(await page.getByLabel("Handelsdag för datakvalitet").inputValue(), "1@2026-12-30");
  await photo("small-quality");
  await click("Spara rapport");
  await photo("small-save");
  await click("Avbryt");
  await click("Jämför urval");
  await photo("small-compare");
  await page.keyboard.press("Control+k");
  await page.getByLabel("Sök bolag eller verktyg").fill("Datakvalitet");
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: "Datakvalitet" }).waitFor();
  await key("b");
  await click("Värdering");
  await photo("light");
  await click("Alla bolag");
  await photo("light-screen");
  await key(3);
  await click("Nyhetsflöde");
  await page.locator(".newsroom").waitFor();
  await click("Händelsearkiv");
  await page.locator(".i-timeline .i-context").waitFor();
  await photo("small-events");
  await click("Jämför reaktioner");
  await page.getByRole("table", { name: "Kursreaktioner per typ av händelse" }).waitFor();
  await photo("small-study");
  assert.deepEqual(faults, []);
  assert.equal(lab.calls, 0);
  // The fake model lives entirely inside the fixture. The app itself has
  // no model connection. Rewind to just before the first round, then to
  // the second open preview, to exercise both states on the same tape.
  lab.set(start + 3 * minute);
  await key(4);
  await click("Jämför modeller");
  await page.getByText("Väntar på första förhandsvalet").waitFor();
  await photo("pending");
  lab.set(start + 31 * minute);
  await click("Uppdatera modeller");
  await click("Granska AI-fråga");
  const prompt = page.locator(".i-prompt");
  await prompt.waitFor();
  assert.doesNotMatch(await prompt.innerText(), /Unikt lokalt utkast|Alternativ|Årsrapport/);
  await click("Stäng förhandsvisning");
  assert.equal(lab.calls, 0);
  await click("Granska AI-fråga");
  await page.getByRole("button", { name: /^Skicka en fråga ·/ }).click();
  await page.getByText("Svar låst", { exact: true }).waitFor();
  assert.equal(lab.calls, 1);
  assert.equal(await page.getByText("Granska AI-fråga").count(), 0);
  let now = at(base);
  movement = outlookLab({ file: ":memory:", clock: () => now });
  movement.prime(seed());
  movement.accept(board(base, now));
  const locked = movement.handle("toggle", { active: true }).current;
  now = at(nextDay, "12:00");
  publicBoard = { ...board(nextDay, now), sectors: [] };
  publicBoard.rows.find((r) => r.book === locked.plan.lists.move[0]).time = now + 1;
  movement.accept(publicBoard);
  await page.clock.setFixedTime(new Date(now));
  await key(1);
  await page.getByTitle("Läs om sparade data och kontrollera publika flöden").click();
  await click("Rörelsebevakning");
  const previewBand = page.getByLabel("Preliminär avstämning");
  await previewBand.waitFor();
  assert.match(await previewBand.innerText(), /109 av 110/);
  assert.match(await previewBand.innerText(), /1 utan jämförelse/);
  assert.equal(await page.locator(".out-trade").count(), 5);
  assert.equal(await page.locator(".out-trade").first().innerText(), "Saknas");
  await photo("movement-small", ".outlook:visible");
  await page.setViewportSize({ width: 1400, height: 890 });
  await page.getByTitle("Mörkt tema", { exact: true }).click();
  await page.locator(".out-title select").selectOption("frequent");
  await page.locator(".out-name").last().click();
  await photo("movement", ".outlook:visible");
  await page.clock.setFixedTime(new Date(now + 90000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await previewBand.waitFor({ state: "detached" });
  assert.equal(await page.locator(".out-trade").count(), 0);
  assert.equal(await page.locator(".out-name").count(), 5);
  assert.equal(movement.handle("view").summary.done, 0);
  assert.equal(movement.handle("view").current.digest, locked.digest);
  assert.equal(lab.calls, 1);
  await key(1);
  await click("Marknadslista");
  const automatic = page.getByRole("button", { name: "Automatiska uppdateringar" });
  await automatic.click();
  await page.getByTitle("Fortsätt uppdatera").waitFor();
  assert.equal(await automatic.getAttribute("aria-pressed"), "false");
  const paused = requests.length;
  await page.reload();
  await page.locator(".terminal-start").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Räkneexempel", exact: true }).waitFor();
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await key(1);
  await page.getByText("Följ Stockholmsbörsen", { exact: true }).waitFor();
  assert.deepEqual(
    requests
      .slice(paused)
      .filter((x) =>
        ["stockholm", "news", "notices", "headlines", "hub/warm", "brief/auto"].includes(x),
      ),
    [],
  );
  assert.deepEqual(faults, []);
  console.log(
    "Godkänt · startsida, nyheter, bransch, värdering, sparad tes, utkast, omgångar, datakvalitet, dagsjämförelse, återspelning och rörelsebevakning. Inga externa anrop.",
  );
} catch (e) {
  console.error(faults);
  if (thumbs && page) await page.screenshot({ path: join(thumbs, "desk-error.png") });
  throw e;
} finally {
  await browser?.close();
  await server?.close();
  await app?.close();
  movement?.close();
  lab?.close();
  rmSync(dir, { recursive: true, force: true });
}
