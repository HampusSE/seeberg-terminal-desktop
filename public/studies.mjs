import { insider, difference } from "./events.mjs";
import { stocks } from "./market.mjs";
import { stockholm } from "./decision.mjs";
const $ = (q) => document.querySelector(q);
try {
  document.documentElement.dataset.mode =
    localStorage.getItem("seeberg.mode") === "dark" ? "dark" : "light";
} catch {}
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const n = (x, d = 0) =>
  Number.isFinite(x)
    ? x.toLocaleString("sv-SE", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "–";
const pct = (x) => (x == null ? "–" : n(x, 2) + " %");
const kr = (x) => (x == null ? "–" : n(x / 100, 2) + " kr");
const stamp = (x) =>
  new Date(x).toLocaleString("sv-SE", {
    timeZone: "Europe/Stockholm",
    dateStyle: "short",
    timeStyle: "short",
  });
const link = (url, t) =>
  `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(t)} ↗</a>`;
const table = (head, rows) =>
  `<div class="scroll"><table><thead><tr>${head.map((k) => "<th>" + k + "</th>").join("")}</tr></thead><tbody>${rows.map((r) => "<tr>" + r.map((x) => "<td>" + x + "</td>").join("") + "</tr>").join("")}</tbody></table></div>`;
const labels = (rows) =>
  `<div class="labels">${rows.map(([t, v]) => `<div><small>${t}</small><b>${v}</b></div>`).join("")}</div>`;
const panel = (title, body, kicker = "") =>
  `<section class="pane">${kicker ? '<div class="eyebrow">' + kicker + "</div>" : ""}<h2>${title}</h2>${body}</section>`;
let review,
  stopFiles = false;
function fileControls() {
  if (!review) return '<button data-act="files">Granska månadsfiler</button>';
  const list = review.missing;
  return (
    '<div class="month-plan"><p>' +
    (list.length
      ? list.length +
        " av " +
        review.total +
        " månadsfiler saknas. Terminalen hämtar en Excel-fil per månad från Nasdaq och sparar kontrollerade kursuppgifter på datorn. Redan inlästa filer behålls."
      : "Alla " + review.total + " månadsfiler finns på datorn.") +
    "</p>" +
    (list.length
      ? "<details><summary>Visa månader</summary><p>" + list.map(esc).join(" · ") + "</p></details>"
      : "") +
    '<div class="group">' +
    (list.length
      ? '<button class="primary" data-act="fetch-months">Hämta ' +
        list.length +
        (list.length === 1 ? " fil" : " filer") +
        "</button>"
      : "") +
    '<button data-act="dismiss">Stäng</button></div></div>'
  );
}
let data,
  month,
  query = "",
  only = "all",
  draft,
  example = 0,
  fiBook = "VOLV B",
  fiPage;
const choices = {
  bredd: breadth,
  historik: historyTable,
  rapporter: reports,
  agare: owners,
  modell: model,
  avslut: tape,
};
let page = Object.hasOwn(choices, location.hash.slice(1)) ? location.hash.slice(1) : "bredd";
const say = (t) => ($("#status").textContent = t);
async function api(path, body = {}) {
  if (window.seeberg) return window.seeberg.call(path, body);
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Terminal": "local" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const v = await r.json();
  if (!r.ok) throw Error(v.error || "Uppslaget misslyckades.");
  return v;
}
async function load(m) {
  const next = await api("studies/view", m ? { month: m } : {});
  data = next;
  month = data.history.selected?.month;
  render();
}
function render() {
  window.seeberg?.section?.(page);
  for (const b of document.querySelectorAll("nav button"))
    b.setAttribute("aria-current", String(page === b.dataset.tab));
  $("#content").innerHTML = choices[page]();
  if (window.seeberg && month && ["bredd", "historik"].includes(page)) {
    const controls = document.createElement("div");
    controls.className = "history-files";
    controls.innerHTML = fileControls();
    $("#content").prepend(controls);
  }
  if (page === "historik" && month) rows();
  if (page === "bredd" && month) {
    const chart = $(".chart"),
      bar = $('.bar[aria-pressed="true"]');
    if (bar) chart.scrollLeft = bar.offsetLeft - chart.offsetLeft - chart.clientWidth / 2;
  }
}
const missing = () =>
  window.seeberg
    ? panel(
        "Månadsarkivet är tomt",
        "<p>Se hur många aktier som steg eller föll från månad till månad på Stockholmsbörsen. Granska urvalet av månadsfiler från Nasdaq innan du hämtar dem.</p>" +
          fileControls() +
          '<p>Vill du prova utan arkiv?</p><button data-tab="rapporter">Utforska rapportutfall</button>',
      )
    : panel(
        "Hämta månadsarkivet",
        "<p>Kör <code>npm run historik</code> i projektmappen för att förhandsgranska källorna. Kör sedan <code>npm run historik -- --hamta</code> och ladda om sidan.</p>",
      );
function breadth() {
  const h = data.history,
    t = h.selected;
  if (!t) return missing();
  const good = t.up + t.down + t.flat;
  return (
    panel(
      t.regime,
      `<div class="between"><p>Andelen jämförbara aktieslag som steg från föregående månad. Strecket visar 50 %. Välj en stapel för att granska en annan månad.</p>${link(t.url, "Nasdaq")}</div>
 ${labels([
   ["Andel upp", pct(t.pct)],
   ["Upp / lika / ned", t.up + " / " + t.flat + " / " + t.down],
   ["Jämförbara", good + " av " + t.base],
   ["Publicerad", t.release.slice(0, 10)],
 ])}
 <div class="chart">${h.timeline.map((v) => `<button class="bar" data-month="${v.month}" aria-pressed="${t.month === v.month}" aria-label="${v.month} · ${v.regime}"><b>${v.pct == null ? "–" : n(v.pct) + "%"}</b><i><em class="${v.pct >= 60 ? "strong" : v.pct <= 40 ? "weak" : ""}" style="height:${v.pct ?? 0}%"></em></i><span>${v.month.slice(2)}</span></button>`).join("")}</div>
 <div class="between"><small>Historisk bild · Stockholm · SEK · Senast betalt</small><button data-tab="historik">Visa aktieslagen</button></div>
 <details class="block"><summary>Hur läser jag marknadsläget?</summary><p>Minst 60 % upp ger bred uppgång. Högst 40 % ger svag bredd. Däremellan kallar vi läget blandat. Trösklarna är beskrivande och styr ingen handel. Varje aktieslag väger lika.</p><p>Vi kräver två intilliggande månader med minst 80 % täckning av tidigare aktiva ISIN. Avnoteringar, saknade priser och kurssteg på minst 35 % lämnas utanför. En saknad punkt visar en lucka i underlaget. Små rörelser avrundas till närmaste baspunkt. Ingen separat utdelning eller splitjustering.</p></details>`,
      t.month + "  /  MARKNADSBREDD",
    ) +
    panel(
      "Vad ingår?",
      `${labels([
        ["Månadsfiler", h.timeline.length],
        ["Jämförbara månader", h.timeline.filter((v) => v.coverage >= 0.8).length],
        ["Rader", n(h.total)],
        ["Unika ISIN", h.instruments],
        ["Avnoteringsrader", h.exits.length],
      ])}<p>Urvalet varierar varje månad. Samma bolag kan ha flera aktieslag. En avnotering kan bero på uppköp, byte av lista eller andra händelser. Vi räknar aldrig ett saknat slutpris som noll.</p>`,
    )
  );
}
function historyTable() {
  const h = data.history,
    m = h.selected;
  return (
    (m
      ? panel(
          "Aktieslag i Stockholm",
          `<div class="group"><select id="month" aria-label="Månad">${h.timeline.map((x) => `<option ${x.month === month ? "selected" : ""}>${x.month}</option>`).join("")}</select><input id="query" type="search" placeholder="Namn, symbol eller ISIN" aria-label="Sök aktie" value="${esc(query)}"><select id="filter" aria-label="Urval">${[
            ["all", "Alla"],
            ["valid", "Jämförbara"],
            ["other", "Utan jämförelse"],
          ]
            .map(([k, t]) => `<option value="${k}" ${only === k ? "selected" : ""}>${t}</option>`)
            .join(
              "",
            )}</select>${link(m.url, "Månadsfil")}</div><p id="count"></p><div id="rows"></div><small>Pris i kronor · genomsnittlig stängningsspread i baspunkter · sorterat efter symbol och ISIN.</small>
 ${m.missing.length ? `<details><summary>${m.missing.length} tidigare ISIN saknas i den här filen</summary><p>${m.missing.map(esc).join(", ")}. Ett bortfall räcker inte för att fastställa avnotering.</p></details>` : ""}`,
        )
      : missing()) +
    panel(
      "Avnoteringar",
      `<p>${h.exits.length} rader i de hämtade månadsfilerna. Här krävs ett separat besked om ersättningen innan en placering kan följas till slutet.</p>${table(
        ["Datum", "Symbol", "ISIN", "Namn", "Källa"],
        h.exits.map((v) => [v.delisted, esc(v.id), v.isin, esc(v.name), link(v.url, "Nasdaq")]),
      )}`,
    )
  );
}
function rows() {
  const items = data.history.selected.rows;
  const list = items
    .filter(
      (v) =>
        (only === "all" || (only === "valid") === (v.change !== null)) &&
        [v.id, v.isin, v.name].join(" ").toLowerCase().includes(query.toLowerCase().trim()),
    )
    .sort((a, b) => a.id.localeCompare(b.id, "sv") || a.isin.localeCompare(b.isin));
  $("#count").textContent = list.length + " av " + items.length + " rader";
  $("#rows").innerHTML = table(
    ["Symbol", "ISIN", "Kurs", "Förändring", "Spread, bp", "Status", "Namn"],
    list.map((v) => [
      esc(v.id),
      v.isin,
      n(v.price, 3),
      v.change == null ? "–" : pct(v.change / 100),
      n(v.spread, 2),
      v.note ?? "Jämförbar",
      esc(v.name),
    ]),
  );
}
function reports() {
  return (
    `<section class="compare">${data.events
      .map((x) =>
        panel(
          x.id + " · " + x.period,
          `<p>${x.metric} i miljoner kronor</p>${labels([
            ["Avvikelse", pct(x.pct)],
            ["Utfall − prognos", n(x.gap) + " Mkr"],
            [x.provider + " · 14 analytiker", n(x.forecast)],
            ["Utfall", n(x.result)],
            ["Rapportdagens kurs", pct(x.reaction)],
          ])}<div class="group">${link(x.estimateUrl, x.before + " · Estimat")}${link(x.reportUrl, x.day + " · Rapport")}</div>`,
          "RAPPORTUTFALL",
        ),
      )
      .join("")}</section>` +
    panel(
      "Hur mycket var redan väntat?",
      `<p>En rapport kan överträffa fjolåret och ändå missa marknadens förväntningar. Volvo redovisade 14 354 Mkr i rörelseresultat. Jämförelsen gäller det justerade resultatet på 14 693 Mkr. Båda estimaten återges av Finwire via Placera.</p><p>Två manuellt granskade fall. Båda rapporterna kom före öppning. Kursrörelsen avser Avanzas stängningskurser från dagen före till rapportdagen när historik finns. Nyheter och marknadsläge kan också ha påverkat kursen.</p>
 <h3>Räkna på egna siffror</h3><div class="group"><label>Estimat, Mkr<input type="number" step="any" id="forecast" value="100"></label><label>Utfall, Mkr<input type="number" step="any" id="actual" value="105"></label><button data-act="calc">Beräkna</button></div><p id="result">Använd samma mått, period och valuta. Räkneexemplet sparas inte.</p>`,
    )
  );
}
function insiderView(v) {
  return `<p>${v.rows} rader · ${v.used} med i summeringen · ${v.ignored} utanför urvalet · ${v.uncertain} med oklar status eller möjlig dubblett · ${v.later} senare publicerade.</p>${
    v.groups.length
      ? table(
          ["ISIN", "Från", "Till", "Antal förvärvade", "Antal avyttrade", "Rader"],
          v.groups.map((g) => [g.isin, g.first, g.last, n(g.buy), n(g.sell), g.n]),
        )
      : "<p>Ingen säker summering för urvalet.</p>"
  }`;
}
function owners() {
  const a = data.shorts;
  return (
    panel(
      "Blankning per emittent",
      `<div class="between"><p>${a ? "FI uppdaterade " + a.stamp + " · hämtat " + stamp(a.at) + (a.prior ? " · jämfört med " + a.prior : " · en mätning") : "Hämta en första mätning från FI."}</p><button data-act="shorts">Hämta från FI</button></div>
 ${
   a
     ? table(
         ["Emittent", "Summa", "Förändring, procentenheter", "Senaste position", "LEI"],
         a.rows.map((r) => [r.id, pct(r.pct), n(r.change, 2), r.date ?? "–", r.lei]),
       )
     : ""
 }
 <p>${link(a?.source ?? "https://www.fi.se/sv/vara-register/fis-marknadsregister/blankning/register/", "FI:s register")} avser rapporterade korta nettopositioner i bolaget. Positioner under 0,1 % ingår inte. Tomt fält innebär att underlag saknas. Varje hämtning sparar en daterad mätning lokalt.</p>`,
      "FINANSINSPEKTIONEN",
    ) +
    panel(
      "Insynshandel",
      `<p>Hämta första söksidan hos FI för ett bolag eller läs en svensk export i fliken. Urvalet avser förvärv och avyttringar av hela aktier till positivt pris i SEK. Vid en möjlig dubblett eller statusmarkering utelämnas hela berört ISIN.</p>
 <div class="group"><select aria-label="Aktieslag" id="fiBook">${stocks.map((v) => `<option ${fiBook === v.id ? "selected" : ""}>${esc(v.id)}</option>`).join("")}</select><button data-act="inside">Hämta insynshandel</button></div>
 <div id="evidence">${
   fiPage
     ? `<b>${esc(fiPage.id)} · ${fiPage.isin} · ${stamp(fiPage.at)}</b>${insiderView(fiPage)}
 <p>${link(fiPage.url, "Se sökningen hos FI")} · Första sidan kan bryta mitt i en anmälan. Summorna gäller enbart visade rader. Publiceringsdatum avgör vilka rader som ingår.</p><div class="group">${fiPage.ids.map((id) => link("https://marknadssok.fi.se/Publiceringsklient/sv-SE/Rapportsammanst%C3%A4llning/Index/" + id + "?s%C3%B6kfunktion=Insyn", id)).join("")}</div>`
     : ""
 }</div>
 <details class="block"><summary>Läs fler rader från en CSV-fil</summary><p>Välj Exportera hos ${link("https://marknadssok.fi.se/publiceringsklient/sv-SE/Search/Search?SearchFunctionType=Insyn", "FI")}. Välj en svensk fil med kolumnrubriker. Alla aktieslag i filen behandlas lokalt. Datumgränsen avser publiceringsdag. En senare rättad export kan ha ersatt tidigare uppgifter.</p>
 <div class="group"><input id="fiFile" type="file" accept=".csv,.tsv" aria-label="FI-export"/><input type="date" id="cut" value="${stockholm(Date.now())}" aria-label="Sista publiceringsdag"/><button data-act="import">Läs i fliken</button></div><div id="imported"></div></details>`,
    ) +
    panel(
      "Industrivärdens innehav",
      `<p>Antal aktier i två publicerade portföljrapporter. Ägarens samlade röstandel påverkas också av andra aktieslag och antalet utestående aktier.</p>
 ${table(
   ["Aktieslag", "2025-12-31", "2026-09-30", "Förändring"],
   [
     ["VOLV B", 29000000, 31200000],
     ["SAND", 187500000, 187500000],
     ["ERIC B", 1000000, 1000000],
   ].map(([id, a, b]) => [id, n(a), n(b), n(b - a)]),
 )}
 <div class="group">${link("https://www.industrivarden.se/globalassets/delarsrapporter/engelska/2025/2025-12m.pdf", "6 februari 2026")}${link("https://www.industrivarden.se/globalassets/delarsrapporter/engelska/2026/delarsrapport_9m-2026_eng.pdf", "7 oktober 2026")}</div>
 <p>${link("https://marknadssok.fi.se/Publiceringsklient/sv-SE/Rapportsammanst%C3%A4llning/Index/A004D893-1?s%C3%B6kfunktion=Insyn", "Anmälan A004D893-1")} visar ett senare förvärv av 1 000 000 Volvo B den 17 november, fördelat på åtta rader. Köpet rapporterades av en närstående juridisk person. Räkna varken varje rad som en ny ägare eller summan som ett uppdaterat innehav.</p>
 <p>För fler ägare, välj Sök flaggning hos ${link("https://finanscentralen.fi.se/search/SearchByPersonInfo.aspx", "FI")}. Tabellen täcker en ägare och tre aktieslag.</p>`,
      "ÄGARFÖRÄNDRINGAR",
    )
  );
}
function model() {
  const p = data.combined ?? draft;
  return (
    panel(
      "Vad tillför momentum?",
      `<p>Vi lägger till kursutvecklingen från 30 december 2025 till 30 november 2026 i rangordningen från prov 02. Lägre P/E, högre avkastning på sysselsatt kapital och större kursuppgång ger bättre placering. Lägst summa kommer först.</p>
 ${
   p
     ? `${labels([
         ["Fiktiv kassa", "80 000 kr"],
         ["Ändrad vikt", p.weights.filter((w) => w.budget !== w.previous).length + " av 8"],
         ["Låst", p.locked ? stamp(p.locked) : "Utkast"],
         ["Sista stängning", data.until],
       ])}
 ${table(
   ["Symbol", "P/E-plats", "ROCE-plats", "Kurs", "Kursplats", "Summa", "Prov 02", "Prov 03"],
   p.weights.map((w) => [
     w.id,
     n(w.priceRank, 1),
     n(w.qualityRank, 1),
     pct(w.change / 100),
     n(w.momentum, 1),
     n(w.total, 1),
     kr(w.previous),
     w.previous === w.budget ? kr(w.budget) : "<b>" + kr(w.budget) + "</b>",
   ]),
 )}
 <p>Vid delad placering används medelrang. Vid lika summa avgör först lägre poäng i prov 02 och därefter lägre orderboks-id. Kontrollvärde ${p.digest.slice(0, 16)}.</p>
 ${
   p.locked
     ? p.outcome
       ? table(
           ["Kostnad", "Netto", "Största fall", "Mot prov 02", "Mot likavikt", "Går vidare"],
           p.outcome.map((v) => [
             v.bps + " bp",
             kr(v.net),
             pct(v.drawdown),
             kr(v.previous.gap),
             kr(v.flat.gap),
             v.passed ? "Ja" : "Nej",
           ]),
         )
       : `<p>Resultat visas efter ${data.until} när du kör en ny runda i <a href="/bevakning#forward">Bevakning</a>. Inga uppslag behövs under tiden.</p>`
     : `<p>Frys lokalt före startdagen. Vikterna kan inte ändras via appen. Inga bankorder eller nya uppslag.</p><button data-act="freeze" class="primary">Lås prov 03</button>`
 }`
     : data.canLock
       ? '<button data-act="draft">Granska viktningen</button>'
       : "<p>Kräver originalunderlaget från de två tidigare proven och låsning innan första börsdagen. Det går inte att starta om det i efterhand.</p>"
 }`,
      "PROV 03  /  PRIS, LÖNSAMHET OCH MOMENTUM",
    ) +
    panel(
      "Vad skulle övertyga oss?",
      `<p>Högre netto än både likavikt och prov 02 vid normala och dubbla kostnader. Samtidigt krävs vinst, högst lika stor nedgång och ett positivt försprång även om det bästa bidraget i kronor tas bort.</p><p>Alla alternativen följer samma åtta bolag under samma 60 handelsdagar. Ett bra kvartal behöver upprepas på nya data. <a href="/bevakning#forward">Se prov 02</a></p>`,
    )
  );
}
function tape() {
  const r = data.recordings;
  const live = example >= data.examples.length;
  const test = live ? r[example - data.examples.length].test : data.examples[example];
  return (
    panel(
      "Från prisbild till avslut",
      `<div class="between"><select id="example" aria-label="Pass">${["Räkneexempel · Hela volymen", "Räkneexempel · Delavslut", "Räkneexempel · Tappad realtid", ...r.map((v) => stamp(v.test.started) + " · " + v.test.book)].map((t, i) => `<option value="${i}" ${i === example ? "selected" : ""}>${esc(t)}</option>`).join("")}</select><a href="/bevakning#live">Öppna realtidsprov →</a></div>
 <p>${live ? "Avslutat lokalt prov med fiktiva pengar." : "Påhittade prisbilder, 10 000 fiktiva kronor. Ingen marknadskontakt."} ${esc(test.reason ?? "")}</p>
 ${labels([
   ["Kvar i kassan", kr(test.cash)],
   ["Öppna aktier", n(test.qty)],
   ["Avgift och påslag", kr(test.cost)],
   ["Netto", kr(test.net)],
 ])}
 ${table(
   [
     "Klockslag",
     "Händelse",
     "Antal",
     "Snittkurs",
     "Spread, bp",
     "Kursålder, ms",
     "Bokålder, ms",
     "Courtage",
     "Prispåslag",
   ],
   test.log.map((v) => [
     new Date(v.at).toLocaleTimeString("sv-SE", { timeZone: "Europe/Stockholm" }),
     esc(v.event),
     v.qty,
     kr(v.average),
     n(v.spread, 2),
     n(v.quoteAge),
     n(v.depthAge),
     kr(v.fee),
     kr(v.slippage),
   ]),
 )}
 <p>Snittkursen avser de synliga nivåerna före courtage och påslag. Vi använder högst 1 % av visad volym per nivå. Ett avbrott med öppen position ger inget netto.</p>`,
      "INTRADAG  /  SIMULERING",
    ) +
    panel(
      "Sparade prov",
      `<p>${r.length} av högst 30 senaste lokala realtidsprov. Räkneexemplen ovan räknas aldrig in. Priser kan röra sig mellan avläsningar och vår plats i kön är okänd.</p>`,
    )
  );
}

let busy = false;
async function run(fn) {
  if (busy) return;
  busy = true;
  say("Hämtar …");
  try {
    await fn();
    say("");
  } catch (e) {
    say(e.message || "Kontrollera underlaget.");
  } finally {
    busy = false;
  }
}
document.addEventListener("input", (e) => {
  if (e.target.id === "query") {
    query = e.target.value;
    rows();
  }
});
document.addEventListener("change", (e) => {
  const v = e.target.value;
  if (e.target.id === "month") run(() => load(v));
  if (e.target.id === "filter") {
    only = v;
    rows();
  }
  if (e.target.id === "fiBook") {
    fiBook = v;
    fiPage = null;
    render();
  }
  if (e.target.id === "example") {
    example = Number(v);
    render();
  }
  if (e.target.id === "fiFile" || e.target.id === "cut") $("#imported").textContent = "";
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b?.dataset.act === "cancel-files") {
    stopFiles = true;
    b.disabled = true;
    b.textContent = "Avslutar efter aktuell fil…";
    return;
  }
  if (!b || busy || !data) return;
  const { tab, act, month: m } = b.dataset;
  if (tab) {
    review = undefined;
    page = tab;
    say("");
    window.history.replaceState(null, "", "#" + tab);
    render();
    return;
  }
  if (m) {
    run(() => load(m));
    return;
  }
  run(async () => {
    switch (act) {
      case "files":
        if (!window.seeberg) return;
        review = await api("studies/files");
        render();
        break;
      case "dismiss":
        review = undefined;
        render();
        break;
      case "fetch-months": {
        if (!window.seeberg || !review?.missing.length) return;
        const { uid, missing } = review;
        stopFiles = false;
        const box = b.closest(".month-plan");
        const progress = document.createElement("p");
        progress.setAttribute("role", "status");
        const cancel = document.createElement("button");
        cancel.dataset.act = "cancel-files";
        cancel.textContent = "Stoppa efter aktuell fil";
        box.replaceChildren(progress, cancel);
        let done = 0,
          failed = "";
        try {
          for (const month of missing) {
            if (stopFiles || window.seeberg.hidden()) break;
            progress.textContent =
              "Hämtar " + month + " · fil " + (done + 1) + " av " + missing.length;
            await api("studies/files", { uid, month });
            done++;
          }
        } catch (e) {
          failed = e.message || "Filen kunde inte hämtas.";
        }
        review = undefined;
        await load();
        if (failed)
          throw Error(
            failed +
              " " +
              done +
              " av " +
              missing.length +
              " nya filer sparades. Granska igen för att fortsätta.",
          );
        if (done < missing.length)
          throw Error(
            "Stoppad efter " +
              done +
              " av " +
              missing.length +
              " filer. Granska igen för att fortsätta.",
          );
        break;
      }
      case "shorts":
        data.shorts = await api("studies/shorts");
        render();
        break;
      case "inside": {
        const id = fiBook,
          v = await api("studies/insider", { id });
        if (id === fiBook) {
          fiPage = v;
          render();
        }
        break;
      }
      case "import": {
        const file = $("#fiFile").files[0],
          cut = $("#cut").value;
        if (!file || file.size > 3000000) throw Error("Välj en fil på högst 3 MB.");
        const input = await file.arrayBuffer();
        let raw;
        try {
          raw = new TextDecoder("utf-8", { fatal: true }).decode(input);
        } catch {
          raw = new TextDecoder("windows-1252").decode(input);
        }
        if ($("#fiFile")?.files[0] === file && $("#cut").value === cut)
          $("#imported").innerHTML = insiderView(insider(raw, cut));
        break;
      }
      case "draft":
        draft = await api("board/momentum");
        render();
        break;
      case "freeze":
        await api("board/freeze", { digest: draft.digest });
        draft = null;
        await load(month);
        break;
      case "calc": {
        const v = difference($("#forecast").valueAsNumber, $("#actual").valueAsNumber);
        $("#result").textContent = v
          ? "Skillnad " +
            n(v.gap, 2) +
            " Mkr · " +
            (v.pct == null ? "Procent utelämnas vid noll eller negativt estimat." : pct(v.pct))
          : "Ange båda värdena.";
        break;
      }
    }
  });
});
await run(() => load());
window.seeberg?.ready(({ tool, book }) => {
  if (busy) {
    window.seeberg.section?.(page);
    window.seeberg.notify("Vänta tills uppslaget är klart.");
    return;
  }
  if (tool === "agare") {
    const current = stocks.find((r) => r.book === book);
    if (current && current.id !== fiBook) {
      fiBook = current.id;
      fiPage = null;
    }
  }
  if (tool !== "resume") window.scrollTo(0, 0);
  if (Object.hasOwn(choices, tool)) document.querySelector('[data-tab="' + tool + '"]')?.click();
});
