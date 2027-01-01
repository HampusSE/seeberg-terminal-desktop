import { newsroom } from "./evidence-ui.mjs";
import { projection, lineGraph } from "./overview.mjs";
let home = true,
  horizon = 0,
  stress = -10,
  hiddenAmounts = false;
// Håll påbörjade frågor isär mellan bolagen. Allt försvinner med fliken.
const drafts = new Map();
function chooseStock(stock) {
  if (stock.id === s.id) return;
  drafts.set(s.id, { question, sources });
  s = stock;
  window.seeberg?.go("focus", stock.book);
  const draft = drafts.get(s.id);
  question = draft?.question || "";
  sources = draft?.sources || "";
  limit = "";
}
function renderPortfolio() {
  const p = display();
  const data = projection(p, d.t, [480, 1920, 5760][horizon]);
  const change = p.total - data[0].sum;
  const gross = filter ? 1000000 : 3000000;
  const mask = (n) => (hiddenAmounts ? "•••••" : n);
  const cashLabel = kr(p.total).split(",");
  const exposure = p.allocation.find((a) => a.id === s.id)?.value || 0;
  const heading = filter ? brokers[filter - 1] : "Hela portföljen";
  const brokerRow = (a, i) => {
    const v = overview([a], d.t);
    return btn(
      "account:" + i,
      '<i class="broker-icon b' +
        i +
        '">' +
        a.broker[0] +
        "</i><span>" +
        a.broker +
        "<small>" +
        num((100 * v.total) / overview(d.accounts, d.t).total, 1) +
        " % av totalen</small></span><b>" +
        mask(kr(v.total)) +
        "</b>" +
        icon("chevron-right"),
      filter === i + 1 ? "acct selected" : "acct",
    );
  };
  const rows = p.allocation
    .map((a) => {
      const x = getStock(a.id),
        pos = p.rows.filter((r) => r.id === a.id),
        quantity = pos.reduce((n, r) => n + r.qty, 0);
      const change = pos.reduce((v, r) => v + r.gain, 0);
      return btn(
        "pick:" + x.i,
        badge(x.i) +
          '<span class="company">' +
          x.name +
          "<small>" +
          x.id +
          " · " +
          pos.length +
          " " +
          (pos.length > 1 ? "konton" : "konto") +
          "</small></span>" +
          spark(x, d.t) +
          '<span class="shares">' +
          mask(quantity + " st") +
          '</span><span class="holding-value">' +
          mask(kr(a.value)) +
          "<small>" +
          mask(amount(change)) +
          "</small></span>" +
          icon("chevron-right"),
        "holding",
      );
    })
    .join("");
  $("#desk").innerHTML =
    '<div class="pageTitle"><div><h1>Översikt</h1><p>Övningsportfölj · Fiktiva kurser</p></div><div>' +
    (d.hosted ? "" : btn("board", icon("radar") + " Bevakning", "outline")) +
    btn("import", icon("file-up") + " Portföljfil", "outline") +
    btn("research", icon("messages-square") + " Ny analys", "primary") +
    "</div></div>" +
    '<div class="dashgrid"><section class="pane performance"><div class="metricTop"><div><div class="cap">' +
    heading +
    btn(
      "hide",
      icon(hiddenAmounts ? "eye" : "eye-off"),
      "plain",
      hiddenAmounts ? "Visa belopp" : "Dölj belopp i översikten",
    ) +
    '</div><div class="heroNumber">' +
    (hiddenAmounts ? "•••••" : cashLabel[0] + "<span>," + cashLabel[1] + "</span>") +
    '</div></div><div class="seg">' +
    tabs("horizon", ["2 h", "8 h", "24 h"], horizon) +
    "</div></div>" +
    '<div class="movement">' +
    mask(amount(change)) +
    " <span>" +
    mask(delta((change / data[0].sum) * 100)) +
    "</span><small>med dagens innehav</small></div>" +
    (hiddenAmounts
      ? '<div class="masked">Beloppen är dolda i översikten.</div>'
      : '<canvas id="history" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="192" aria-valuenow="192" aria-label="Övningsvärde med dagens innehav. Använd piltangenterna för att följa kurvan."></canvas>') +
    '<div class="funds">' +
    [
      ["Innehav", kr(p.total - p.cash)],
      ["Kassa", kr(p.cash)],
      ["Sedan start", amount(p.total - gross)],
    ]
      .map(([label, v]) => "<div><small>" + label + "</small><b>" + mask(v) + "</b></div>")
      .join("") +
    "</div></section>" +
    '<section class="pane split"><div class="cap"><h2>Övningskonton</h2>' +
    btn("connect", icon("sliders-horizontal"), "plain", "Anslutningar") +
    "</div>" +
    '<div class="rail">' +
    d.accounts
      .map(
        (a, i) => '<span class="b' + i + '" style="flex:' + overview([a], d.t).total + '"></span>',
      )
      .join("") +
    "</div>" +
    d.accounts.map(brokerRow).join("") +
    (filter
      ? btn("all", "Visa alla konton", "link full")
      : "<small>Välj ett konto för att filtrera översikten.</small>") +
    "</section>" +
    '<section class="pane holdings"><div class="cap"><h2>Innehav <span class="count">' +
    p.allocation.length +
    "</span></h2>" +
    btn("market", "Till marknaden " + icon("arrow-up-right"), "link") +
    '</div><div class="holdCaption"><small>Bolag</small><small>2 tim</small><small class="shares">Antal</small><small>Värde / resultat</small></div>' +
    (rows || empty("Inga innehav.")) +
    "</section>" +
    '<section class="pane scenario"><div class="cap"><h2>Testa en kursrörelse</h2>' +
    icon("chart-spline") +
    '</div><select aria-label="Aktie i scenario" id="assetSelect">' +
    stocks
      .map(
        (x) =>
          '<option value="' +
          x.i +
          '" ' +
          (x.i === s.i ? "selected" : "") +
          ">" +
          x.name +
          "</option>",
      )
      .join("") +
    '</select><div class="simLabel"><output id="shockpct">' +
    pct(stress) +
    '</output><span>Effekt i kronor</span></div><b id="scenarioImpact"></b><input type="range" min="-30" max="30" value="' +
    stress +
    '" step="1" id="simrange" aria-label="Antagen kursrörelse i procent"><div class="ends"><span>−30 %</span><span>0</span><span>+30 %</span></div><div id="impactSummary"></div>' +
    btn("openexposure", "Visa " + s.name + " " + icon("arrow-right"), "link full") +
    "</section></div>";
  const impact = () => {
    const v = Math.sign(stress) * Math.round((exposure * Math.abs(stress)) / 100) || 0;
    $("#scenarioImpact").innerHTML = mask(amount(v));
    $("#shockpct").textContent = pct(stress);
    $("#impactSummary").innerHTML =
      pair("Nytt värde", mask(kr(p.total + v))) +
      (exposure
        ? pair("Portföljvikt", num((exposure / p.total) * 100, 1) + " %")
        : "<small>Inget innehav i urvalet.</small>");
  };
  impact();
  $("#simrange").oninput = (e) => {
    stress = Number(e.target.value);
    impact();
  };
  $("#assetSelect").onchange = (e) => {
    chooseStock(stocks[Number(e.target.value)]);
    renderPortfolio();
    $("#assetSelect").focus({ preventScroll: true });
  };
  if (!hiddenAmounts) lineGraph($("#history"), data, kr);
}
import { templates, profiles, saving } from "./profiles.mjs";
let preset = "quick",
  sources = "",
  risk = "balanced",
  savingMode = false;
const picked = (name, options, current) =>
  '<select id="' +
  name +
  '">' +
  Object.entries(options)
    .map(
      ([v, label]) =>
        '<option value="' +
        v +
        '" ' +
        (v === current ? "selected" : "") +
        ">" +
        label +
        "</option>",
    )
    .join("") +
  "</select>";
const researchOptions = () =>
  "<label>Analysmall" +
  picked(
    "preset",
    Object.fromEntries(Object.entries(templates).map(([k, v]) => [k, v[0]])),
    preset,
  ) +
  "</label>" +
  (["trial", "review"].includes(preset)
    ? "<label>Riskprofil" +
      picked(
        "researchrisk",
        Object.fromEntries(Object.entries(profiles).map(([k, p]) => [k, p.label])),
        risk,
      ) +
      "</label>"
    : "") +
  btn("inspectprompt", "Läs mallen utan att skicka", "link full");
import { stocks, brokers, getStock, market, overview, estimate } from "./market.mjs";
import { spark, chart } from "./charts.mjs";
import { compare } from "./lab.mjs";
import { imported } from "./imports.mjs";
let theme = "light";
try {
  theme = localStorage.getItem("seeberg.mode") === "dark" ? "dark" : "light";
} catch {}
document.documentElement.dataset.mode = theme;
const $ = (q) => document.querySelector(q);
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (k) => '<i aria-hidden="true" class="icon" style="--i:url(/icons/' + k + '.svg)"></i>';
const num = (n, d = 2) =>
  Number(n).toLocaleString("sv-SE", { minimumFractionDigits: d, maximumFractionDigits: d });
