import { stocks, getStock } from "./market.mjs";
import { rankCards, breakdown } from "./scenario.mjs";
import { companies, directories, storyText } from "./guide.mjs";
import { stockholm } from "./decision.mjs";

const $ = (s) => document.querySelector(s),
  out = $("#content"),
  dialog = $("dialog");
try {
  document.documentElement.dataset.mode =
    localStorage.getItem("seeberg.mode") === "dark" ? "dark" : "light";
} catch {}
const fmt = (x, n = 1) =>
  Number.isFinite(x)
    ? x.toLocaleString("sv-SE", { minimumFractionDigits: n, maximumFractionDigits: n })
    : "–";
const pct = (x) => (x == null ? "–" : fmt(x) + " %"),
  kr = (x) => (x == null ? "–" : fmt(x / 100, 2) + " kr");
const when = (t) =>
  t
    ? new Date(t).toLocaleString("sv-SE", {
        timeZone: "Europe/Stockholm",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "–";
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const tone = (v, text) =>
  '<span class="' + (v > 0 ? "gain" : v < 0 ? "drop" : "") + '">' + text + "</span>";
const action = (go, text, value = "", cls = "") =>
  '<button data-go="' +
  go +
  '" class="' +
  cls +
  '" data-value="' +
  esc(value) +
  '">' +
  text +
  "</button>";
const anchor = (url, text) =>
  '<a target="_blank" rel="noopener noreferrer" href="' + esc(url) + '">' + text + " ↗</a>";
const stat = (key, value) => "<div><small>" + key + "</small><strong>" + value + "</strong></div>";
const badge = (text) => '<span class="badge">' + esc(text) + "</span>";
const stock = (book) => stocks.find((s) => s.book === book);
const pick = (id, current, all = false) =>
  '<select aria-label="Bolag" id="' +
  id +
  '">' +
  (all ? '<option value="">Alla bolag</option>' : "") +
  stocks
    .map(
      (s) =>
        '<option value="' +
        s.book +
        '" ' +
        (current === s.book ? "selected" : "") +
        ">" +
        esc(s.name) +
        "</option>",
    )
    .join("") +
  "</select>";
const active = () => data.job && !data.job.finished;
const from = (book) => "https://www.avanza.se/aktier/om-aktien.html/" + book;
const jump = () =>
  '<div class="group">' +
  anchor("/#kallor-" + book, "Källor") +
  anchor("/ideer#ny." + book, "Ny idé") +
  "</div>";
const pages = ["stocks", "reports", "news", "trial", "forward", "live"];
let data,
  busy = false,
  preview = null,
  book = "5269",
  filter = "",
  category = "",
  period = "",
  fees = 0,
  unread = false;
let page = pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : "stocks";
let settings = { growth: 6, required: 9, exit: 18 };
const selected = () => {
  const c = data.cards.find((c) => c.book === book);
  return c ? { ...c, news: data.inbox.stories.filter((t) => t.books.includes(book)) } : null;
};
const say = (text) => ($("#status").textContent = text);
async function api(name, args = {}) {
  if (window.seeberg) return window.seeberg.call("board/" + name, args);
  const response = await fetch("/api/board/" + name, {
    method: "POST",
    headers: { "X-Terminal": "local", "Content-Type": "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(85000),
  });
  const body = await response.json();
  if (!response.ok) throw Error(body.error || "Uppdatera sidan.");
  return body;
}
async function run(fn) {
  if (busy) return;
  busy = true;
  document.body.setAttribute("aria-busy", "true");
  say("");
  $("#problem").textContent = "";
  try {
    await fn();
  } catch (err) {
    const msg =
      err.name === "TimeoutError"
        ? "Ingen kontakt. Uppdatera innan du försöker igen."
        : err.message;
    if (dialog.open) $("#problem").textContent = msg;
    else say(msg);
  } finally {
    busy = false;
    document.body.removeAttribute("aria-busy");
  }
}
function running() {
  const j = data.job;
  if (!j) {
    $("#running").innerHTML = "";
    return;
  }
  const note = j.finished
    ? esc(j.reason) + " · " + when(j.finished)
    : "Nästa kontroll tidigast " + when(j.next);
  $("#running").innerHTML =
    '<div class="between strip"><div><b>' +
    (j.test ? "Realtidsprov · " + stock(j.test.book).id : "Bevakning") +
    " · " +
    j.log.length +
    " av " +
    j.maximum +
    "</b><small>" +
    note +
    '</small></div><div class="group">' +
    action("log", "Logg", "", "link") +
    (active() ? action("stop", "Stoppa", j.ticket) : "") +
    "</div></div>";
}
function render() {
  window.seeberg?.section?.(page, book);
  $("#date").textContent =
    window.seeberg && ["stocks", "reports", "news"].includes(page)
      ? "Sparade uppgifter · " + stocks.length + " bolag"
      : "STOCKHOLM   /   " + stockholm(data.now);
  $("#linked").textContent = data.linked
    ? "Avanza MCP konfigurerad"
    : "Anslut Avanza MCP i terminalen";
  $('[data-go="setup"]').disabled = !!active() || !data.linked;
  for (const el of document.querySelectorAll("nav button"))
    el.setAttribute("aria-current", String(el.dataset.go === page));
  running();
  out.innerHTML = { stocks: companiesView, reports, news, trial, forward, live }[page]();
  if (page === "stocks") showRows();
  if (page === "stocks" && window.seeberg && data.cards.length === 0 && data.linked) {
    const info = document.createElement("p");
    info.className = "watch-connect";
    info.textContent =
      "Välj Bevaka bolag och sedan En runda för att hämta de tio bolagen. Öppna en rad om du bara vill läsa om ett bolag.";
    out.prepend(info);
  }
  if (!data.linked && window.seeberg) {
    const link = document.createElement("a");
    link.href = "/";
    link.textContent = "Anslut Avanza MCP";
    const note = document.createElement("p");
    note.className = "watch-connect";
    note.append(link, " för att hämta fler uppgifter. Du kan läsa sparade data direkt.");
    out.prepend(note);
  }
}
function companiesView() {
  const control = (key, label, min, max) =>
    "<label>" +
    label +
    '<input id="' +
    key +
    '" type="number" step="any" min="' +
    min +
    '" max="' +
    max +
    '" value="' +
    settings[key] +
    '"></label>';
  return (
    '<section class="pane"><div class="between"><div><div class="eyebrow">VÄRDERING  /  FEM ÅR</div><h2>Vad är vinsten värd om fem år?</h2></div>' +
    badge(data.cards.length + " av 10 hämtade") +
    "</div>" +
    "<p>Jämför priset med ett möjligt värde om fem år, omräknat till dagens kronor. Byt antagandena och se vilka bolag som faller bort i ett svagare scenario.</p>" +
    '<div class="assume">' +
    control("growth", "Årlig vinsttillväxt, %", -30, 30) +
    control("required", "Avkastningskrav, %", 0, 30) +
    control("exit", "P/E om fem år", 1, 80) +
    '<div><small>Svagare scenario</small><b id="stress"></b></div></div><div id="rows"></div>' +
    "<details><summary>Hur tolkar jag värdegapet?</summary><p>Beräkna dagens pris delat med P/E. Låt vinsten per aktie växa i fem år, multiplicera med slutligt P/E och diskontera med ditt avkastningskrav. Gapet är skillnaden mot det hämtade priset i procent av priset. I det svagare fallet minskar tillväxten med 3 procentenheter och slutligt P/E med 20 %. Varje resultat använder dina antaganden.</p>" +
    "<p>Samma P/E passar sällan alla branscher. Kontrollera vilken period vinsten avser. Ett stort gap kan bero på en engångsvinst eller en risk. Utdelningar och kostnader ingår inte. För bank och investmentbolag visas andra mått i Rapporter. Underlag äldre än ett dygn eller kurs äldre än sju dygn behöver uppdateras.</p></details></section>"
  );
}
function showRows() {
  const cards = stocks.map(
    (s) => data.cards.find((c) => c.book === s.book) ?? { id: s.id, book: s.book },
  );
  const valid = Array.from(document.querySelectorAll(".assume input")).every(
    (el) => el.validity.valid && el.value !== "",
  );
  $("#stress").textContent = valid
    ? pct(settings.growth - 3) + " · P/E " + fmt(settings.exit * 0.8)
    : "Kontrollera värden";
  const rows = rankCards(cards, valid ? settings : {}, Date.now());
  const n = rows.filter((c) => Number.isFinite(c.case.stressed)).length;
  $("#rows").innerHTML =
    "<p>" +
    n +
    " jämförbara · " +
    (rows.length - n) +
    " utanför modellen · Sorterat efter svagare scenario</p>" +
    '<div class="quote headings"><span>Bolag</span><span>Kurs</span><span>P/E</span><span>Värdegap</span><span>Svagare</span><span>Nästa rapport</span><span></span></div>' +
    rows
      .map((c) => {
        const s = getStock(c.id),
          x = c.case;
        return (
          '<div class="quote"><div>' +
          action("detail", esc(s.name), s.book, "link") +
          "<small>" +
          s.id +
          " · " +
          s.sector +
          "</small></div>" +
          "<div><small>Kurs</small>" +
          (c.last ? fmt(c.last, 2) : "–") +
          '<small class="stamp">' +
          (c.quoteAt ? stockholm(c.quoteAt) : "") +
          "</small></div>" +
          "<div><small>P/E</small>" +
          fmt(c.ratios?.priceEarningsRatio) +
          "</div><div><small>Värdegap</small>" +
          tone(x.gap, pct(x.gap)) +
          "</div><div><small>Svagare</small>" +
          (x.reason ?? tone(x.stressed, pct(x.stressed))) +
          "</div><div><small>Nästa rapport</small>" +
          (c.event ?? "–") +
          "</div>" +
          "<div>" +
          action("detail", c.at ? "Granska" : "Öppna", c.book) +
          "</div></div>"
        );
      })
      .join("");
}
function excerpt(c) {
  const latest = c.report.rows[0];
  const blocks = [];
  if (latest) {
    const published = latest.published ? new Date(latest.published).toISOString() : "okänd";
    const label =
      "Avanza MCP · sammanfattning, ej original · " +
      c.id +
      " · " +
      latest.period +
      " · publicering " +
      published +
      " · hämtad " +
      new Date(c.at).toISOString() +
      " · " +
      from(c.book);
    for (const entry of latest.items) {
      const text = label + " · " + entry.text;
      if (blocks.join("\n\n").length + text.length + 2 <= 2200) blocks.push(text);
    }
  }
  for (const t of c.news.slice(0, 3)) {
    const text = storyText(t, t.firstSeen);
    if (blocks.join("\n\n").length + text.length + 2 <= 3500) blocks.push(text);
  }
  return blocks.join("\n\n");
}
function reports() {
  const s = stock(book),
    c = selected(),
    firm = companies[s.id];
  const head =
    '<section class="pane"><div class="between"><div><div class="eyebrow">BOLAGSGENOMGÅNG</div><h2>' +
    esc(s.name) +
    '</h2></div><div class="group">' +
    pick("firm", book) +
    (data.linked ? action("lookup", "Hämta bolag", book) : "") +
    "</div></div>" +
    "<p>" +
    esc(firm.lens) +
    '</p><div class="between"><div class="group">' +
    anchor(firm.reports, "Bolagets rapporter") +
    anchor(directories.Börsinformation, "FI") +
    anchor(from(book), "Avanza") +
    "</div>" +
    (c && excerpt(c)
      ? action(
          "transfer",
          window.seeberg ? "Granska i AI-chatten" : "Granska i Analys ↗",
          "",
          "primary",
        )
      : "") +
    (window.seeberg ? action("compare", "Öppna bolagsstudie", s.book) : "") +
    jump() +
    "</div>";
  if (!c)
    return (
      head +
      "<p>Inga uppgifter hämtade ännu. Välj Hämta bolag med Avanza MCP ansluten eller öppna originalkällorna.</p></section>"
    );
  const r = c.ratios;
  const fields =
    s.id === "INVE B"
      ? [stat("Beräknat NAV", fmt(c.nav?.nav, 2)), stat("Rabatt", pct(c.nav?.discount))]
      : s.sector === "Bank"
        ? [
            stat("P/B", fmt(r.priceBookRatio, 2)),
            stat("ROE", pct(r.returnOnEquity == null ? null : 100 * r.returnOnEquity)),
          ]
        : [
            stat("P/E", fmt(r.priceEarningsRatio)),
            stat(
              "ROCE",
              pct(r.returnOnCapitalEmployed == null ? null : 100 * r.returnOnCapitalEmployed),
            ),
            stat("Nettoskuld / EBITDA", fmt(r.netDebtEbitdaRatio)),
          ];
  const [last, prior] = c.report.rows;
  const pending = c.news.filter((t) => data.now - t.at <= 7 * 86400000);
  return (
    head +
    '<div class="stats">' +
    stat("Senaste kurs", fmt(c.last, 2)) +
    fields.join("") +
    stat("Nästa rapport", c.event ?? "–") +
    stat("Rubriker, 7 d", pending.length) +
    "</div>" +
    "<small>" +
    esc(c.status) +
    " vid hämtning · Kurs " +
    when(c.quoteAt) +
    " · Hämtat " +
    when(c.at) +
    " · Nyckeltalens period behöver kontrolleras.</small></section>" +
    '<div class="split"><section class="pane"><div class="eyebrow">RAPPORTUTDRAG  /  AVANZA</div><h2>Vad har ändrats?</h2>' +
    (prior
      ? "<p>" +
        last.period +
        " jämfört med " +
        prior.period +
        ". Teman som nämns i sammanfattningarna kan ändras även om verksamheten är oförändrad.</p>" +
        '<div class="changes">' +
        [
          ["Tillkom", last.added],
          ["Kvar", last.shared],
          ["Saknas nu", last.dropped],
        ]
          .map(
            ([label, arr]) =>
              "<div><small>" +
              label +
              "</small>" +
              (arr.length ? arr.map(badge).join("") : "–") +
              "</div>",
          )
          .join("") +
        "</div>"
      : "<p>Två rapportutdrag krävs för en jämförelse.</p>") +
    c.report.rows
      .map(
        (v, i) =>
          '<details class="block" ' +
          (i === 0 ? "open" : "") +
          "><summary>" +
          v.period +
          "<small>" +
          (v.published ? when(v.published) : "Publiceringstid okänd") +
          "</small></summary>" +
          v.items
            .map(
              (k) =>
                '<div class="point">' +
                k.topics.map(badge).join("") +
                "<p>" +
                esc(k.text) +
                "</p></div>",
            )
            .join("") +
          "</details>",
      )
      .join("") +
    "<p>Automatisk ämnesindelning efter ord i Avanzas sammanfattningar. Stäm av mot originalet. Presentationstid räknas aldrig som publicering. Bortsorterade utdrag · " +
    (c.report.rejected ?? "okänt") +
    ".</p></section>" +
    '<section class="pane"><div class="eyebrow">SENASTE RUBRIKER</div>' +
    c.news.slice(0, 5).map(story).join("") +
    action("stories", "Alla rubriker →", book, "link") +
    "</section></div>"
  );
}
function story(t) {
  const ids = (t.books ?? [book]).map((b) => stock(b).id).join(", ");
  return (
    "<article><small>" +
    esc(t.publisher) +
    " · " +
    when(t.at) +
    "</small><h3>" +
    (t.url ? anchor(t.url, esc(t.title)) : esc(t.title)) +
    "</h3><small>" +
    esc(ids) +
    " · " +
    esc(t.theme) +
    "</small></article>"
  );
}
function news() {
  const { input, duplicates, stories } = data.inbox;
  const themes = [...new Set(stories.map((s) => s.theme))].sort((a, b) => a.localeCompare(b, "sv"));
  const chosen = stories.filter(
    (t) =>
      (!filter || t.books.includes(filter)) &&
      (!category || category === t.theme) &&
      (!unread || data.now - t.at <= 86400000),
  );
  return (
    '<section class="pane"><div class="between"><div><div class="eyebrow">LOKALT ARKIV  /  AVANZA</div><h2>Nyheter</h2></div><div class="group">' +
    pick("filter", filter, true) +
    '<select id="category" aria-label="Ämne"><option value="">Alla ämnen</option>' +
    themes
      .map((t) => "<option " + (category === t ? "selected" : "") + ">" + t + "</option>")
      .join("") +
    "</select>" +
    action("day", unread ? "Visa alla datum" : "Senaste dygnet") +
    "</div></div>" +
    "<p>" +
    input +
    " poster · " +
    duplicates +
    " dubbletter · " +
    stories.length +
    " unika · " +
    chosen.length +
    " visas · " +
    data.cards.filter((c) => c.newsOk).length +
    " av 10 flöden tillgängliga vid senaste hämtning.</p>" +
    (chosen.length
      ? chosen.map(story).join("")
      : "<p>Inga matchande rubriker. Starta en kontroll med Bevaka bolag eller ändra urvalet.</p>") +
    "<p>En rubrik kan beröra flera bolag. Ämne är en ordmatchning. Läs hela artikeln och kontrollera ursprungskällan. Flera återgivningar av en nyhet kan fortfarande finnas här.</p></section>"
  );
}
function chart(r) {
  const pairs = r.curve,
    values = pairs.flatMap((p) => [p.trend, p.hold]).concat(10000000),
    min = Math.min(...values),
    max = Math.max(...values);
  const y = (v) => 180 - (155 * (v - min)) / Math.max(1, max - min);
  const line = (k) =>
    pairs.map((p, i) => (i ? "L" : "M") + (i * 800) / (pairs.length - 1) + " " + y(p[k])).join(" ");
  return (
    '<div class="legend"><span>Trendregeln</span><span>Köp och behåll</span></div>' +
    '<svg class="curve" role="img" aria-label="Månadsvisa värden för regeln och jämförelsen, tabell nedan" viewBox="0 0 800 200" preserveAspectRatio="none">' +
    '<path class="base" d="M0 ' +
    y(10000000) +
    ' H800"/><path class="line future" d="' +
    line("hold") +
    '"/><path class="line" d="' +
    line("trend") +
    '"/></svg>' +
    '<div class="between"><small>' +
    r.period.from +
    "</small><small>Streckad linje · 100 000 kr</small><small>" +
    r.period.to +
    "</small></div>"
  );
}
const tabulate = (cols, rows) =>
  '<div class="scroll"><table><thead><tr>' +
  cols.map((c) => '<th scope="col">' + c + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows.map((r) => "<tr>" + r.map((v) => "<td>" + v + "</td>").join("") + "</tr>").join("") +
  "</tbody></table></div>";
let draft;
function weights(p) {
  return tabulate(
    ["Bolag", "P/E", "ROCE", "Prisplats", "ROCE-plats", "Summa", "Fiktiv kassa", "Hämtat"],
    p.weights.map((t) => [
      t.id,
      fmt(t.pe, 2),
      pct(100 * t.roce),
      fmt(t.priceRank),
      fmt(t.qualityRank),
      fmt(t.sum),
      kr(t.budget),
      when(t.at),
    ]),
  );
}
function forward() {
  const p = data.forward;
  const header =
    '<section class="pane"><div class="between"><div><div class="eyebrow">PROV 02  /  FRAMÅT I TIDEN</div><h2>Pris och lönsamhet</h2></div>' +
    badge(p?.outcome ? "Avslutat" : p ? "Låst" : "Förhandsvisning") +
    "</div>" +
    "<p>Slår en korg med högre vikt i bolag med lågt P/E och hög avkastning på sysselsatt kapital samma åtta bolag med lika vikt? Båda får 80 000 fiktiva kronor. Bank och investmentbolag ligger utanför.</p>";
  if (!p)
    return (
      header +
      "<p>Hämta alla bolag i samma runda. Uppgifterna får vara högst två timmar gamla och från samma Stockholmsdag. Du granskar de åtta vikterna innan du låser dem.</p>" +
      action("draft", "Visa vikterna", "", "primary") +
      "</section>"
    );
  const settled = data.now && stockholm(data.now) > p.dates.at(-1);
  return (
    header +
    '<div class="stats dates">' +
    stat("Låst", when(p.locked)) +
    stat("Ingång", p.dates[0]) +
    stat("Slut efter 60 börsdagar", p.dates.at(-1)) +
    stat("Fullständiga serier", p.received.length + " av 8") +
    "</div>" +
    (p.outcome
      ? '<h3 class="outcome">' +
        (p.outcome.every((r) => r.passed)
          ? "Pröva på nytt under en annan period"
          : "Regeln går inte vidare") +
        "</h3>" +
        tabulate(
          [
            "Per sida",
            "Viktat netto",
            "Likavikt",
            "Skillnad",
            "Fall viktat",
            "Fall likavikt",
            "Utan bästa bidrag",
          ],
          p.outcome.map((r) => [
            kr(r.fee) + " + " + r.bps + " bp",
            kr(r.weighted.net),
            kr(r.base.net),
            tone(r.gap, kr(r.gap)),
            pct(-r.weighted.drawdown),
            pct(-r.base.drawdown),
            kr(r.without),
          ]),
        )
      : '<div class="strip"><b>' +
        (settled ? "Hämta bolagen igen" : "Inväntar slutkurser") +
        "</b><span>Efter " +
        p.dates.at(-1) +
        " behöver en ny runda köras via Bevaka bolag. Inga uppslag är schemalagda för provet.</span></div>") +
    weights(p) +
    "<p>De två placeringarna summeras. Lägst summa ger högst vikt. Vid lika summa avgör lägre P/E, sedan högre ROCE och sist lägre orderboks-id. ROCE visar avkastning på sysselsatt kapital. Kontrollera period och engångsposter mot bolagsrapporten.</p>" +
    "<details><summary>Hur avgörs provet?</summary><p>Enbart hela aktier från första till sista stängning, utan omplacering. Varje order kostar 1 kr och 5 bp per sida. Även dubbla kostnader prövas. Båda måste ge vinst, slå likavikt, ha högst lika stor nedgång och behålla sitt försprång utan bästa bidraget. Ingen separat ränta, skatt eller utdelning. Ingen delpoäng vid saknad kurs. Ett godkänt resultat motiverar ytterligare mätning.</p></details>" +
    "<small>Regel " +
    p.protocol.slice(0, 7) +
    " · Underlag " +
    p.digest.slice(0, 16) +
    "</small></section>"
  );
}
function trial() {
  const test = data.test,
    complete = test?.complete,
    missing = stocks.filter((s) => !data.ready.includes(s.book));
  const head =
    '<section class="pane"><div class="between"><div><div class="eyebrow">PROV 01  /  LÅST 28 DEC 2026</div><h2>Tolv månaders trend</h2></div>' +
    badge(10 - missing.length + " av 10 serier") +
    "</div>" +
    "<p>Köp vid månadens första öppning om förra månadens slutkurs var högre än ett år tidigare. Gå annars till kassa. Tio separata delar med 10 000 kr vardera. Jämför med att äga samma aktier hela tiden.</p>" +
    (missing.length
      ? "<p>Historik saknas för " +
        missing.map((s) => s.id).join(", ") +
        ". Hämta ett bolag i Rapporter eller kör en runda med Bevaka bolag.</p>"
      : !test
        ? action("development", "Pröva 2023–2024", "", "primary")
        : !complete
          ? action("check", "Öppna kontrollperioden 2025–2026", "", "primary")
          : "") +
    "<details><summary>Krav för att gå vidare</summary><p>Positivt netto, bättre än köp och behåll, högst lika stor nedgång och positivt försprång även om vilket enskilt bolag som helst tas bort. Alla krav gäller i båda perioderna med både normala och dubbla kostnader. En enda miss räcker för underkänt.</p><p>Dagens bolag har valts i efterhand. Öppning och stängning är modellpriser. Inga separata utdelningar, räntor eller skatter. Historiska justeringar är inte oberoende granskade. Ingen nyhet eller rapport används för att förutsäga äldre kurser.</p></details></section>";
  if (!test) return head;
  const chosen = complete && period !== "development" ? "check" : "development";
  const r = test.runs.find((r) => r.period.id === chosen && r.c.fee === (fees ? 200 : 100));
  const b = breakdown(r);
  const values = (title, v) => [
    title,
    tone(v.net, kr(v.net)),
    fmt(v.pct, 2) + " %",
    fmt(-v.drawdown, 2) + " %",
    kr(v.cost),
    v.orders,
    pct(v.exposure),
  ];
  const gates = [
    ["Positivt netto", r.gates.positive],
    ["Slår jämförelsen", r.gates.beats],
    ["Nedgång", r.gates.drawdown],
    ["Utan bästa bidrag", r.gates.robust],
  ];
  return (
    head +
    '<section class="pane"><div class="between"><div><div class="eyebrow">' +
    (complete ? "HELA PROVET" : "DELPREVY") +
    "</div><h2>" +
    (complete
      ? test.passed
        ? "Pröva på nya data"
        : "Regeln går inte vidare"
      : "Utvecklingsperiod") +
    '</h2></div><div class="group">' +
    (complete
      ? '<div class="switch">' +
        action("period", "2023–24", "development", chosen === "development" ? "on" : "") +
        action("period", "2025–26", "check", chosen === "check" ? "on" : "") +
        "</div>"
      : "") +
    '<div class="switch">' +
    action("fee", "Normal", "0", fees ? "" : "on") +
    action("fee", "Dubbel", "1", fees ? "on" : "") +
    "</div></div></div>" +
    "<p>" +
    r.n +
    " handelsdagar · " +
    kr(r.c.fee) +
    " och " +
    r.c.bps +
    " baspunkter per sida · Skillnad " +
    tone(r.gap, kr(r.gap)) +
    " · Minsta skillnad utan ett bolag " +
    tone(r.worst, kr(r.worst)) +
    "</p>" +
    '<div class="group">' +
    gates
      .map(
        ([label, pass]) =>
          '<b class="' +
          (pass ? "gain" : "drop") +
          '">' +
          label +
          " · " +
          (pass ? "Ja" : "Nej") +
          "</b>",
      )
      .join("") +
    "</div>" +
    chart(r) +
    tabulate(
      ["Strategi", "Netto", "Förändring", "Största fall", "Kostnad", "Avslut", "Investerade dagar"],
      [values("Trend", r.result), values("Köp och behåll", r.benchmark)],
    ) +
    '<section class="block"><h3>Var uppstod skillnaden?</h3>' +
    '<div class="stats attribution">' +
    stat("Före kostnader", kr(b.before)) +
    stat("Effekt av kostnader", kr(b.costEffect)) +
    stat("Efter kostnader", kr(r.gap)) +
    "</div><p>Trendregeln jämfört med köp och behåll i " +
    r.components.length +
    " bolag · " +
    b.better +
    " bättre · " +
    b.even +
    " lika · " +
    b.worse +
    " sämre.</p><small>Här behåller vi samma antal aktier och samma affärsdagar när vi räknar bort kostnaderna. Investerade dagar är andelen dagar med innehav i snitt per bolag.</small></section>" +
    '<details class="block"><summary>Resultat per bolag</summary>' +
    tabulate(
      ["Bolag", "Netto", "Köp och behåll", "Bidrag till skillnad", "Skillnad utan bolag"],
      r.components.map((v) => [
        v.id,
        kr(v.net),
        kr(v.hold),
        tone(v.edge, kr(v.edge)),
        kr(v.without),
      ]),
    ) +
    "</details>" +
    '<details class="block"><summary>Portföljvärden</summary>' +
    tabulate(
      ["Datum", "Trend", "Köp och behåll"],
      r.curve.map((v) => [v.date, kr(v.trend), kr(v.hold)]),
    ) +
    "</details>" +
    '<details class="block"><summary>Månadsbeslut per aktie</summary>' +
    pick("trace", book) +
    tabulate(
      ["Öppning", "Från", "Till", "Beslut", "Förändring", "Öppningskurs"],
      r.signals
        .find((log) => log[0].id === stock(book).id)
        .map((v) => [v.date, v.from, v.through, v.own ? "Äg" : "Kassa", v.delta, kr(v.price)]),
    ) +
    "<p>Eventuella kvarvarande innehav avvecklas vid sista stängningen.</p></details>" +
    "<p>Regel " +
    test.rule.slice(0, 7) +
    " · Data " +
    test.digest.slice(0, 16) +
    " · " +
    test.dates +
    " datum per bolag inklusive jämförelsemånader.</p></section>"
  );
}
function live() {
  const t = data.job?.test;
  return (
    '<section class="pane"><div class="eyebrow">INTRADAG  /  ENBART SIMULERING</div><h2>Fungerar prisbilden för ett kort prov?</h2>' +
    "<p>Prova orderdjup och fördröjning med högst 10 000 fiktiva kronor under 12 minuter. Vid två stigande avslutspriser med ökad omsatt volym prövas ett köp på nästa giltiga prisbild. Därefter prövas en försäljning, tidigast vid nästa kontroll.</p>" +
    '<div class="group">' +
    pick("firm", book) +
    (data.linked && data.canTry && !active()
      ? action("prepareLive", "Granska prov", "", "primary")
      : badge(
          !data.linked
            ? "Marknadsserver saknas"
            : active()
              ? "Annat pass pågår"
              : "Utanför provtiden",
        )) +
    "</div>" +
    "<p>Kontroller tidigast 09.05. Hela passet ska rymmas före 17.20, på halvdagar före 12.50. Öppen marknad, bekräftad realtid och synkroniserad orderbok krävs. En lyckad kontroll visar att tekniken fungerade vid just den tidpunkten.</p></section>" +
    (t
      ? '<section class="pane"><h2>' +
        stock(t.book).name +
        "</h2><p>" +
        esc(t.reason ?? "Pågår") +
        '</p><div class="stats">' +
        stat("Kassa", kr(t.cash)) +
        stat("Antal", t.qty) +
        stat("Kostnad", kr(t.cost)) +
        stat("Netto", kr(t.net)) +
        "</div>" +
        tabulate(
          ["Tid", "Avslut", "Köp", "Sälj", "Händelse", "Antal"],
          t.log.map((v) => [when(v.at), kr(v.price), kr(v.bid), kr(v.ask), esc(v.event), v.qty]),
        ) +
        "</section>"
      : "") +
    '<div class="below"><section><h3>Fylls hela ordern?</h3><p>Högst 1 % av synlig volym på varje nivå, avrundat nedåt. Courtage 1 kr och 5 bp utöver spread och nivåskillnader per sida. Ingen faktisk köplats är känd.</p></section><section><h3>När stoppas provet?</h3><p>Bland annat vid upprepad eller för gammal observation, felaktig volym, stängning eller avbrott. Öppen position får inget slutresultat. Servern behöver vara igång.</p></section></div>'
  );
}
function modal(title, html) {
  $("#modalName").textContent = title;
  $("#setup").innerHTML = html;
  if (!dialog.open) dialog.showModal();
}
async function plan(args) {
  preview = await api("plan", args);
  modal(
    "Granska innan start",
    "<p>" +
      (preview.kind === "live"
        ? "Ett realtidsprov för " +
          stock(preview.book).name +
          " under högst tolv minuter med 10 000 fiktiva kronor. Upprepad observation avbryter provet."
        : "Kontrollera " +
          preview.books.map((b) => stock(b).id).join(", ") +
          " i " +
          (preview.rounds === 1
            ? "en runda på cirka tio minuter."
            : "tre rundor med en timme mellan starterna.")) +
      " Högst " +
      preview.maximum +
      " publika uppslag via Avanza MCP. Minst en minut mellan anropen. Andra marknadsuppslag kan få vänta.</p>" +
      "<p>Senaste loggen ersätts. Uppgifter sparas lokalt. " +
      (window.seeberg
        ? "Körningen fortsätter när du byter vy och stannar när du stänger appen."
        : "Servern fortsätter när du stänger fliken och stannar vid omstart.") +
      " Inga bankorder, AI-anrop eller aviseringar. Startvalet gäller i två minuter.</p>" +
      action("start", "Starta lokalt", "", "primary full"),
  );
}
document.onclick = (e) => {
  const b = e.target.closest("[data-go]");
  if (!b) return;
  const { go, value } = b.dataset;
  run(async () => {
    if (pages.includes(go)) {
      page = go;
      if (go === "reports") window.seeberg?.go("focus", book);
      history.replaceState(null, "", "#" + page);
      render();
      return;
    }
    switch (go) {
      case "transfer": {
        if (window.seeberg)
          return window.seeberg.go("analyse", book, excerpt(selected()), "earnings");
        const from = selected(),
          key = crypto.randomUUID();
        const channel = new BroadcastChannel(key);
        channel.onmessage = ({ data }) => {
          if (data === "ready") {
            channel.postMessage({ id: from.id, source: excerpt(from) });
            channel.close();
          }
        };
        setTimeout(() => channel.close(), 30000);
        window.open("/#utdrag." + book + "." + key, "_blank", "noopener");
        return;
      }
      case "compare":
        return window.seeberg?.go("study", value);
      case "detail":
        book = value;
        window.seeberg?.go("focus", book);
        page = "reports";
        break;
      case "stories":
        filter = value;
        category = "";
        unread = false;
        page = "news";
        break;
      case "reload":
        data = await api("view");
        break;
      case "day":
        unread = !unread;
        break;
      case "fee":
        fees = Number(value);
        break;
      case "period":
        period = value;
        break;
      case "lookup":
        say("Hämtar " + stock(value).name + " via Avanza MCP …");
        data = await api("lookup", { book: value });
        say(data.warning || "Bolaget är uppdaterat.");
        break;
      case "setup":
        return modal(
          "Bevaka tio bolag",
          '<p>Välj hur ofta terminalen ska läsa rapportutdrag, rubriker och kurser. Du får granska omfattningen före start.</p><div class="group">' +
            action("rounds", "En runda", "1") +
            action("rounds", "Tre rundor", "3") +
            "</div>",
        );
      case "rounds":
        return plan({ kind: "news", rounds: Number(value) });
      case "prepareLive":
        return plan({ kind: "live", book });
      case "start":
        data = await api("start", { ticket: preview.ticket });
        dialog.close();
        break;
      case "stop":
        data = await api("stop", { ticket: value });
        break;
      case "log":
        return modal(
          "Senaste kontroller",
          tabulate(
            ["Tid", "Aktie", "Utfall"],
            data.job.log.map((t) => [when(t.at), stock(t.book).id, esc(t.status)]),
          ) + "<p>En påbörjad hämtning kan slutföras efter stopp. Svaret kasseras.</p>",
        );
      case "close":
        return dialog.close();
      case "draft":
        draft = await api("forward");
        return modal(
          "Lås prov 02 lokalt",
          "<p>En enda simulering från " +
            draft.dates[0] +
            " till " +
            draft.dates.at(-1) +
            ". Den går inte att ändra via appen. Inga bankorder eller nya uppslag.</p>" +
            weights(draft) +
            action("lock", "Lås simuleringen", "", "primary full"),
        );
      case "lock":
        data = await api("lock", { digest: draft.digest });
        dialog.close();
        break;
      case "development":
      case "check":
        data = await api("trial", { complete: go === "check" });
        period = go === "development" ? "development" : "check";
        fees = 0;
        break;
      default:
        return;
    }
    render();
  });
};
document.oninput = (e) => {
  const el = e.target;
  if (!el.closest(".assume")) return;
  if (el.validity.valid && Number.isFinite(el.valueAsNumber)) settings[el.id] = el.valueAsNumber;
  showRows();
};
document.onchange = (e) => {
  const { id, value } = e.target;
  if (id === "firm" || id === "trace") {
    book = value;
    window.seeberg?.go("focus", book);
  } else if (id === "filter") filter = value;
  else if (id === "category") category = value;
  else return;
  render();
  const el = $("#" + id);
  if (id === "trace") el.closest("details").open = true;
  el.focus({ preventScroll: true });
};
await run(async () => {
  data = await api("view");
  render();
});
setInterval(async () => {
  if (
    !data ||
    busy ||
    dialog.open ||
    !active() ||
    document.hidden ||
    window.seeberg?.hidden() ||
    $("input:focus,select:focus,details[open]")
  )
    return;
  const prev = data.job.log.length;
  try {
    const fresh = await api("view");
    if (busy || dialog.open || $("input:focus,select:focus,details[open]")) return;
    data = fresh;
    if (!active() || data.job.log.length !== prev) render();
    else running();
  } catch {
    say("Ingen kontakt. Uppdatera för att se senaste kontrollen.");
  }
}, 6000);
window.seeberg?.ready(({ tool, book: requested }) => {
  if (!data || busy || dialog.open) {
    window.seeberg.section?.(page, book);
    window.seeberg.notify(
      dialog.open
        ? "Stäng dialogen i Bevakning innan du går vidare."
        : busy
          ? "Vänta tills uppslaget är klart."
          : "Kunde inte läsa Bevakning.",
    );
    return;
  }
  if (
    ["reports", "live", "watch", "stocks"].includes(tool) &&
    stocks.some((s) => s.book === requested) &&
    book !== requested
  ) {
    book = requested;
    if (!pages.includes(tool) && (page === "reports" || page === "live")) render();
  }
  if (pages.includes(tool)) {
    page = tool;
    render();
    window.scrollTo(0, 0);
  } else if (active())
    run(async () => {
      data = await api("view");
      render();
    });
});
