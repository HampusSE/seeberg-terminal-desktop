import { stocks, getStock } from "./market.mjs";
import {
  scenarios,
  hurdle,
  rank,
  stockholm,
  windowFor,
  trade,
  score,
  cohort,
} from "./decision.mjs";
const $ = (s) => document.querySelector(s),
  form = $("#idea"),
  dialog = $("dialog"),
  out = $("#content");
try {
  document.documentElement.dataset.mode =
    localStorage.getItem("seeberg.mode") === "dark" ? "dark" : "light";
} catch {}
const fmt = (x, n = 2) =>
  x == null
    ? "–"
    : x.toLocaleString("sv-SE", { minimumFractionDigits: n, maximumFractionDigits: n });
const pct = (x, n) => (x == null ? "–" : fmt(x, n) + " %"),
  kr = (x) => fmt(x / 100) + " kr";
const safe = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const colored = (x, text) =>
  '<span class="' + (x > 0 ? "gain" : x < 0 ? "drop" : "") + '">' + text + "</span>";
const action = (go, title, cls = "", value = "") =>
  '<button data-go="' +
  go +
  '" class="' +
  cls +
  '" data-value="' +
  value +
  '">' +
  title +
  "</button>";
const stat = (key, value) => "<div><small>" + key + "</small><strong>" + value + "</strong></div>";
const link = (s) => '<a target="_blank" rel="noopener" href="/#kallor-' + s.book + '">Källor ↗</a>';
const avanza = (s) =>
  '<a target="_blank" rel="noopener noreferrer" href="https://www.avanza.se/aktier/om-aktien.html/' +
  s.book +
  '">Avanza ↗</a>';
const when = (t) =>
  new Date(t).toLocaleString("sv-SE", {
    timeZone: "Europe/Stockholm",
    dateStyle: "short",
    timeStyle: "short",
  });
const titles = { blind: "Blindtest", market: "Urval", journal: "Idéjournal", results: "Resultat" };
let model,
  page = "blind",
  example = null,
  answer = null,
  peers = null,
  sort = "change",
  asc = false,
  horizon = 5,
  busy = false,
  prob = 50,
  request;