const money = (v) => num(v / 100),
  kr = (v) => money(v) + " kr",
  pct = (v) => (v > 0 ? "+" : "") + num(v) + " %";
const time = (n) => new Date(n).toLocaleTimeString("sv-SE");
const delta = (v, f = pct) => '<span class="' + (v >= 0 ? "up" : "down") + '">' + f(v) + "</span>";
const amount = (v) => delta(v, (n) => (n > 0 ? "+" : "") + kr(n));
const badge = (i) =>
  '<span aria-hidden="true" class="badge b' + i + '">' + stocks[i].abbr + "</span>";
const btn = (a, html, cls = "", title = "") =>
  '<button type="button" class="' +
  cls +
  '" data-do="' +
  a +
  '" ' +
  (cls === "on" || cls === "row chosen" || cls === "blue" || cls === "acct selected"
    ? 'aria-pressed="true" '
    : "") +
  (title ? 'aria-label="' + title + '" title="' + title + '"' : "") +
  ">" +
  html +
  "</button>";
const tabs = (a, list, active) =>
  list
    .map((v, i) =>
      btn(a + ":" + i, v, i === active ? "on" : "").replace(
        'class=""',
        'class="" aria-pressed="false"',
      ),
    )
    .join("");
const options = (a, b) =>
  a.map((v) => "<option " + (b === v ? "selected" : "") + ">" + v + "</option>").join("");
const pair = (n, v) => '<div class="pair"><span>' + n + "</span><b>" + v + "</b></div>";
const tbl = (heads, rows) =>
  '<div class="scroll" tabindex="0"><table><thead><tr>' +
  heads.map((h) => '<th scope="col">' + h + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows.map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("") +
  "</tbody></table></div>";
const empty = (msg) => '<p class="empty">' + msg + "</p>";
let d,
  s = stocks[0],
  tab = 0,
  mode = 0,
  broker = 0,
  side = 0,
  span = 1,
  ma = true,
  line = false,
  qty = 3,
  limit = "",
  type = 0,
  focus = 0,
  watchSort = 0,
  filter = 0;
let notice,
  busy = false,
  localData,
  preview,
  question = "",
  model = "",
  messages = [],
  talking = false,
  reading = false,
  ref,
  connected = true,
  revision = 0;
const dialog = $("#modal");
let desktopPanel;
function reportSection() {
  window.seeberg?.section?.((dialog.open && desktopPanel) || (home ? "home" : "trade"), s.book);
}
const news = newsroom({
  dialog,
  modal,
  call,
  esc,
  btn,
  openAnalysis(stock, horizon, append) {
    if (window.seeberg) {
      const evidence = append("");
      dialog.close();
      return window.seeberg.go("analyse", stock.book, evidence, horizon);
    }
    const text = append(stock.id === s.id ? sources : drafts.get(stock.id)?.sources || "");
    chooseStock(stock);
    sources = text;
    preset = horizon;
    mode = 1;
    home = false;
    dialog.close();
    draw();
    $("#side").scrollIntoView({ block: innerWidth < 760 ? "start" : "nearest" });
  },
});
const ticket = () => ({
  id: s.id,
  broker: brokers[broker],
  side: side ? "sell" : "buy",
  qty: Number(qty),
  limit: type ? Math.round(Number(limit) * 100) : null,
});
const q = () => market(s, d.t);
const display = () => overview(filter ? [d.accounts[filter - 1]] : d.accounts, d.t);
function toast(msg) {
  clearTimeout(notice);
  if (dialog.open) dialog.append($("#toast"));
  $("#toast").textContent = msg;
  $("#toast").hidden = false;
  notice = setTimeout(() => ($("#toast").hidden = true), 4200);
}
async function call(action, args = {}) {
  if (window.seeberg) return window.seeberg.call(action, args);
  const r = await fetch("/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Terminal": "local" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(
      ["ask", "reference", "research"].includes(action) ? 75000 : action === "news" ? 12000 : 6000,
    ),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Kontrollera anslutningen.");
  return data;
}
function modal(title, body, wide = false) {
  document.body.append($("#toast"));
  dialog.className = wide ? "wide" : "";
  dialog.innerHTML =
    '<div class="head"><h2 id="modal-heading">' +
    title +
    "</h2>" +
    btn("close", icon("x"), "plain", "Stäng") +
    '</div><div class="content">' +
    body +
    "</div>";
  if (!dialog.open) dialog.showModal();
}
async function refresh(force = false) {
  const id = ++revision;
  try {
    const next = await call("state");
    if (id !== revision) return;
    const changed =
      force ||
      !d ||
      d.t !== next.t ||
      JSON.stringify({ ...d, now: 0 }) !== JSON.stringify({ ...next, now: 0 });
    const chatChanged = !!next.ai?.connected !== !!d?.ai?.connected;
    if (next.hosted) provider = "copy";
    d = next;
    connected = true;
    if (changed) {
      const restore = mode && document.activeElement?.id === "question";
      draw(false);
      if (!home && mode && provider === "chatgpt" && chatChanged) panel();
      if (restore) $("#question")?.focus();
    }
    $("#status").innerHTML =
      "<em></em> Server igång · " +
      time(d.now) +
      (d.pass?.active ? " · Pass till " + time(d.pass.ends) : "");
    if ($("#ttl")) {
      let sec = Math.max(0, Math.ceil((preview.expires - Date.now()) / 1000));
      $("#ttl").textContent = sec
        ? "Gäller i " + sec + " s"
        : "Kursen har ändrats. Granska den nya kursen.";
      const confirm = dialog.querySelector('[data-do="confirm"]');
      if (!sec && confirm) {
        confirm.textContent = "Uppdatera granskning";
        confirm.dataset.do = "preview";
      }
    }
  } catch (e) {
    connected = false;
    $("#status").textContent = "Ingen serverkontakt · Uppgifterna kan vara gamla";
    if (force) toast(e.message);
  }
}
function draw(reset = true) {
  reportSection();
  const before = document.activeElement?.dataset?.do;
  $("#nav").innerHTML =
    btn("home", icon("layout-dashboard") + "Översikt", home ? "on" : "") +
    btn("market", icon("chart-candlestick") + "Marknad", !home && !mode ? "on" : "") +
    btn("research", icon("messages-square") + "Analys", !home && mode ? "on" : "") +
    btn("news", icon("newspaper") + "Källor") +
    (d.hosted ? "" : btn("ideas", icon("notebook-pen") + "Idéer")) +
    btn("lab", icon("flask-conical") + "Strategitest") +
    btn("pass", icon("timer") + "Automatik" + (d.pass?.active ? " •" : "")) +
    btn("connect", icon("cable") + "Anslut");
  $("#tools").innerHTML =
    btn(
      "theme",
      icon(theme === "light" ? "moon" : "sun"),
      "plain",
      theme === "light" ? "Byt till mörkt läge" : "Byt till ljust läge",
    ) +
    btn(
      "alerts",
      icon("bell") + (d.alerts.some((a) => a.hit) ? "<em></em>" : ""),
      "plain",
      "Kurslarm",
    ) +
    btn("settings", icon("settings-2"), "plain", "Inställningar") +
    '<span class="tag"><strong></strong> Simulering</span>';
  document.body.classList.toggle("overview", home);
  document.body.classList.toggle("study", !home && !!mode);
  $("#focus").setAttribute("aria-label", mode ? "Risk och uppföljning" : "Valt instrument");
  if (home) {
    const field = document.activeElement?.id;
    if (!reset && ["simrange", "assetSelect", "history"].includes(field)) return;
    renderPortfolio();
    if (before && !dialog.open && document.activeElement === document.body)
      document
        .querySelector('[data-do="' + CSS.escape(before) + '"]')
        ?.focus({ preventScroll: true });
    return;
  }
  const all = overview(d.accounts, d.t);
  $("#summary").innerHTML =
    '<div class="equity"><small>Övningsportfölj</small><strong>' +
    kr(all.total) +
    "</strong></div><div><small>Sedan start</small><strong>" +
    amount(all.total - 3000000) +
    "</strong></div><div><small>Kassa inkl. reserverat</small><strong>" +
    kr(all.cash) +
    '</strong></div><div class="accounts">' +
    d.accounts
      .map((a, i) =>
        btn(
          "account:" + i,
          '<small><i class="dot b' +
            i +
            '"></i>' +
            a.broker +
            "</small><b>" +
            kr(overview([a], d.t).total) +
            "</b>",
          filter === i + 1 ? "sel" : "",
        ),
      )
      .join("") +
    "</div>";
  const list = stocks.slice();
  if (watchSort) list.sort((a, b) => market(b, d.t).pct - market(a, d.t).pct || a.i - b.i);
  const scroll = $(".symbols")?.scrollLeft || 0;
  $("#watch").innerHTML =
    '<div class="head"><h2>Stockholm <span class="count">10</span></h2>' +
    btn("search", icon("search"), "plain", "Sök i listan") +
    '</div><div class="sub"><span>Instrument</span>' +
    btn(
      "sort",
      "2 tim " + icon(watchSort ? "arrow-down" : "arrow-down-up"),
      "plain",
      "Sortera på utveckling",
    ) +
    '</div><div class="symbols">' +
    list
      .map((x) => {
        const m = market(x, d.t);
        return btn(
          "pick:" + x.i,
          badge(x.i) +
            '<span class="name">' +
            x.name +
            "<small>" +
            x.id +
            "</small></span>" +
            spark(x, d.t) +
            '<span class="val">' +
            money(m.last) +
            delta(m.pct) +
            "</span>",
          x.id === s.id ? "row chosen" : "row",
        );
      })
      .join("") +
    '</div><div class="footnote">J / K &nbsp; Byt aktie &nbsp; · &nbsp; 1–4 &nbsp; Byt period</div>';
  $(".symbols").scrollLeft = scroll;
  const m = q();
  if (mode) {
    renderContext(all, m);
    if (reset || !$("#side .researchTitle")) panel();
    if (before && !dialog.open && document.activeElement === document.body)
      document
        .querySelector('[data-do="' + CSS.escape(before) + '"]')
        ?.focus({ preventScroll: true });
    return;
  }
  $("#focus").innerHTML =
    '<div class="asset">' +
    badge(s.i) +
    "<div><h1>" +
    s.name +
    "</h1><small>" +
    s.id +
    ' · XSTO · SEK</small></div><div class="last">' +
    money(m.last) +
    delta(m.pct, (v) => pct(v) + " på 2 tim") +
    "</div>" +
    btn("alerts", icon("bell-plus"), "square", "Skapa kurslarm") +
    '</div><div class="strip"><div class="tabs">' +
    tabs("view", ["Kurs", "Orderdjup", "Exponering"], focus) +
    "</div>" +
    (focus
      ? ""
      : '<div class="seg">' + tabs("span", ["24 min", "2 h", "8 h", "24 h"], span) + "</div>") +
    '</div><div id="view"></div>';
  if (focus === 0) {
    $("#view").innerHTML =
      '<div class="chartbar"><span id="ohlc"></span><div>' +
      btn("ma", "MA 12", ma ? "blue" : "") +
      btn("line", icon(line ? "chart-candlestick" : "chart-line"), "", "Byt graftyp") +
      '</div></div><canvas id="canvas" aria-label="Syntetisk kursgraf med volym"></canvas>';
    $("#canvas").onpointermove = (e) => plot(e.clientX);
    $("#canvas").onpointerleave = () => plot();
    newFrame();
  } else if (focus === 1)
    $("#view").innerHTML =
      '<div class="padded">' +
      tbl(
        ["Antal", "Köp", "Sälj", "Antal"],
        m.bids.map((b, i) => [
          b.q,
          '<div class="depth green" style="--n:' + b.q * 2.7 + '%">' + money(b.p) + "</div>",
          '<div class="depth red" style="--n:' +
            m.asks[i].q * 2.7 +
            '%">' +
            money(m.asks[i].p) +
            "</div>",
          m.asks[i].q,
        ]),
      ) +
      pair("Spread", kr(m.asks[0].p - m.bids[0].p)) +
      "<p>Fiktivt djup på fem nivåer. Varje order beräknas mot en egen ögonblicksbild.</p></div>";
  else
    $("#view").innerHTML =
      '<div class="padded"><h2>' +
      s.name +
      " i alla tre konton</h2>" +
      tbl(
        ["Mäklare", "Antal", "GAV", "Värde"],
        d.accounts.map((a) => {
          let l = a.lots[s.id];
          return [a.broker, l?.qty || 0, l ? kr(l.cost / l.qty) : "–", kr((l?.qty || 0) * m.last)];
        }),
      ) +
      pair("Av totalt värde", num(all.allocation.find((a) => a.id === s.id)?.pct || 0) + " %") +
      pair("Bransch", s.sector) +
      "</div>";
  ledger();
  if (reset || !$("#side").children.length) panel();
  else if (!mode) quote();
  if (before && !dialog.open && document.activeElement === document.body)
    document
      .querySelector('[data-do="' + CSS.escape(before) + '"]')
      ?.focus({ preventScroll: true });
}
function renderContext(all, m) {
  const pos = all.rows.filter((row) => row.id === s.id);
  const value = pos.reduce((sum, row) => sum + row.value, 0);
  const quantity = pos.reduce((sum, row) => sum + row.qty, 0);
  const matches = d.alerts.filter((alert) => alert.id === s.id);
  const pass = d.pass?.id === s.id ? d.pass : null;
  $("#focus").innerHTML =
    '<div class="readout"><div class="cap"><h2>Övningskurs</h2><small>' +
    s.id +
    " · SEK</small></div>" +
    '<div class="currentQuote"><b>' +
    money(m.last) +
    "</b>" +
    delta(m.pct, (v) => pct(v) + " på 2 tim") +
    spark(s, d.t) +
    "</div>" +
    '<div class="studyBlock"><h2>I din övningsportfölj</h2>' +
    (pos.length
      ? '<div class="pair"><b>' +
        kr(value) +
        "</b>" +
        num((100 * value) / all.total, 1) +
        " % av totalen</div>" +
        pos.map((row) => pair(row.broker + " · " + row.qty + " st", kr(row.value))).join("") +
        '<div class="lossExample"><small>Om ' +
        s.name +
        " faller 10 %</small><b>" +
        amount(-Math.round(value / 10)) +
        "</b><small>" +
        quantity +
        " aktier · övriga kurser oförändrade</small></div>"
      : "<p>Du har inga aktier i " + s.name + " på dina övningskonton.</p>") +
    btn("risk", "Jämför scenarier " + icon("arrow-right"), "link full") +
    "</div>" +
    '<div class="studyBlock"><div class="cap"><h2>Uppföljning</h2>' +
    btn("alerts", icon("bell-plus"), "plain", "Nytt kurslarm") +
    "</div>" +
    (matches.length
      ? matches
          .map((a) =>
            pair(
              (a.dir === "up" ? "Minst " : "Högst ") + kr(a.price),
              a.hit ? "Träff " + time(a.hit) : "Väntar",
            ),
          )
          .join("")
      : "<p>Inga kurslarm för " + s.name + ".</p>") +
    (pass
      ? pair(pass.active ? "Pågående pass" : "Senaste pass", amount(pass.value - pass.capital)) +
        btn("template:review", "Utvärdera passet", "link full")
      : "") +
    btn("alerts", icon("bell") + " Hantera kurslarm", "outline full") +
    btn("lab", icon("flask-conical") + " Testa en strategi", "outline full") +
    btn(
      "pass",
      icon("timer") + (pass?.active ? " Visa dagspass" : " Öppna automatik"),
      "outline full",
    ) +
    "</div></div>";
}
function plot(mouse) {
  if (home || mode || !$("#canvas")) return;
  chart($("#canvas"), s, d.t, [96, 480, 1920, 5760][span], line, ma, mouse);
}
function newFrame() {
  requestAnimationFrame(() => plot());
}
window.onresize = () => {
  if (home && d) renderPortfolio();
  else newFrame();
};
function ledger() {
  const p = display();
  const pick = (id) => btn("pick:" + getStock(id).i, id, "textlink");
  const head =
    '<div class="strip"><div class="tabs">' +
    tabs(
      "tab",
      ["Innehav", "Order (" + d.orders.length + ")", "Avslut", "Fördelning", "Journal"],
      tab,
    ) +
    "</div>" +
    (tab === 0 || tab === 3
      ? '<select id="filter" aria-label="Filtrera konton">' +
        options(["Alla mäklare", ...brokers], ["Alla mäklare", ...brokers][filter]) +
        "</select>"
      : "") +
    "</div>";
  let body;
  if (tab === 0)
    body = p.rows.length
      ? tbl(
          ["Aktie", "Mäklare", "Antal", "GAV", "Senast", "Värde", "Resultat"],
          p.rows.map((r) => [
            pick(r.id),
            r.broker,
            r.qty,
            money(r.cost / r.qty),
            money(r.price),
            kr(r.value),
            amount(r.gain),
          ]),
        )
      : empty("Inga innehav.");
  if (tab === 1)
    body = d.orders.length
      ? tbl(
          ["Aktie", "Mäklare", "Sida", "Antal", "Limit", "Löper ut", ""],
          d.orders.map((o) => [
            pick(o.id),
            o.broker,
            o.side === "buy" ? "Köp" : "Sälj",
            o.qty,
            money(o.limit),
            time(o.expires),
            btn("cancel:" + o.uid, "Makulera", "link"),
          ]),
        )
      : empty("Inga väntande order. En limit utanför marknaden ligger kvar i högst 30 minuter.");
  if (tab === 2)
    body = d.fills.length
      ? tbl(
          ["Tid", "Aktie", "Mäklare", "Sida", "Antal", "Snittkurs", "Courtage", "Netto"],
          d.fills.map((o) => [
            time(o.at),
            pick(o.id),
            o.broker,
            o.side === "buy" ? "Köp" : "Sälj",
            o.qty,
            money(o.avg),
            kr(o.fee),
            amount(o.side === "buy" ? -o.net : o.net),
          ]),
        )
      : empty("Dina simulerade avslut visas här.");
  if (tab === 3)
    body = tbl(
      ["Tillgång", "Värde", "Portföljvikt"],
      [...p.allocation, { id: "Kassa", value: p.cash, pct: (100 * p.cash) / p.total }].map((r) => [
        r.id,
        kr(r.value),
        '<div class="depth green" style="--n:' + r.pct + '%">' + num(r.pct) + " %</div>",
      ]),
    );
  if (tab === 4)
    body = d.events.length
      ? tbl(
          ["Tid", "Händelse"],
          d.events.map((e) => [new Date(e.time).toLocaleString("sv-SE"), e.text]),
        )
      : empty("Här visas händelser för övningskonton, larm och pass.");
  $("#bottom").innerHTML = head + body;
}
function panel() {
  const head = mode
    ? '<div class="researchTitle">' +
      badge(s.i) +
      "<div><small>Analys · " +
      s.id +
      "</small><h1>" +
      s.name +
      "</h1></div>" +
      btn("market", icon("chart-candlestick") + " Visa kurs", "outline") +
      "</div>"
    : '<div class="tabs">' +
      tabs("mode", ["Order", icon("messages-square") + " Analys"], mode) +
      "</div>";
  const t = ticket();
  $("#side").innerHTML =
    head +
    '<div class="content">' +
    (mode
      ? chatUI()
      : '<div class="order-title"><b>' +
        s.name +
        "</b><small>" +
        s.id +
        ' · SEK</small></div><div class="seg trade ' +
        (side ? "selling" : "") +
        '">' +
        tabs("side", ["Köp", "Sälj"], side) +
        '</div><label>Övningskonto<select id="broker">' +
        options(brokers, t.broker) +
        '</select></label><div id="free"></div><div class="twocol"><label>Ordertyp<select id="type">' +
        options(["Marknad", "Limit"], type ? "Limit" : "Marknad") +
        '</select></label><label>Antal<input id="qty" type="number" step="1" min="1" max="1000" value="' +
        qty +
        '"></label></div>' +
        (type
          ? '<label>Limit i kr<input id="limit" type="number" min=".01" step=".01" value="' +
            limit +
            '"></label>'
          : "") +
        '<div id="estimate"></div>' +
        btn(
          "preview",
          "Granska " + (side ? "säljorder" : "köporder") + " " + icon("arrow-right"),
          "primary " + (side ? "negative" : ""),
        ) +
        btn("compare", icon("columns-3") + " Jämför courtage", "link full")) +
    "</div>";
  if (!mode) quote();
}
function quote() {
  const a = d.accounts[broker],
    o = ticket(),
    m = q();
  const waiting = d.orders.filter((r) => r.broker === a.broker);
  const cash = a.cash - waiting.reduce((v, r) => v + r.reserve, 0);
  const free =
    (a.lots[s.id]?.qty || 0) -
    waiting.filter((r) => r.id === s.id && r.side === "sell").reduce((v, r) => v + r.qty, 0);
  $("#free").innerHTML = pair("Tillgängligt", side ? free + " st" : kr(cash));
  const e = estimate(m, o.side, o.qty, o.limit, a.fees);
  const valid = Number.isInteger(o.qty) && o.qty > 0 && o.qty <= 1000 && (!type || o.limit > 0);
  const max = o.limit * o.qty;
  const waitingText = e.rest && type ? "Väntar på full täckning" : "Otillräckligt djup";
  $("#estimate").innerHTML =
    '<div class="priceRow">' +
    pair("Köpkurs", money(m.bids[0].p)) +
    pair("Säljkurs", money(m.asks[0].p)) +
    "</div>" +
    (valid
      ? e.rest
        ? empty(waitingText) + (type ? pair("Limit × antal", kr(max)) : "")
        : pair("Snittkurs", kr(e.avg)) +
          pair("Courtage", kr(e.fee)) +
          pair("Varav prisglidning", kr(e.slip)) +
          '<div class="net">' +
          pair(side ? "Att få" : "Att betala", kr(e.net)) +
          "</div>"
      : empty("Ange antal och giltigt pris."));
}
let provider = "chatgpt",
  pendingAsk,
  available = [],
  tabKey = "";
function selected() {
  return d.ai.choices.find((x) => x.id === provider);
}
function chatUI() {
  const a = d.ai;
  if (!a?.choices) return "<p>AI är avstängt på den här servern.</p>";
  const x = selected(),
    plan = x.kind === "plan",
    copy = x.kind === "copy",
    local = x.kind === "local";
  const choices = plan ? a.models : available;
  return (
    '<div class="questionGuide"><h2>' +
    templates[preset][1] +
    "</h2>" +
    btn("follow", "Risk och larm " + icon("arrow-down"), "link") +
    "</div>" +
    btn(
      "news",
      icon("newspaper") + " Nyheter och källor" + (sources.trim() ? " · Underlag valt" : ""),
      "outline full",
    ) +
    (d.hosted
      ? ""
      : btn(
          "newIdea",
          icon("notebook-pen") +
            (sources.trim() ? " Ta med underlag till ny idé ↗" : " Skriv ned en idé ↗"),
          "outline full",
        )) +
    researchOptions() +
    "<details " +
    (sources ? "open" : "") +
    '><summary>Källor och egna utdrag</summary><small>För egna belägg, skriv vad du läst, utgivare, publiceringsdatum och direktlänk. Ange rapportperiod och sida om kända. Tom rad mellan utdragen. Högst 3 500 tecken. Inga kontouppgifter.</small><textarea id="sources" aria-label="Källutdrag" maxlength="3500">' +
    esc(sources) +
    '</textarea></details><textarea id="question" aria-label="Fråga" placeholder="Egen fråga (valfritt)" maxlength="1000">' +
    esc(question) +
    "</textarea>" +
    '<label>Välj AI<select id="provider">' +
    a.choices
      .map(
        (p) =>
          '<option value="' +
          esc(p.id) +
          '" ' +
          (p.id === provider ? "selected" : "") +
          ">" +
          esc(p.label) +
          "</option>",
      )
      .join("") +
    "</select></label>" +
    (plan && !a.connected
      ? "<p>Logga in hos OpenAI för att använda din plan om du har tillgång. Bara frågor du godkänner skickas.</p>" +
        btn("signin", "Fortsätt med ChatGPT", "primary")
      : (copy
          ? "<p>Ta med frågan och övningsdata till valfri chatt. Du väljer själv var du klistrar in texten.</p>"
          : choices.length
            ? '<label>Modell<select id="model">' +
              choices
                .map(
                  (m) =>
                    '<option value="' +
                    esc(m.slug) +
                    '" ' +
                    (m.slug === model ? "selected" : "") +
                    ">" +
                    esc(m.label) +
                    "</option>",
                )
                .join("") +
              "</select></label>"
            : '<label>Modell-id<input id="model" placeholder="Modellens namn hos tjänsten" autocomplete="off" value="' +
              esc(model) +
              '"></label>') +
        (local ? btn("models", "Hitta installerade modeller", "link full") : "") +
        '<div class="messages">' +
        messages
          .filter((m) => m.id === s.id && m.provider === provider)
          .map((m) => "<b>" + esc(m.q) + "</b><p>" + esc(m.a) + "</p>")
          .join("") +
        "</div>" +
        btn(
          "prepare",
          talking ? "Väntar på svar …" : copy ? "Visa text att kopiera" : "Granska fråga",
          "primary",
        ) +
        (plan
          ? btn("signout", "Koppla från lokalt", "link full")
          : tabKey
            ? btn("dropkey", "Glöm nyckeln i fliken", "link full")
            : "") +
        "<p>" +
        (copy
          ? "Inga externa anrop."
          : local
            ? "Kontrollera att modellen verkligen kör lokalt."
            : plan
              ? "Använder din ChatGPT-plan."
              : "Eget API-konto. Anrop kan kosta pengar.") +
        " Du granskar mall och underlag före varje fråga.</p>") +
    '<div class="toolsLocal">' +
    btn("risk", icon("chart-spline") + " Testa ett kursfall", "link") +
    btn("compare", icon("columns-3") + " Jämför orderkostnader", "link") +
    "</div>"
  );
}
async function prepare() {
  if (talking) return;
  const x = selected(),
    copy = x.kind === "copy",
    requires = ["api", "custom"].includes(x.kind);
  const m = $("#model")?.value?.trim() || "";
  const input = { id: s.id, provider, model: m, question, preset, risk, sources };
  const r = await call("prepare", input);
  if (s.id !== input.id || provider !== input.provider) return;
  pendingAsk = { ...input, uid: r.uid };
  modal(
    copy ? "Underlag för valfri AI" : "Skicka till " + esc(x.label),
    (copy ? "" : pair("Mottagare", esc(x.host)) + pair("Modell", esc(m))) +
      "<p>Granska mallen, egna utdrag och eventuella övningsdata. Endast de Avanza-uppgifter och rubriker du själv lagt till i källfältet följer med. Inga portföljfiler eller tidigare frågor delas. Skriv aldrig in bankuppgifter.</p>" +
      '<textarea id="context" aria-label="Fråga och underlag" readonly>' +
      esc(r.text) +
      "</textarea>" +
      (requires
        ? "<p>Leverantören kan debitera ditt eget konto. Kontrollera pris och mottagare före varje anrop.</p>" +
          (tabKey
            ? "<p>Nyckeln i fliken används för den valda tjänsten.</p>"
            : "<label>Din API-nyckel" +
              (x.kind === "custom" ? " om den behövs" : "") +
              '<input type="password" id="apikey" autocomplete="off" maxlength="2048"></label><label class="remember"><input type="checkbox" id="remember"> Behåll i fliken tills jag byter tjänst</label>')
        : "") +
      (copy
        ? btn("copy", "Kopiera text", "primary")
        : btn("ask", "Skicka till " + esc(x.label), "primary")),
  );
}
function scenario(shock = -10) {
  const p = overview(d.accounts, d.t),
    a = p.allocation[0];
  const selectedValue = p.allocation.find((r) => r.id === s.id)?.value || 0;
  const impact = (v) => Math.sign(shock) * Math.round((v * Math.abs(shock)) / 100) || 0;
  modal(
    "Scenario · " + s.name,
    pair("Exponering över tre konton", kr(selectedValue)) +
      '<label>Antagen kursrörelse<select id="shock">' +
      [-30, -20, -10, -5, 5, 10, 20, 30]
        .map(
          (v) =>
            '<option value="' +
            v +
            '" ' +
            (v === shock ? "selected" : "") +
            ">" +
            pct(v) +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      tbl(
        ["Konto", "Värde i aktien", "Förändring"],
        d.accounts.map((account) => {
          const value =
            p.rows.find((r) => r.id === s.id && r.broker === account.broker)?.value || 0;
          return [account.broker, kr(value), amount(impact(value))];
        }),
      ) +
      pair("Samlad effekt", amount(impact(selectedValue))) +
      pair("Nytt portföljvärde", kr(p.total + impact(selectedValue))) +
      "<hr>" +
      pair("Största position", a ? a.id + " · " + num(a.pct) + " %" : "–") +
      pair("De tre största", num(p.allocation.slice(0, 3).reduce((v, x) => v + x.pct, 0)) + " %") +
      "<p>Alla övriga kurser hålls stilla. Värdena gäller övningskonton och uttrycks i kronor. Avrundning sker till hela ören.</p>",
  );
}
function lab(minutes = 120, capital = 1000000) {
  const { signal: a, hold: b, start, end } = compare(s.id, d.t, minutes, capital, d.accounts);
  const n = a.trades.length;
  modal(
    "Strategitest · " + s.name,
    "<p>Syntetiska kurser från " +
      time(start) +
      " till " +
      time(end) +
      '. Identiska avslut för alla avgiftsprofiler. Den dyraste profilen begränsar köpstorleken.</p><div class="twocol"><label>Testperiod<select id="labtime">' +
      [
        [30, "30 minuter"],
        [120, "2 timmar"],
        [480, "8 timmar"],
      ]
        .map(
          ([m, t]) =>
            '<option value="' +
            m +
            '" ' +
            (m === minutes ? "selected" : "") +
            ">" +
            t +
            "</option>",
        )
        .join("") +
      '</select></label><label>Kapital<select id="labcash"><option value="100000" ' +
      (capital === 100000 ? "selected" : "") +
      '>1 000 kr</option><option value="1000000" ' +
      (capital === 1000000 ? "selected" : "") +
      ">10 000 kr</option></select></label></div><h3>Två glidande medelvärden · " +
      n +
      " avslut</h3>" +
      pair("Brutto vid mittpris", amount(a.raw)) +
      pair("Spread och prisglidning", kr(a.spread + a.slip)) +
      tbl(
        ["Profil", "Courtage", "Netto", "Största fall", "Köp och behåll"],
        a.rows.map((r, i) => [
          r.broker,
          kr(r.totalFees),
          amount(r.cash - capital),
          kr(r.worst),
          amount(b.rows[i].cash - capital),
        ]),
      ) +
      "<p>För varje ny kurs jämförs de 5 och 20 föregående priserna. Högst 15 aktier och 20 avslut. Största fall mäts från högsta värde efter tänkt försäljning. Jämförelsen köper vid start och säljer vid slutet. Inget förluststopp gäller i testet.</p>" +
      (n
        ? "<details><summary>Granska alla avslut</summary>" +
          tbl(
            ["Tid", "Sida", "Antal", "Pris"],
            a.trades.map((r) => [time(r.at), r.side === "buy" ? "Köp" : "Sälj", r.qty, kr(r.avg)]),
          ) +
          "</details>"
        : empty("Inga avslut. Kontrollera kapital och antal.")) +
      "<p>Exempelavgifter, inga bankpriser. Resultaten säger inget om framtida avkastning.</p>" +
      btn("settings", "Ändra avgifter", "link"),
    true,
  );
}
function savingTable() {
  const initial = Number($("#initial").value),
    monthly = Number($("#monthly").value),
    years = Number($("#years").value);
  const out = $("#savingtable");
  if (
    ![initial, monthly].every((v) => Number.isSafeInteger(v) && v >= 0) ||
    initial > 10000000 ||
    monthly > 100000
  )
    return (out.textContent = "Ange belopp i hela kronor inom gränserna.");
  out.innerHTML =
    pair(
      "Insatt under " + years + " år",
      kr(saving(initial * 100, monthly * 100, years, 0).invested),
    ) +
    tbl(
      ["Årstakt", "Slutvärde", "Förändring"],
      [-10, 0, 7].map((rate) => {
        const r = saving(initial * 100, monthly * 100, years, rate);
        return [pct(rate), kr(r.value), amount(r.change)];
      }),
    );
}
function passDialog() {
  const p = d.pass;
  const report = (r) =>
    "<h3>" +
    r.id +
    " · " +
    r.broker +
    "</h3>" +
    pair(r.active ? "Pågår till " + time(r.ends) : r.reason, amount(r.value - r.capital)) +
    pair("Kassa / värde vid försäljning", kr(r.cash) + " / " + kr(r.value)) +
    pair("Kontroller / missade", r.samples + " / " + r.skipped) +
    pair("Förlustgräns / avslut", r.loss + " % / " + r.trades.length) +
    (r.trades.length
      ? tbl(
          ["Tid", "Sida", "Antal", "Kurs", "Avgift"],
          r.trades.map((t) => [
            time(t.at),
            t.side === "buy" ? "Köp" : "Sälj",
            t.qty,
            money(t.avg),
            kr(t.fee),
          ]),
        )
      : "");
  const sub =
    '<div class="seg auto">' +
    tabs("autotab", ["Dagspass", "Lång sikt"], savingMode ? 1 : 0) +
    "</div>";
  if (savingMode) {
    modal(
      "Automatik · Lång sikt",
      sub +
        '<p>Räkna på månadssparande med tre antaganden. Ett scenario med jämn utveckling, utan avgifter eller skatt. Alla belopp är fiktiva.</p><div class="twocol"><label>Startbelopp, kr<input type="number" id="initial" min="0" max="10000000" value="10000"></label><label>Per månad, kr<input type="number" id="monthly" min="0" max="100000" value="500"></label></div><label>Spartid i år<select id="years"><option>3</option><option selected>5</option><option>10</option><option>20</option></select></label><div id="savingtable"></div><p>Insättning vid månadens slut. Ingen prognos, stående överföring eller bankorder skapas.</p>' +
        btn("template:long", "Öppna långsiktsanalys för " + s.id, "primary"),
      true,
    );
    savingTable();
    return;
  }
  const l = profiles[risk];
  const selectProfiles =
    '<div class="seg presets">' +
    Object.entries(profiles)
      .map(([id, v]) => btn("riskprofile:" + id, v.label, risk === id ? "on" : ""))
      .join("") +
    "</div>";
  modal(
    "Automatik · Dagspass",
    sub +
      (p
        ? report(p) +
          pair("Profil", profiles[p.risk]?.label || "Eget pass") +
          btn("template:review", "Utvärdera passet i Analys", "link full")
        : "") +
      (p?.active
        ? btn("stop", "Stoppa och sälj i simuleringen", "primary negative") +
          btn("pass", "Uppdatera", "link full")
        : "<h3>Nytt övningspass · " +
          s.name +
          "</h3>" +
          selectProfiles +
          "<p>Servern jämför de senaste " +
          l.fast +
          " och " +
          l.slow +
          " tidigare övningskurserna var 15:e sekund. Den köper när det kortare snittet är högre och säljer annars. Ingen AI körs i bakgrunden.</p>" +
          pair("Högsta köp inkl. avgift", l.cap + " % av startkapitalet · " + l.maxShares + " st") +
          pair("Förlustgräns", l.stop + " %") +
          pair("Högst antal avslut", l.maxTrades) +
          '<div class="twocol"><label>Kassa<select id="capital"><option value="100000">1 000 kr</option><option value="1000000">10 000 kr</option></select></label><label>Tid<select id="duration"><option value="5">5 minuter</option><option value="30" selected>30 minuter</option><option value="510">8 tim 30 min</option></select></label></div><label>Exempelcourtage<select id="profile">' +
          options(brokers, brokers[broker]) +
          "</select></label><p>Fiktiva pengar. Passet börjar direkt. Det kan bli noll avslut om en aktie är för dyr. Ett kursgap kan ge större förlust än gränsen.</p>" +
          btn("start", "Starta simulering", "primary") +
          btn("template:trial", "Granska profilen i Analys", "link full")) +
      (d.hosted
        ? "<p>Du kan stänga fliken. Passet körs på din privata server så länge den är igång.</p>"
        : "<p>Du kan stänga fliken. Servern måste vara igång. På den här datorn upphör kontrollerna när datorn stängs av.</p>") +
      d.history
        .map(
          (r) =>
            "<details><summary>" +
            new Date(r.started).toLocaleString("sv-SE") +
            " · " +
            r.id +
            "</summary>" +
            report(r) +
            "</details>",
        )
        .join(""),
  );
}
function alerts() {
  modal(
    "Kurslarm · " + s.name,
    '<p>Ett larm per villkor. Servern kontrollerar övningskursen var 15:e sekund. Träffarna finns i journalen.</p><div class="twocol"><label>Riktning<select id="dir"><option value="up">Minst</option><option value="down">Högst</option></select></label><label>Kurs i kr<input id="alertprice" type="number" step=".01" value="' +
      (q().last / 100).toFixed(2) +
      '"></label></div>' +
      btn("alert", "Skapa larm", "primary") +
      d.alerts
        .map((a) =>
          pair(
            a.id + (a.dir === "up" ? " ≥ " : " ≤ ") + money(a.price),
            (a.hit ? "Träff " + time(a.hit) : "Väntar") +
              btn("remove:" + a.uid, icon("x"), "plain", "Ta bort"),
          ),
        )
        .join(""),
  );
}
function connections() {
  const info = ref?.book === s.book ? ref : null;
  modal(
    "Anslutningar",
    "<h3>Avanza MCP · separat läsprov</h3><p>Publik kurs för " +
      s.name +
      " via den lokala marknadsservern. Välj aktie i listan före uppslaget. Kräver tillstånd. Kursen används aldrig i simuleringen.</p>" +
      (d.linked
        ? btn("reference", reading ? "Hämtar …" : "Läs " + s.name + " hos Avanza", "outline")
        : window.seeberg
          ? "<p>Marknadsserver saknas. Ange hela sökvägen till din betrodda Avanza MCP-mapp i filen market-root.txt i terminalens datamapp och starta om appen. Mappen för Avanza MCP ska innehålla src/market.ts.</p>"
          : "<p>Marknadsserver saknas. Se installationsguiden.</p>") +
      (info
        ? pair(info.name + " · " + info.book, kr(info.last)) +
          pair("Status när kursen hämtades", info.status) +
          pair(
            "Köp / sälj",
            (info.bid ? money(info.bid) : "–") + " / " + (info.ask ? money(info.ask) : "–"),
          ) +
          "<p>Avanza · " +
          esc(info.via || "stock_analysis") +
          " · Senaste avslut " +
          new Date(info.timeOfLast).toLocaleString("sv-SE") +
          " · Hämtad " +
          time(info.retrieved) +
          ". Engångsbild, ingen löpande uppdatering.</p>"
        : "") +
      "<hr><h3>Avanza, Nordnet och Montrose</h3><p>Alla tre stöder lokala portföljbilder i gemensamt filformat. Bankkonton och order är frånkopplade.</p>" +
      btn("import", "Visa portföljfil", "link") +
      "<hr>" +
      pair("ChatGPT", d.ai?.connected ? "Ansluten" : "Frånkopplad") +
      btn("mode:1", "Öppna analyspanelen", "link") +
      '<p>Endast simulering körs i bakgrunden. Inga AI-anrop sker automatiskt.</p><a href="/produkt">Om Seeberg Terminal</a>',
  );
}
function importView() {
  const p = localData;
  modal(
    "Portföljfil · privat visning",
    '<p>Välj en sammanställd fil enligt <a href="/exempel.csv" download>CSV-mallen</a>. Ange en rad per mäklare och ISIN, hela aktier, samma datum och SEK. Filen stannar i fliken. Den används aldrig av chatten eller simulatorn.</p><input type="file" aria-label="Välj portföljfil" id="csv" accept=".csv">' +
      (p
        ? "<h3>" +
          p.date +
          " · " +
          p.rows.length +
          " rader → " +
          p.group.length +
          " instrument</h3>" +
          pair("Värde utan kassa", kr(p.total)) +
          pair("Orealiserat", amount(p.total - p.cost)) +
          tbl(
            ["Instrument", "Mäklare", "Antal", "Värde", "Vikt"],
            p.group.map((g) => [
              esc(g.name) + "<small>" + g.isin + "</small>",
              g.brokers.join(", "),
              g.qty,
              kr(g.value),
              num((100 * g.value) / p.total) + " %",
            ]),
          ) +
          btn("forget", "Glöm importerade rader", "link full")
        : "") +
      "<p>Direktanslutning till de tre bankkontona är avstängd. Stäng fliken eller välj Glöm för att rensa.</p>",
    true,
  );
}
const actions = {
  källor: "Nyheter och källor",
  risk: "Scenario",
  test: "Strategitest",
  djup: "Orderdjup",
  analys: "Välj AI",
  larm: "Kurslarm",
  pass: "Dagspass",
  innehav: "Exponering",
};
function search(value = "") {
  const words = value.toLocaleLowerCase("sv-SE").trim().split(/\s+/);
  const code = Object.hasOwn(actions, words.at(-1)) ? words.pop() : "";
  const term = words.join(" ");
  const choices =
    code && !term
      ? [s]
      : stocks.filter((x) => (x.name + " " + x.id + " " + x.sector).toLowerCase().includes(term));
  $("#hits").innerHTML =
    choices
      .map((x) =>
        btn(
          code ? "jump:" + x.i + "-" + code : "pick:" + x.i,
          badge(x.i) + x.name + "<small>" + x.id + (code ? " · " + actions[code] : "") + "</small>",
          "row",
        ),
      )
      .join("") || empty("Inga träffar.");
}
async function perform(a, u) {
  if (window.seeberg) {
    if (a === "research" || (a === "mode" && u === "1")) {
      dialog.close();
      return window.seeberg.go("analyse", s.book);
    }
    if (a === "ideas" || a === "board")
      return window.seeberg.go(a === "ideas" ? "journal" : "watch", s.book);
    if (a === "newIdea") return window.seeberg.go("idea", s.book, sources.trim());
  }
  const i = Number(u);
  switch (a) {
    case "close":
      dialog.close();
      return;
    case "theme":
      theme = theme === "light" ? "dark" : "light";
      document.documentElement.dataset.mode = theme;
      try {
        localStorage.setItem("seeberg.mode", theme);
      } catch {}
      break;
    case "home":
      home = true;
      dialog.close();
      focus = tab = filter = mode = 0;
      break;
    case "horizon":
      horizon = i;
      break;
    case "hide":
      hiddenAmounts = !hiddenAmounts;
      break;
    case "all":
      filter = 0;
      break;
    case "market":
      home = false;
      mode = 0;
      focus = 0;
      break;
    case "openexposure":
      home = false;
      mode = 0;
      focus = 2;
      break;
    case "research":
      home = false;
      mode = 1;
      break;
    case "pick":
      home = false;
      chooseStock(stocks[i]);
      dialog.close();
      limit = "";
      focus = 0;
      break;
    case "sort":
      watchSort = 1 - watchSort;
      break;
    case "account":
      filter = filter === i + 1 ? 0 : i + 1;
      tab = 0;
      break;
    case "span":
      span = i;
      break;
    case "view":
      focus = i;
      break;
    case "tab":
      tab = i;
      break;
    case "ma":
      ma = !ma;
      break;
    case "line":
      line = !line;
      break;
    case "side":
      side = i;
      break;
    case "mode":
      home = false;
      mode = i;
      dialog.close();
      break;
    case "search":
      modal(
        "Sök eller öppna en funktion",
        '<input aria-label="Sök på namn, kortnamn eller bransch" placeholder="Exempelvis Volvo B risk" id="query" autocomplete="off"><p>Skriv ett bolag eller kortnamn följt av risk, test, djup, analys, larm, pass eller innehav. Avsluta med Enter.</p><div id="hits"></div>',
      );
      search();
      $("#query").focus();
      return;
    case "board":
      window.open("/bevakning", "_blank", "noopener");
      return;
    case "ideas":
      window.open("/ideer", "_blank", "noopener");
      return;
    case "newIdea": {
      const from = { id: s.id, source: sources.trim() };
      const key = crypto.randomUUID();
      if (from.source) {
        const channel = new BroadcastChannel(key);
        channel.onmessage = ({ data }) => {
          if (data === "ready") {
            channel.postMessage(from);
            channel.close();
          }
        };
        setTimeout(() => channel.close(), 30000);
      }
      window.open("/ideer#ny." + s.book + (from.source ? "." + key : ""), "_blank", "noopener");
      return;
    }
    case "news":
      news.select(s, d.linked);
      return;
    case "evRead":
      return news.load();
    case "evUse":
      return news.use();
    case "connect":
      connections();
      return;
    case "reference":
      if (reading) return;
      ref = null;
      reading = true;
      connections();
      try {
        ref = await call("reference", { id: s.id });
      } finally {
        reading = false;
        if (dialog.open && $('[data-do="reference"]')) connections();
      }
      return;
    case "lab":
      lab();
      return;
    case "pass":
      savingMode = false;
      passDialog();
      return;
    case "import":
      importView();
      return;
    case "forget":
      localData = null;
      importView();
      return;
    case "alerts":
      alerts();
      return;
    case "start":
      await call("start", {
        broker: $("#profile").value,
        id: s.id,
        capital: +$("#capital").value,
        minutes: +$("#duration").value,
        loss: profiles[risk].stop,
        risk,
      });
      await refresh();
      passDialog();
      return;
    case "stop":
      await call("stop");
      await refresh();
      passDialog();
      return;
    case "alert":
      await call("alert", {
        id: s.id,
        dir: $("#dir").value,
        price: Math.round($("#alertprice").value * 100),
      });
      await refresh();
      alerts();
      return;
    case "remove":
      await call("remove", { uid: u });
      await refresh();
      alerts();
      return;
    case "settings":
      modal(
        "Exempelcourtage",
        "<p>Fiktiva kostnader för din simulering. De motsvarar inga utlovade prislistor. Avgiften är det högsta av minimibeloppet och procent av omsättningen. Pågående dagspass behåller sina inställningar.</p>" +
          d.accounts
            .map(
              (a, j) =>
                "<h3>" +
                a.broker +
                '</h3><div class="twocol"><label>Minimum i kr<input id="min' +
                j +
                '" type="number" step=".01" value="' +
                a.fees.min / 100 +
                '"></label><label>Procent<input id="bps' +
                j +
                '" type="number" step=".01" value="' +
                a.fees.bps / 100 +
                '"></label></div>' +
                btn("fee:" + j, "Spara för " + a.broker, "link"),
            )
            .join(""),
      );
      return;
    case "fee":
      await call("fees", {
        name: brokers[i],
        min: Math.round($("#min" + i).value * 100),
        bps: Math.round($("#bps" + i).value * 100),
      });
      toast("Avgiften uppdaterades.");
      await refresh();
      return;
    case "preview": {
      preview = await call("preview", ticket());
      const { o, e, reserve } = preview;
      modal(
        "Granska övningsorder",
        pair(o.broker, s.name) +
          pair(side ? "Sälj" : "Köp", o.qty + " st") +
          pair("Villkor", type ? "Limit " + kr(o.limit) : "Marknad") +
          (e.rest
            ? "<p>Väntar på hela antalet i högst 30 minuter. Inget delavslut.</p>"
            : e.legs.map((l) => pair(l.qty + " st", kr(l.price))).join("") +
              pair("Courtage", kr(e.fee)) +
              pair("Prisglidning ingår", kr(e.slip)) +
              pair("Nettobelopp", kr(e.net))) +
          (reserve && e.rest ? pair("Reservation", kr(reserve)) : "") +
          '<p id="ttl">Gäller till nästa kurs.</p>' +
          btn("confirm", "Bekräfta simulering", "primary"),
      );
      return;
    }
    case "confirm": {
      const r = await call("confirm", { uid: preview.uid });
      dialog.close();
      tab = r.waiting ? 1 : 2;
      toast(r.waiting ? "Ordern väntar på din limit." : "Simulerat avslut.");
      await refresh(true);
      return;
    }
    case "cancel":
      await call("cancel", { uid: u });
      await refresh();
      return;
    case "follow":
      $("#focus").scrollIntoView({ block: "start" });
      $("#focus button")?.focus({ preventScroll: true });
      return;
    case "risk":
      scenario();
      return;
    case "compare": {
      const o = ticket();
      if (!(o.qty > 0 && Number.isInteger(o.qty) && o.qty <= 1000))
        throw Error("Ange antal i orderfliken.");
      modal(
        "Kostnad för " + o.qty + " " + s.id,
        "<p>Samma fiktiva orderbok och hela antalet. Beräknat som " +
          (side ? "sälj" : "köp") +
          " till marknadspris, oberoende av kontots utrymme. Inställningarna är exempel.</p>" +
          tbl(
            ["Konto", "Courtage", "Halv spread", "Glidning", "Netto"],
            d.accounts.map((a) => {
              let e = estimate(q(), o.side, o.qty, null, a.fees);
              return [
                a.broker,
                ...(e.rest
                  ? ["–", "–", "–", "För litet djup"]
                  : [kr(e.fee), kr(e.spread), kr(e.slip), kr(e.net)]),
              ];
            }),
          ) +
          btn("settings", "Ändra avgifter", "link"),
        true,
      );
      return;
    }
    case "signin":
      if (window.seeberg) return window.seeberg.go("analyse", s.book);
      location.assign((await call("signin")).url);
      return;
    case "signout":
      await call("signout");
      messages = [];
      drafts.clear();
      sources = "";
      question = "";
      tabKey = "";
      model = "";
      await refresh();
      panel();
      return;
    case "jump": {
      home = false;
      const [n, code] = u.split("-");
      chooseStock(stocks[Number(n)]);
      focus = code === "djup" ? 1 : code === "innehav" ? 2 : 0;
      if (code === "analys" && window.seeberg) {
        dialog.close();
        return window.seeberg.go("analyse", s.book);
      }
      mode = code === "analys" ? 1 : 0;
      limit = "";
      dialog.close();
      draw();
      if (code === "källor") news.select(s, d.linked);
      if (code === "risk") scenario();
      if (code === "test") lab();
      if (code === "larm") alerts();
      if (code === "pass") passDialog();
      if (innerWidth < 760 && !dialog.open) $(mode ? "#side" : "#focus").scrollIntoView();
      return;
    }
    case "dropkey":
      tabKey = "";
      panel();
      return;
    case "inspectprompt": {
      const r = await call("prepare", {
        id: s.id,
        provider: "copy",
        preset,
        risk,
        question,
        sources,
        style: provider,
      });
      modal(
        templates[preset][0],
        '<p>Förhandsvisning. Ingen modell anropas.</p><textarea id="context" aria-label="Analysmall och underlag" readonly>' +
          esc(r.text) +
          "</textarea>" +
          btn("copy", "Kopiera text", "primary"),
        true,
      );
      return;
    }
    case "autotab":
      savingMode = i === 1;
      passDialog();
      return;
    case "riskprofile": {
      const a = $("#capital").value,
        b = $("#duration").value,
        c = $("#profile").value;
      risk = u;
      passDialog();
      $("#capital").value = a;
      $("#duration").value = b;
      $("#profile").value = c;
      dialog.querySelector('[data-do="riskprofile:' + risk + '"]').focus();
      return;
    }
    case "template": {
      home = false;
      if (u === "review" && d.pass) {
        chooseStock(getStock(d.pass.id));
        risk = d.pass.risk || "balanced";
      }
      if (window.seeberg) {
        dialog.close();
        return window.seeberg.go("analyse", s.book, "", u);
      }
      preset = u;
      mode = 1;
      dialog.close();
      draw();
      $("#side").scrollIntoView({ block: innerWidth < 760 ? "start" : "nearest" });
      return;
    }
    case "models": {
      const current = provider;
      const models = await call("models", { provider });
      if (provider === current) {
        available = models.map((x) => ({ slug: x, label: x }));
        model = models[0];
        panel();
      }
      return;
    }
    case "prepare":
      await prepare();
      return;
    case "copy": {
      const box = $("#context");
      try {
        await navigator.clipboard.writeText(box.value);
        dialog.close();
        toast("Texten är kopierad.");
      } catch {
        box.select();
        toast("Markera och kopiera texten manuellt.");
      }
      return;
    }
    case "ask": {
      if (talking || !pendingAsk) return;
      const p = pendingAsk,
        key = $("#apikey")?.value?.trim() || tabKey;
      if (selected().kind === "api" && !key) throw Error("Ange en egen nyckel.");
      if ($("#remember")?.checked) tabKey = key;
      pendingAsk = null;
      talking = true;
      dialog.close();
      panel();
      try {
        const r = await call("ask", { uid: p.uid, key });
        messages = [
          {
            provider: p.provider,
            id: p.id,
            q: p.model + " · " + (p.question || templates[p.preset][0]),
            a: r.answer,
          },
          ...messages,
        ].slice(0, 12);
        if (s.id === p.id && question === p.question) question = "";
        else if (s.id !== p.id && drafts.get(p.id)?.question === p.question)
          drafts.get(p.id).question = "";
      } finally {
        talking = false;
        panel();
      }
      return;
    }
    default:
      return;
  }
  draw();
  if (a === "pick" && innerWidth <= 1040)
    $(".chosen")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (a === "home" || a === "market" || a === "research" || a === "pick" || a === "openexposure")
    window.scrollTo(0, 0);
  if (innerWidth < 760 && a === "research") $("#side").scrollIntoView();
  if (innerWidth < 760 && (a === "pick" || a === "openexposure"))
    $(mode ? "#side" : "#focus").scrollIntoView();
  if (a === "mode")
    $(mode ? "#side" : "#focus").scrollIntoView({ block: innerWidth < 760 ? "start" : "nearest" });
  if (!home && innerWidth < 760 && a === "account") $("#bottom").scrollIntoView();
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-do]");
  if (!b || !d) return;
  const [a, u] = b.dataset.do.split(":");
  if (busy && !["close", "home", "mode", "tab", "pick", "view", "span", "ma", "line"].includes(a))
    return;
  const lock = [
    "confirm",
    "preview",
    "start",
    "stop",
    "alert",
    "cancel",
    "signin",
    "fee",
    "prepare",
    "ask",
  ].includes(a);
  if (lock) busy = true;
  try {
    await perform(a, u);
  } catch (e) {
    if (a === "confirm") dialog.close();
    toast(e.message);
  } finally {
    if (lock) busy = false;
  }
});
dialog.addEventListener("close", () => {
  if (dialog.open) return;
  desktopPanel = undefined;
  reportSection();
  if ($("#toast")) document.body.append($("#toast"));
  dialog.innerHTML = "";
});
document.oninput = (e) => {
  const x = e.target;
  if (x.id === "qty") {
    qty = x.value;
    quote();
  }
  if (x.id === "limit") {
    limit = x.value;
    quote();
  }
  if (x.id === "query") search(x.value);
  if (x.id === "sources") {
    sources = x.value;
    const idea = $('#side [data-do="newIdea"]');
    if (idea)
      idea.innerHTML =
        icon("notebook-pen") +
        (sources.trim() ? " Ta med underlag till ny idé ↗" : " Skriv ned en idé ↗");
    const newsButton = $('#side [data-do="news"]');
    if (newsButton)
      newsButton.innerHTML =
        icon("newspaper") + " Nyheter och källor" + (sources.trim() ? " · Underlag valt" : "");
  }
  if (x.id === "question") question = x.value;
  if (x.id === "model") model = x.value;
};
document.onchange = async (e) => {
  const x = e.target;
  if (x.id === "preset") {
    preset = x.value;
    panel();
    $("#preset").focus({ preventScroll: true });
  }
  if (x.id === "researchrisk") risk = x.value;
  if (["initial", "monthly", "years"].includes(x.id)) savingTable();
  if (x.id === "labtime" || x.id === "labcash") lab(+$("#labtime").value, +$("#labcash").value);
  if (x.id === "broker") {
    broker = x.selectedIndex;
    panel();
  }
  if (x.id === "filter") {
    filter = x.selectedIndex;
    draw(false);
  }
  if (x.id === "type") {
    type = x.selectedIndex;
    limit = String(q().last / 100);
    panel();
  }
  if (x.id === "model") model = x.value;
  if (x.id === "provider") {
    tabKey = "";
    provider = x.value;
    model = "";
    available = [];
    panel();
  }
  if (x.id === "shock") {
    scenario(+x.value);
    $("#shock").focus();
  }
  if (x.id === "csv" && x.files[0]) {
    try {
      if (x.files[0].size > 100000) throw Error("Filen får vara högst 100 kB.");
      localData = imported(await x.files[0].text());
      importView();
    } catch (err) {
      x.insertAdjacentHTML("afterend", '<p class="down">' + esc(err.message) + "</p>");
    }
  }
};
document.onkeydown = (e) => {
  if (!d) return;
  if (!dialog.open && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    perform("search");
    return;
  }
  if (e.target.id === "query" && e.key === "Enter") {
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat && !e.isComposing) $("#hits button")?.click();
    return;
  }
  if (
    dialog.open ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)
  )
    return;
  if (home && /^[1-3]$/.test(e.key)) {
    perform("horizon", Number(e.key) - 1);
    return;
  }
  if (e.key === "j" || e.key === "k")
    perform("pick", (s.i + (e.key === "j" ? 1 : -1) + stocks.length) % stocks.length);
  if (/^[1-4]$/.test(e.key)) perform("span", Number(e.key) - 1);
};
const excerptRoute = location.hash.match(/^#utdrag\.(\d{1,8})\.([0-9a-f-]{36})$/);
const paperStock = stocks.find((t) => t.book === excerptRoute?.[1]);
const requestedStock = stocks.find((t) => location.hash === "#kallor-" + t.book);
if (location.hash) {
  const analysisStock = stocks.find((t) => location.hash === "#analys-" + t.book);
  if (analysisStock) chooseStock(analysisStock);
  if (requestedStock) chooseStock(requestedStock);
  if (paperStock) chooseStock(paperStock);
  home = false;
  mode = 1;
  if (location.hash === "#failed") toast("Inloggningen avbröts eller saknar behörighet.");
  history.replaceState(null, "", "/");
}
await refresh(true);
if (requestedStock && d && !d.hosted) news.select(requestedStock, d.linked);
if (paperStock && d && !d.hosted) {
  const channel = new BroadcastChannel(excerptRoute[2]);
  channel.onmessage = ({ data }) => {
    channel.close();
    if (
      s === paperStock &&
      data?.id === s.id &&
      typeof data.source === "string" &&
      data.source.length <= 3500 &&
      !sources &&
      !question
    ) {
      sources = data.source;
      preset = "earnings";
      draw();
      toast("Underlag från Bevakning. Kontrollera utdragen före analys.");
    }
  };
  channel.postMessage("ready");
  setTimeout(() => channel.close(), 15000);
}
setInterval(() => {
  if (!window.seeberg?.hidden()) refresh();
}, 1600);
if (window.seeberg)
  window.addEventListener("seeberg-theme", () => {
    theme = document.documentElement.dataset.mode;
    newFrame();
  });
window.seeberg?.ready(async ({ tool, book }) => {
  if (dialog.open) {
    if (tool !== "resume") window.seeberg.notify("Stäng den öppna dialogen i simulatorn först.");
    reportSection();
    return;
  }
  if (d) await refresh();
  if (!d) return;
  const company = stocks.find((t) => t.book === book);
  if (company && ["home", "sources", "trade", "connect"].includes(tool)) {
    chooseStock(company);
    if (!home && tool !== "trade") draw(false);
  }
  if (tool === "resume" && !home) window.seeberg.go("focus", s.book);
  newFrame();
  if (tool === "sources") news.select(s, d.linked);
  if (tool === "trade") await perform("market");
  if (tool === "home") await perform("home");
  if (tool === "lab" || tool === "pass") await perform(tool);
  if (tool === "connect") connections();
  desktopPanel =
    dialog.open && ["lab", "pass", "connect", "sources"].includes(tool) ? tool : undefined;
  reportSection();
});