const message = (t) => ($("#status").textContent = t);
async function api(name, values = {}) {
  if (window.seeberg) return window.seeberg.call("ideas/" + name, values);
  const res = await fetch("/api/ideas/" + name, {
    method: "POST",
    headers: { "X-Terminal": "local", "Content-Type": "application/json" },
    body: JSON.stringify(values),
    signal: AbortSignal.timeout(95000),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Uppdatera sidan och försök igen.");
  return data;
}
async function run(fn) {
  if (busy) return;
  busy = true;
  document.body.setAttribute("aria-busy", "true");
  message("");
  $("#problem").textContent = "";
  try {
    await fn();
  } catch (err) {
    const text =
      err.name === "TimeoutError"
        ? "Ingen kontakt. Kontrollera journalen innan du försöker igen."
        : err.message;
    if (dialog.open) $("#problem").textContent = text;
    else message(text);
  } finally {
    busy = false;
    document.body.removeAttribute("aria-busy");
  }
}
const observer = new ResizeObserver(() => plot());
function render() {
  observer.disconnect();
  $("#date").textContent = "STOCKHOLM   /   " + model.today;
  $("#linked").textContent = model.linked
    ? "Avanza MCP konfigurerad"
    : "Lokalt läge utan Avanza MCP";
  $('[data-go="new"]').disabled = false;
  for (const el of document.querySelectorAll("nav button"))
    el.setAttribute("aria-current", String(el.dataset.go === page));
  out.innerHTML = { blind, market, journal, results }[page]();
  if ($("#grid")) changeValue();
  if ($("#plot")) {
    plot();
    observer.observe($("#plot"));
  }
}
async function navigate(name) {
  if (name === "blind" && !example) return begin(false);
  if (name === "journal" || name === "results") model = await api("view");
  page = name;
  render();
}
async function begin(real) {
  if (real) message("Hämtar ett anonymt fall via Avanza MCP …");
  example = await api("begin", { real });
  prob = 50;
  answer = null;
  page = "blind";
  message("");
  render();
}
function plot() {
  const target = $("#plot");
  if (!target || !example) return;
  const w = Math.max(230, target.clientWidth),
    h = target.clientHeight;
  const line = answer?.result.line || example.line;
  const min = Math.min(...line),
    max = Math.max(...line),
    pad = Math.max(1, (max - min) * 0.12);
  const lo = min - pad,
    hi = max + pad,
    x = (i) => 5 + ((w - 55) * i) / 65,
    y = (v) => 10 + ((hi - v) * (h - 43)) / (hi - lo);
  const path = (a, b) =>
    "M" +
    line
      .slice(a, b)
      .map((v, j) => x(j + a) + "," + y(v))
      .join(" L");
  const tag = (i, j, s) => '<text x="' + i + '" y="' + j + '">' + s + "</text>";
  const grid = Array.from({ length: 5 }, (_, i) => {
    const v = hi - (i * (hi - lo)) / 4;
    return (
      '<path class="grid" d="M5 ' +
      y(v) +
      " H" +
      x(65) +
      '"/>' +
      tag(x(65) + 9, y(v) + 4, fmt(v, 1))
    );
  }).join("");
  const fill = path(0, 60) + " V" + (h - 32) + " H5Z";
  const dot = (i, cls) =>
    '<circle class="' + cls + '" cx="' + x(i) + '" cy="' + y(line[i]) + '" r="4"/>';
  target.innerHTML =
    '<svg width="100%" height="100%" role="img" aria-label="Index 100 till ' +
    fmt(line.at(-1)) +
    " över " +
    line.length +
    ' observationer."><defs><linearGradient id="tint" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--blue)" stop-opacity=".16"/><stop offset="1" stop-color="var(--blue)" stop-opacity="0"/></linearGradient></defs>' +
    '<rect x="' +
    x(59) +
    '" width="' +
    (x(65) - x(59)) +
    '" y="8" height="' +
    (h - 40) +
    '" fill="var(--soft)"/>' +
    grid +
    '<path fill="url(#tint)" d="' +
    fill +
    '"/><path class="base" d="M5 ' +
    y(100) +
    " H" +
    x(65) +
    '"/>' +
    '<path class="line" d="' +
    path(0, 60) +
    '"/>' +
    dot(59, "pt") +
    (answer
      ? '<path class="line future" d="' + path(59, 66) + '"/>' + dot(60, "tip") + dot(65, "tip")
      : tag(x(62) - 4, h / 2, "?")) +
    tag(5, h - 8, "1") +
    tag(x(19) - 5, h - 8, "20") +
    tag(x(39) - 5, h - 8, "40") +
    tag(x(59) - 5, h - 8, "60") +
    '<path id="cursor" class="base"/><circle id="point" r="0" class="pt"/></svg>';
  const inspect = (i) => {
    const j = Math.min(line.length - 1, Math.max(0, i));
    $("#cursor").setAttribute("d", "M" + x(j) + " 8 V" + (h - 32));
    $("#point").setAttribute("cx", x(j));
    $("#point").setAttribute("cy", y(line[j]));
    $("#point").setAttribute("r", 4);
    $("#read").textContent =
      "Steg " +
      (j + 1) +
      "  ·  " +
      fmt(line[j]) +
      (j === 60 ? "  ·  Ingång" : j === 65 ? "  ·  Utgång" : "");
  };
  target.onpointermove = (e) =>
    inspect(Math.round((65 * (e.clientX - target.getBoundingClientRect().left - 5)) / (w - 55)));
  target.onpointerleave = () => inspect(line.length - 1);
  inspect(line.length - 1);
}
function details(t, buy) {
  return (
    '<div class="stats">' +
    stat("Ingång", kr(t.entry)) +
    stat("Utgång", kr(t.exit)) +
    stat("Hela aktier", t.qty) +
    stat("Före kostnad", kr(t.gross)) +
    stat("Kostnader", kr(t.costs)) +
    stat("Nollresultat från", kr(t.target)) +
    "</div>" +
    '<div class="total between"><b>' +
    (buy ? "Ditt köp" : "Ett köp hade gett") +
    "</b><strong>" +
    colored(t.net, kr(t.net)) +
    "</strong></div>"
  );
}
const assumptions =
  "<p>Hela aktier vid stängning. Kontanter ger 0 %. Utdelningar, ränta och skatt räknas inte separat. Historiska kurser kan vara justerade.</p>";
function blind() {
  const r = answer?.result;
  const name = example.real ? (answer ? getStock(r.id).name : "Dolt bolag") : "Fiktiv kurs";
  const test =
    '<div class="between"><div class="eyebrow">' +
    (answer ? "FACIT" : "DITT BESLUT") +
    "</div><small>5 steg</small></div>";
  const t = r?.trade;
  return (
    '<div class="two"><section class="pane chart"><div class="between"><div><div class="eyebrow">' +
    (example.real ? "AVANZA  /  HISTORIK" : "ÖVNING  /  PÅHITTAD KURS") +
    "</div><h2>" +
    name +
    "</h2></div>" +
    '<div class="switch">' +
    action("demo", "Övning", !example.real ? "on" : "") +
    (model.linked ? action("real", "Avanza", example.real ? "on" : "") : "") +
    "</div></div>" +
    '<div class="between caption"><span>Index 100 · ' +
    (answer ? "66" : "60") +
    ' observationer</span><b id="read"></b></div><div id="plot"></div>' +
    '<div class="legend"><span>Före beslut</span><span>' +
    (answer ? "Efter beslut" : "Dolt utfall") +
    "</span></div>" +
    (answer && example.real
      ? "<p>" +
        r.first +
        " till " +
        r.through +
        " · Ingång " +
        r.start +
        " · Utgång " +
        r.end +
        " · " +
        avanza(r) +
        "</p>"
      : "") +
    '</section><section class="pane side">' +
    test +
    (answer
      ? !t
        ? "<h2>Kassan räckte inte</h2><p>En hel aktie rymdes inte i budgeten. Svaret får ingen poäng.</p>" +
          action("again", "Nytt fall →", "primary full")
        : "<h2>" +
          (t.net > 0 ? "Köp slog kassan" : t.net < 0 ? "Kassan slog köp" : "Oavgjort") +
          "</h2><p>Du valde " +
          (answer.buy ? "köp" : "kassan") +
          " och angav " +
          answer.prob +
          " % chans till vinst. Ditt resultat blev <b>" +
          kr(answer.buy ? t.net : 0) +
          ".</b></p>" +
          details(t, answer.buy) +
          (r.prior
            ? "<p>Före beslutet gick " +
              pct(r.prior.prob, 1) +
              " av " +
              r.prior.n +
              " tidigare femstegsperioder med vinst efter kostnader.</p>"
            : "") +
          action("again", "Nytt fall →", "primary full")
      : "<h2>Slår aktien kassan?</h2><p>Du har 10 000 kr. Köp vid nästa stängning eller behåll pengarna. Fem observationer senare räknar vi ut resultatet.</p>" +
        '<label for="prob" class="between">Chans att köp går med vinst <strong id="percent">' +
        prob +
        ' %</strong></label><input id="prob" type="range" min="0" max="100" step="1" value="' +
        prob +
        '"><div class="between scale"><small>0 %</small><small>50 %</small><small>100 %</small></div>' +
        '<div class="pair">' +
        action("answer", "Köp", "primary", "buy") +
        action("answer", "Behåll kassan", "", "cash") +
        "</div><p>Svaret låses direkt. Kostnad per sida är 1 kr i courtage och 0,05 % av kursen.</p>") +
    '</section></div><div class="below"><section><h3>' +
    (example.real ? "Historiska fall" : "Träna utan att spara") +
    "</h3><p>" +
    (example.real
      ? "Ett slumpat utsnitt från ett av sex bolag i Urval. Ditt svar sparas lokalt i Resultat. Överlappande perioder kan förekomma."
      : "Övningen använder en slumpad kurva. Svaret ingår aldrig i din statistik.") +
    " Ett fall är öppet i 20 minuter. Byter du läge lämnar du fallet.</p>" +
    (model.linked
      ? example.real
        ? answer
          ? action("real", "Nytt historiskt fall", "link")
          : ""
        : action("real", "Prova med Avanzas historik →", "link")
      : '<a href="/">Anslut Avanza MCP i terminalen →</a>') +
    "</section><section><h3>Vad mäter vi?</h3><p>Du får två separata besked. Hur träffsäkra är dina sannolikheter och hur mycket gav dina beslut jämfört med att alltid köpa?</p>" +
    action("results", "Se mina resultat →", "link") +
    "</section></div>"
  );
}
let valueBook = "",
  manual = 20,
  target = 8,
  years = 5,
  exit = 15;
function valuation() {
  const allowed = peers?.rows.filter((v) => v.pe > 0 && v.pe <= 1000) ?? [];
  const row = allowed.find((t) => t.book === valueBook);
  if (!row) valueBook = "";
  return (
    '<section class="pane" id="value"><div class="eyebrow">LÅNG SIKT  /  KURSMÅL</div><h2>Vilken vinsttillväxt kräver priset?</h2>' +
    "<p>Sätt ett årligt kursmål och ett framtida P/E-tal. Se hur snabbt vinsten per aktie behöver växa om marknaden blir mer försiktig.</p>" +
    '<div class="valuation"><label>Utgångspunkt<select id="pick"><option value="">Eget exempel</option>' +
    allowed
      .map(
        (t) =>
          '<option value="' +
          t.book +
          '" ' +
          (t.book === valueBook ? "selected" : "") +
          ">" +
          getStock(t.id).name +
          "</option>",
      )
      .join("") +
    "</select></label>" +
    '<label>P/E idag<input id="multiple" type="number" step="any" min="0.01" max="1000" ' +
    (row ? "readonly" : "") +
    ' value="' +
    (row?.pe ?? manual) +
    '"></label>' +
    '<label>P/E vid slutet<input id="exit" type="number" step="any" min="0.01" max="1000" value="' +
    exit +
    '"></label>' +
    '<label>Antal år<input id="years" type="number" min="1" max="20" value="' +
    years +
    '"></label>' +
    '<label>Kursmål per år, %<input id="target" type="number" step="any" min="-50" max="50" value="' +
    target +
    '"></label></div>' +
    '<div id="grid" aria-live="polite"></div><p>' +
    (row
      ? "P/E från " +
        avanza(row) +
        " · " +
        when(row.at) +
        ". Endast bolag med ett positivt P/E upp till 1 000 visas. Kontrollera vilken vinstperiod som används. "
      : "Exemplet använder egna antaganden. ") +
    "Kursen beräknas som vinst per aktie gånger P/E. Utdelning, skatt och avgifter ingår inte. Detta är ett räkneexempel.</p></section>"
  );
}
function changeValue() {
  const read = (id) => ($(id).validity.valid ? $(id).valueAsNumber : NaN);
  const start = read("#multiple");
  if (!valueBook && Number.isFinite(start)) manual = start;
  const v = read("#exit"),
    y = read("#years"),
    g = read("#target");
  const h = hurdle(start, v, y, g);
  if (!h) {
    $("#grid").textContent = "Ange positiva P/E-tal, 1–20 hela år och ett mål mellan −50 och 50 %.";
    return;
  }
  exit = v;
  years = y;
  target = g;
  const ends = [0.75 * exit, exit, 1.25 * exit],
    goals = [target - 3, target, target + 3];
  $("#grid").innerHTML =
    '<div class="facts"><div><p>Vinst per aktie måste förändras med</p><strong class="required">' +
    pct(h.growth) +
    "</strong> per år<p>Om dagens vinst är 100 kräver målet " +
    fmt(h.required, 1) +
    " år " +
    years +
    ". Med oförändrad vinst skulle kursen röra sig " +
    pct(h.flat) +
    " per år vid valt P/E.</p></div>" +
    '<div><h3>Årlig förändring i vinst per aktie</h3><div class="scroll"><table><thead><tr><th>Slut-P/E</th>' +
    goals.map((g) => "<th>" + pct(g, 1) + "</th>").join("") +
    "</tr></thead><tbody>" +
    ends
      .map(
        (end, j) =>
          "<tr><th>" +
          fmt(end, 2) +
          "</th>" +
          goals
            .map(
              (g, i) =>
                '<td class="' +
                (j === 1 && i === 1 ? "mark" : "") +
                '">' +
                pct(hurdle(start, end, years, g).growth, 1) +
                "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table></div><small>Kolumnerna visar olika årliga kursmål.</small></div></div>";
}

function market() {
  const columns = {
    change: "Kurs 1 år",
    pe: "P/E",
    yieldPct: "Direktavk.",
    debt: "Nettoskuld / EBITDA",
  };
  const head = Object.entries(columns)
    .map(
      ([k, label]) =>
        '<th scope="col" aria-sort="' +
        (sort === k ? (asc ? "ascending" : "descending") : "none") +
        '">' +
        (peers
          ? action("sort", label + (sort === k ? (asc ? " ↑" : " ↓") : ""), "plain", k)
          : label) +
        "</th>",
    )
    .join("");
  const names = cohort.map((book) => stocks.find((s) => s.book === book));
  const rows = peers ? rank(peers.rows, sort, asc) : names;
  const cells = rows
    .map((r) => {
      const s = getStock(r.id);
      return (
        '<tr><th scope="row">' +
        s.name +
        "<small>" +
        s.id +
        " · " +
        s.sector +
        '</small></th><td data-key="change">' +
        colored(r.change, pct(r.change)) +
        '</td><td data-key="pe">' +
        fmt(r.pe, 1) +
        '</td><td data-key="yieldPct">' +
        pct(r.yieldPct) +
        '</td><td data-key="debt">' +
        fmt(r.debt, 1) +
        '</td><td class="tasks">' +
        link(r) +
        " " +
        action("new", "Ny idé", "", r.book) +
        "</td></tr>"
      );
    })
    .join("");
  return (
    '<section class="pane"><div class="between"><div><div class="eyebrow">STOCKHOLM  /  SEK</div><h2>Sex bolag att granska</h2></div>' +
    (model.linked
      ? action("fetch", peers ? "Hämta igen" : "Hämta från Avanza", "primary")
      : '<a href="/">Anslut Avanza MCP →</a>') +
    "</div><p>" +
    (peers
      ? stockholm(peers.first) +
        " – " +
        stockholm(peers.last) +
        " · Hämtat " +
        when(Math.max(...rows.map((r) => r.at))) +
        " · " +
        (new Set(rows.map((r) => r.count)).size === 1
          ? rows[0].count
          : Math.min(...rows.map((r) => r.count)) + "–" + Math.max(...rows.map((r) => r.count))) +
        " observationer. Dagens kurs kan vara preliminär."
      : "Inga kurser har hämtats. Öppna bolagets källor direkt eller hämta ett års kursutveckling för hela urvalet.") +
    "</p>" +
    (peers
      ? '<div class="narrow"><select aria-label="Sortera efter" id="sort">' +
        Object.entries(columns)
          .map(
            ([k, label]) =>
              '<option value="' +
              k +
              '" ' +
              (k === sort ? "selected" : "") +
              ">" +
              label +
              "</option>",
          )
          .join("") +
        "</select>" +
        action("sort", asc ? "Stigande ↑" : "Fallande ↓", "", sort) +
        "</div>"
      : "") +
    '<div class="scroll"><table class="selection ' +
    sort +
    (peers ? "" : " empty") +
    '"><thead><tr><th scope="col">Bolag</th>' +
    head +
    '<th scope="col">Granska</th></tr></thead><tbody>' +
    cells +
    "</tbody></table></div>" +
    "<p>Förändring från första öppning till sista kurs. Ett streck betyder att värdet saknas. Siffrorna kommer från olika branscher där samma nyckeltal kan betyda olika saker. Uppslag mot Avanza har en minuts mellanrum.</p></section>" +
    valuation() +
    '<div class="below"><section><h3>Vad kräver priset?</h3><p>För Investor är substansvärdet en användbar jämförelse. För en bank behöver du förstå kreditrisk, eget kapital och avkastning. Börja med bolagets senaste rapport i Källor.</p></section>' +
    "<section><h3>Var kan du ha fel?</h3><p>Kontrollera nyheten mot originalet och jämför tidpunkten med kursrörelsen. Skriv vilken siffra i nästa rapport som skulle få dig att tänka om.</p></section></div>"
  );
}
function journal() {
  const n = model.rows.length,
    done = model.rows.filter((r) => r.result).length;
  return (
    '<section class="pane"><div class="between"><div><div class="eyebrow">LÅSTA BEDÖMNINGAR</div><h2>Idéjournal</h2></div>' +
    action("journal", "Uppdatera") +
    "</div>" +
    (n
      ? "<p>" +
        n +
        (n === 1 ? " registrerad · " : " registrerade · ") +
        done +
        " med utfall · " +
        (n - done) +
        (n - done === 1 ? " öppen</p>" : " öppna</p>") +
        model.rows.map(entry).join("")
      : "<p>Du har ännu inte låst någon idé. Börja med ett bolag du följer, skriv ned vad som kan ändra kursen och bestäm när du ska utvärdera det.</p>" +
        action("market", "Granska bolag →", "link")) +
    '</section><div class="below"><section><h3>När kommer facit?</h3><p>Efter slutdatumet kan du hämta utfallet här eller via bolagets Källor. Om en stängningskurs saknas ligger idén kvar. Inga uppslag körs i bakgrunden.</p></section><section><h3>Så räknar vi</h3>' +
    assumptions +
    "</section></div>"
  );
}
function entry(r) {
  const res = r.result,
    t = res?.trade,
    ready = r.end < model.today && !res;
  const label = t
    ? colored(r.buy ? t.net : 0, kr(r.buy ? t.net : 0))
    : res
      ? "Ingen hel aktie"
      : ready
        ? "Dags att följa upp"
        : "Pågår";
  return (
    '<details class="entry"><summary><span>' +
    getStock(r.id).name +
    " · " +
    r.horizon +
    " dagar<small>" +
    r.start +
    " → " +
    r.end +
    "</small></span><b>" +
    label +
    "</b></summary>" +
    '<div class="facts"><div><p>Låst ' +
    when(r.registered) +
    " · " +
    (r.buy ? "Köp" : "Behåll kassan") +
    " · Egen prognos " +
    r.prob +
    " %" +
    (r.ai == null ? "" : " · AI " + r.ai + " %") +
    (r.prior ? " · Tidigare utfall " + pct(r.prior.prob, 1) + " (" + r.prior.n + " fall)" : "") +
    "</p><h3>Tes</h3><p>" +
    safe(r.thesis) +
    "</p><h3>Skäl att ändra uppfattning</h3><p>" +
    safe(r.against) +
    "</p><h3>Underlag</h3><p>" +
    safe(r.source) +
    "</p>" +
    link(r) +
    " &nbsp; " +
    avanza(r) +
    "</div><div><h3>Villkor</h3>" +
    "<p>" +
    kr(r.budget) +
    " · " +
    kr(r.fee) +
    " och " +
    r.bps +
    " bp per sida</p>" +
    (r.levels
      ? "<h3>Dina antagna kurser</h3><p>" +
        kr(r.levels.entry) +
        " → " +
        kr(r.levels.high) +
        " eller " +
        kr(r.levels.low) +
        "</p>" +
        scenarioText(scenarios(r.levels, r, r.prob))
      : "") +
    (res
      ? "<p>Avanza · " +
        r.book +
        " · Hämtat " +
        when(res.observed) +
        "</p>" +
        (t ? details(t, r.buy) + stress(t, r) : "<p>Kassan räckte inte. Ingen poäng beräknas.</p>")
      : ready && model.linked
        ? action("resolve", "Hämta utfall", "primary", r.id)
        : "<p>Kontrollera med Avanza MCP efter " + r.end + ".</p>") +
    "</div></div></details>"
  );
}
function stress(t, r) {
  const second = trade(t.entry, t.exit, { ...r, bps: r.bps * 2, fee: r.fee * 2 });
  if (!second) return "";
  return (
    "<p>Med dubbla avgifter och dubbelt prispåslag hade ett köp gett " +
    colored(second.net, kr(second.net)) +
    " med " +
    second.qty +
    " aktier. Detta ändrar inte det låsta utfallet.</p>"
  );
}
function summary(rows) {
  const s = score(rows);
  return (
    '<div class="stats">' +
    stat("Bedömda", s.n + " av " + s.total) +
    stat("Köp / kassa", s.buy + " / " + (s.n - s.buy)) +
    stat("Dina beslut", colored(s.average, pct(s.average))) +
    stat("Alltid köp", pct(s.always)) +
    stat("Skillnad", colored(s.difference, s.n ? fmt(s.difference) + " pp" : "–")) +
    stat("Brierpoäng", fmt(s.brier, 3)) +
    "</div>" +
    "<p>" +
    (s.priorPairs
      ? "På " +
        s.priorPairs +
        " fall med tidigare utfall blev din Brierpoäng " +
        fmt(s.ownScore, 3) +
        " mot " +
        fmt(s.priorScore, 3) +
        " för den tidigare andelen lönsamma köp. "
      : "") +
    (s.unfilled ? s.unfilled + " utan hel aktie. " : "") +
    (s.n
      ? "Snitt per bedömt fall. Kontanter ger 0 %. pp betyder procentenheter."
      : "Inga färdiga utfall i den här gruppen ännu.") +
    "</p>"
  );
}
function results() {
  const part = model.rows.filter((r) => r.horizon === horizon),
    s = score(part);
  return (
    '<section class="pane"><div class="between"><div><div class="eyebrow">IDÉJOURNAL  /  FRAMÅT I TIDEN</div><h2>Gav dina val ett mervärde?</h2></div>' +
    '<div class="switch">' +
    [5, 20, 60].map((h) => action("span", h + " d", h === horizon ? "on" : "", h)).join("") +
    "</div></div>" +
    summary(part) +
    '<div class="facts"><section><h3>Hur väl stämmer din bedömning?</h3><table><thead><tr><th>Chans</th><th>Antal</th><th>Prognos</th><th>Gick plus</th></tr></thead><tbody>' +
    s.bins
      .map(
        (b) =>
          "<tr><td>" +
          b.min +
          "–" +
          (b.min === 80 ? 100 : b.min + 19) +
          " %</td><td>" +
          b.n +
          "</td><td>" +
          pct(b.forecast, 1) +
          "</td><td>" +
          pct(b.actual, 1) +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table></section>" +
    "<section><h3>Du och AI på samma idéer</h3><p>" +
    s.pairs +
    " jämförbara fall med båda prognoserna. Brierpoäng för dig " +
    fmt(s.self, 3) +
    " och AI " +
    fmt(s.ai, 3) +
    ".</p><p>Brierpoängen mäter felet i sannolikheten för att ett köp går med vinst. Lägre är bättre. En prognos på 50 % varje gång ger 0,250.</p><p>Jämförelsen med tidigare köp använder samma horisont och bara tidigare avgjorda idéer. Enstaka vinster och överlappande perioder kan dominera. Resultaten visar varken säker framtida avkastning eller hur en gemensam portfölj hade utvecklats.</p></section></div></section>" +
    '<section class="pane"><div class="eyebrow">BLINDTEST  /  HISTORIK</div><h2>Fem steg, sex möjliga bolag</h2>' +
    summary(model.practice) +
    "<p>Endast besvarade fall från Avanza räknas. Jämförelsen använder tidigare femstegsperioder i samma bolag. Övningar, hoppade fall och idéjournalen ingår inte. Urvalet av dagens bolag kan ge en för positiv historisk bild.</p>" +
    action("blind", "Öppna blindtest →", "link") +
    "</section>"
  );
}
const field = (k) => form.elements.namedItem(k);
field("id").innerHTML = stocks
  .map((s) => '<option value="' + s.id + '">' + s.name + "</option>")
  .join("");
function timing() {
  const dates = windowFor(model.today, Number(field("horizon").value));
  $("#plan").textContent = dates
    ? "Köp vid stängning " + dates[0] + " · Sälj vid stängning " + dates.at(-1)
    : "Handelskalender saknas för den här perioden.";
  form.querySelector('[type="submit"]').disabled = !dates;
  return dates;
}
field("horizon").onchange = timing;
function scenarioText(s) {
  if (!s)
    return "<p>Ange sannolikhet, kostnader och tre priser. Minst en aktie måste få plats och det högre priset ska ge vinst efter kostnader.</p>";
  return (
    "<p>" +
    s.qty +
    " aktier ger " +
    colored(s.gain, kr(s.gain)) +
    " eller " +
    colored(s.loss, kr(s.loss)) +
    " efter kostnader. För nollresultat behöver du nå den högre kursen i <b>" +
    pct(s.threshold) +
    "</b> av fallen. Viktat snitt med din prognos blir <b>" +
    colored(s.expected, kr(s.expected)) +
    "</b>. Andra utfall är möjliga.</p>"
  );
}
const keys = ["entry", "high", "low"];
function readScenario() {
  const data = Object.fromEntries(keys.map((k) => [k, Math.round(field(k).valueAsNumber * 100)]));
  return keys.every((k) => field(k).value === "") ? undefined : data;
}
function preview() {
  const levels = readScenario();
  const costs = {
    budget: Math.round(field("budget").valueAsNumber * 100),
    fee: Math.round(field("fee").valueAsNumber * 100),
    bps: field("bps").valueAsNumber,
  };
  $("#measure").innerHTML = levels
    ? scenarioText(scenarios(levels, costs, field("prob").valueAsNumber))
    : "";
}
form.addEventListener("input", preview);
function openIdea(book, source = "") {
  form.reset();
  $("#scenario").open = false;
  preview();
  request = crypto.randomUUID();
  const s = stocks.find((t) => t.book === book);
  if (s) {
    field("id").value = s.id;
    window.seeberg?.go("focus", s.book);
  }
  field("source").value = source;
  field("id").onchange = () => {
    window.seeberg?.go("focus", getStock(field("id").value).book);
    if (source && field("source").value === source) field("source").value = "";
  };
  timing();
  dialog.showModal();
  dialog.scrollTop = 0;
}
dialog.oncancel = (e) => {
  if (busy) e.preventDefault();
};
form.onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    const d = Object.fromEntries(new FormData(form)),
      dates = timing();
    if (!dates) return;
    const args = {
      request,
      id: d.id,
      horizon: Number(d.horizon),
      start: dates[0],
      end: dates.at(-1),
      thesis: d.thesis,
      against: d.against,
      source: d.source,
      buy: d.choice === "buy",
      prob: Number(d.prob),
      levels: readScenario(),
      ai: d.ai === "" ? null : Number(d.ai),
      budget: Math.round(Number(d.budget) * 100),
      fee: Math.round(Number(d.fee) * 100),
      bps: Number(d.bps),
    };
    try {
      if (args.levels && !scenarios(args.levels, args, args.prob)) {
        $("#scenario").open = true;
        $("#scenario").scrollIntoView({ block: "center" });
        throw new Error("Fyll i eller rensa räkneprovet.");
      }
      model = await api("register", args);
    } catch (err) {
      model = await api("view");
      timing();
      throw err;
    }
    horizon = args.horizon;
    dialog.close();
    page = "journal";
    render();
    message("Idén är låst. Öppna raden för att se din bedömning.");
  });
};
document.oninput = (e) => {
  if (e.target.id === "pick") {
    valueBook = e.target.value;
    const row = peers?.rows.find((r) => r.book === valueBook);
    $("#multiple").readOnly = !!row;
    $("#multiple").value = row?.pe ?? manual;
    $("#value").outerHTML = valuation();
    $("#pick").focus({ preventScroll: true });
  }
  if (e.target.id === "pick" || e.target.closest(".valuation")) changeValue();
  if (e.target.id === "prob") {
    prob = Number(e.target.value);
    $("#percent").textContent = prob + " %";
  }
};
document.onchange = (e) => {
  if (e.target.id !== "sort" || busy) return;
  sort = e.target.value;
  asc = sort === "pe" || sort === "debt";
  render();
  $("#sort").focus({ preventScroll: true });
};
document.onclick = (e) => {
  const button = e.target.closest("[data-go]");
  if (!button) return;
  const { go, value } = button.dataset;
  run(async () => {
    if (Object.hasOwn(titles, go)) return navigate(go);
    switch (go) {
      case "new":
        model = await api("view");
        return openIdea(value);
      case "clear":
        for (const k of keys) field(k).value = "";
        preview();
        return;
      case "cancel":
        return dialog.close();
      case "demo":
      case "real":
      case "again":
        return begin(go === "again" ? example.real : go === "real");
      case "answer":
        answer = await api("answer", { token: example.token, buy: value === "buy", prob });
        render();
        break;
      case "span":
        horizon = Number(value);
        render();
        break;
      case "sort":
        asc = sort === value ? !asc : value === "pe" || value === "debt";
        sort = value;
        render();
        if ($("#sort")?.offsetWidth) $(".narrow button").focus({ preventScroll: true });
        break;
      case "fetch":
        message("Hämtar sex bolag via Avanza MCP …");
        peers = await api("market");
        message("");
        render();
        break;
      case "resolve":
        message("Kontrollerar perioderna för bolaget hos Avanza …");
        model = await api("resolve", { id: value });
        render();
        message(
          model.count
            ? "Nya utfall i journalen · " + model.count
            : "En komplett period saknas fortfarande. Försök igen senare.",
        );
        break;
    }
  });
};
await run(async () => {
  const hash = location.hash.slice(1).split(".");
  if (!window.seeberg) history.replaceState(null, "", "/ideer");
  model = await api("view");
  if (hash[0] === "ny" && stocks.some((s) => s.book === hash[1])) {
    page = "journal";
    render();
    openIdea(hash[1]);
    if (/^[a-f0-9-]{36}$/.test(hash[2])) {
      const channel = new BroadcastChannel(hash[2]);
      const old = request;
      channel.onmessage = ({ data }) => {
        if (
          old === request &&
          dialog.open &&
          field("id").value === data.id &&
          typeof data.source === "string" &&
          !field("source").value &&
          data.source.length <= 3500
        ) {
          field("source").value = data.source;
          field("id").onchange = () => {
            if (field("source").value === data.source) field("source").value = "";
          };
        }
        channel.close();
      };
      channel.postMessage("ready");
      setTimeout(() => channel.close(), 15000);
    }
  } else
    await navigate(Object.hasOwn(titles, hash[0]) ? hash[0] : window.seeberg ? "journal" : "blind");
});
window.seeberg?.ready(({ tool, book, source }) => {
  if (tool === "resume" && dialog.open && field("id").value)
    return window.seeberg.go("focus", getStock(field("id").value).book);
  if (tool === "idea") {
    if (dialog.open)
      return window.seeberg.notify("Du har redan en öppen idé. Spara eller avbryt den först.");
    if (!busy) openIdea(book, source || "");
  }
});
