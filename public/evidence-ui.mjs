import {
  companies,
  directories,
  strategies,
  appendEvidence,
  storyText,
  caseText,
  studies,
  studyText,
} from "./guide.mjs";
import { stocks } from "./market.mjs";

const number = (n, d = 2) =>
  n.toLocaleString("sv-SE", { minimumFractionDigits: d, maximumFractionDigits: d });
const percent = (n) => number(n) + " %";
const stamp = (n) =>
  new Date(n).toLocaleString("sv-SE", {
    timeZone: "Europe/Stockholm",
    dateStyle: "short",
    timeStyle: "short",
  });

export function newsroom({ dialog, modal, call, esc, btn, openAnalysis }) {
  const archive = new Map();
  let globalNews = null,
    stock,
    horizon = "catalyst",
    loading = false,
    failed = false;
  const details = new Map(),
    transferred = new Map();
  const link = (url, title) =>
    '<a target="_blank" rel="noopener noreferrer" href="' + esc(url) + '">' + esc(title) + " ↗</a>";
  const checkbox = (id, label) =>
    '<label class="ev-check"><input type="checkbox" value="' +
    esc(id) +
    '" ' +
    (details.get(stock.id)?.has(id) ? "checked" : "") +
    "><span>" +
    label +
    "</span></label>";
  const stat = (label, value) =>
    "<div><small>" + label + "</small><strong>" + value + "</strong></div>";
  const rows = new Map();
  const status = (q) => {
    const h = q.history,
      nav = q.nav,
      r = q.ratios,
      metrics = [];
    const ratio = (key, label, pct = false) => {
      if (Number.isFinite(r[key]))
        metrics.push(label + " " + (pct ? percent(100 * r[key]) : number(r[key])));
    };
    if (stock.id === "INVE B") {
      if (nav)
        metrics.push(
          (nav.discount >= 0 ? "Substansrabatt " : "Substanspremie ") +
            percent(Math.abs(nav.discount)) +
            " vid beräknat substansvärde " +
            number(nav.nav) +
            " kr den " +
            nav.date,
        );
      else metrics.push("Matchande substansvärde saknas");
    } else if (stock.sector === "Bank") {
      ratio("priceBookRatio", "P/B");
      ratio("returnOnEquity", "Avkastning på eget kapital", true);
    } else {
      ratio("priceEarningsRatio", "P/E");
      ratio("returnOnCapitalEmployed", "Avkastning på sysselsatt kapital", true);
      ratio("netDebtEbitdaRatio", "Nettoskuld/EBITDA");
    }
    const stats = (a) =>
      a.count
        ? a.positive +
          " av " +
          a.count +
          " positiva (" +
          percent((a.positive * 100) / a.count) +
          "), snitt " +
          percent(a.mean)
        : "för få observationer";
    rows.set("case", caseText(q));
    return (
      '<div class="ev-metrics">' +
      stat("Senaste avslut", number(q.last) + " kr") +
      stat("5 dagssteg", h ? percent(h.five) : "Saknas") +
      stat("20 dagssteg", h ? percent(h.twenty) : "Saknas") +
      stat("Spread vid hämtning", q.spread ? number(q.spread.bps) + " bp" : "Ej styrkt") +
      "</div>" +
      "<p>" +
      esc(q.status) +
      " · Avslut " +
      stamp(q.at) +
      " · Hämtad " +
      stamp(q.retrieved) +
      " · " +
      link(q.url, "Avanza") +
      "</p>" +
      (h
        ? "<p>Förändringarna räknas till och med " + h.through + ". Dagens kurs ingår inte.</p>"
        : "") +
      (metrics.length
        ? "<p>" +
          metrics.join(" · ") +
          (stock.id === "INVE B" ? "" : ". Verifiera perioden i rapporten.") +
          "</p>"
        : "") +
      (h
        ? "<details><summary>Hur ofta steg kursen under följande fem dagssteg?</summary><p>Efter en " +
          (h.twenty > 0 ? "uppgång" : h.twenty < 0 ? "nedgång" : "oförändrad kurs") +
          " över 20 steg, samma riktning som senast, var " +
          stats(h.match) +
          ". För alla jämförbara perioder var " +
          stats(h.base) +
          ".</p><p>" +
          h.first +
          " – " +
          h.through +
          " · " +
          h.observations +
          " dagskurser före idag. Vi mäter kursförändringen från start till slut, var femte observation efter de första 20. Utdelningsjusteringar, luckor och avgifter är inte kontrollerade. Historiken ger ingen sannolikhet för nästa vecka.</p></details>"
        : "<p>Tillförlitlig dagsserie saknas.</p>") +
      checkbox("case", "Ta med mätvärden och klockslag i underlaget")
    );
  };
  function group(g, key, title, when) {
    if (!g || g.unavailable)
      return (
        '<section class="ev-group"><h3>' +
        esc(title) +
        "</h3><p>Uppgifter saknas. Öppna originalkällan för att kontrollera.</p></section>"
      );
    return (
      '<section class="ev-group"><h3>' +
      esc(title) +
      " <small>" +
      g.stories.length +
      " rubriker</small></h3>" +
      "<small>Hämtat " +
      stamp(when) +
      " · " +
      g.input +
      " rader · " +
      g.duplicates +
      " dubbletter · " +
      g.rejected +
      " bortvalda</small>" +
      g.stories
        .map((r, i) => {
          const id = key + "-" + r.id;
          rows.set(id, storyText(r, when));
          const label =
            "<small>" +
            esc(r.publisher) +
            " · " +
            stamp(r.at) +
            (r.updated > r.at ? " · ändrad " + stamp(r.updated) : "") +
            "</small>" +
            esc(r.title);
          return (
            (i === 3
              ? "<details><summary>Visa ytterligare " + (g.stories.length - 3) + "</summary>"
              : "") +
            '<div class="ev-row">' +
            checkbox(id, label) +
            (r.url ? link(r.url, "Läs") : "<small>Länk saknas</small>") +
            "</div>"
          );
        })
        .join("") +
      (g.stories.length > 3 ? "</details>" : "") +
      "</section>"
    );
  }
  function study() {
    const example = studies[stock.id];
    if (!example) return "";
    return (
      '<details class="ev-study"><summary>Källprov · ' +
      esc(example.title) +
      "</summary>" +
      "<p>Historiskt exempel från oktober 2026. Välj enbart de två källorna i provet för att öppna Rapportgranskning.</p>" +
      example.records
        .map((record, i) => {
          const id = "study-" + i;
          rows.set(id, studyText(record));
          return (
            '<div class="ev-row">' +
            checkbox(id, "<small>" + esc(record[0]) + "</small>" + esc(record[2])) +
            link(record[1], "Läs") +
            "</div>"
          );
        })
        .join("") +
      "<details><summary>Visa kontrollen</summary><p>" +
      esc(example.note) +
      "</p></details></details>"
    );
  }
  function show() {
    const c = companies[stock.id],
      box = archive.get(stock.id),
      q = box?.data;
    rows.clear();
    const counts = details.get(stock.id) ?? new Set();
    details.set(stock.id, counts);
    const options = (values, current) =>
      Object.entries(values)
        .map(
          ([v, k]) =>
            '<option value="' +
            esc(v) +
            '" ' +
            (current === v ? "selected" : "") +
            ">" +
            esc(k) +
            "</option>",
        )
        .join("");
    const button = (act, txt, cls) =>
      btn(act, txt, cls).replace("<button ", loading ? "<button disabled " : "<button ");
    modal(
      "Källor och nyheter",
      '<div class="ev"><div class="ev-tools"><label>Bolag<select id="ev-stock">' +
        options(Object.fromEntries(stocks.map((s) => [s.id, s.name])), stock.id) +
        "</select></label>" +
        '<label>Horisont<select id="ev-horizon">' +
        options(strategies, horizon) +
        "</select></label>" +
        button("evRead", loading ? "Hämtar …" : "Hämta underlag", "primary") +
        "</div>" +
        '<p class="ev-note">' +
        (box?.error ? esc(box.error) : "") +
        (failed ? " Omvärldsflödena svarade inte." : "") +
        "</p>" +
        '<section class="ev-intro"><div class="ev-kicker">' +
        esc(stock.id) +
        " · " +
        esc(stock.sector) +
        "</div><h3>" +
        esc(stock.name) +
        "</h3><p>" +
        esc(c.lens) +
        "</p>" +
        link(c.reports, "Bolagets rapporter") +
        " · " +
        link("https://www.avanza.se/aktier/om-aktien.html/" + stock.book, "Aktien hos Avanza") +
        "</section>" +
        study() +
        (q
          ? status(q)
          : "<p>" +
            (box?.linked
              ? "En hämtning läser bolaget via Avanza MCP samt tre offentliga flöden."
              : "Anslut Avanza MCP lokalt för bolagsdata. Omvärldsflöden går att läsa separat.") +
            " Uppgifterna hålls åtskilda från simulatorn.</p>") +
        '<div class="ev-dir">' +
        Object.entries(directories)
          .map(([name, url]) => link(url, name))
          .join("") +
        "</div>" +
        "<p>Nya val ersätter tidigare val för bolaget i Analys. Egna anteckningar ligger kvar. Öppna originalen och lägg till egna utdrag i Analys. Alla tider visas i Stockholmstid. Ingen artikeltext hämtas.</p>" +
        (q
          ? group(q.news, "stock", "Via Avanza · " + stock.name, q.observed) +
            (q.rejectedNews
              ? "<p>" + q.rejectedNews + " poster kunde inte läsas i källan.</p>"
              : "")
          : "") +
        (globalNews
          ? '<h3 class="ev-macro">Omvärld</h3><p>Makroflödena är gemensamma för alla aktier. Kontrollera själv kopplingen till bolaget.</p>' +
            globalNews.groups.map((g) => group(g, g.key, g.publisher, g.fetched)).join("")
          : "") +
        '<div class="ev-footer"><small id="ev-count" aria-live="polite"></small>' +
        button("evUse", "Öppna i Analys", "primary") +
        "</div></div>",
      true,
    );
    dialog.classList.add("source-panel");
    update();
  }
  function update() {
    dialog.querySelector("#ev-count").textContent =
      details.get(stock.id).size + " valda · Inget skickas till AI";
  }
  function select(s, linked) {
    stock = s;
    if (!archive.has(s.id)) archive.set(s.id, { linked });
    show();
    dialog.scrollTop = 0;
  }
  dialog.addEventListener("change", (e) => {
    if (!dialog.querySelector(".ev")) return;
    if (e.target.id === "ev-stock")
      select(
        stocks.find((s) => s.id === e.target.value),
        archive.get(stock.id).linked,
      );
    if (e.target.id === "ev-horizon") horizon = e.target.value;
    if (e.target.matches(".ev-check input")) {
      const set = details.get(stock.id);
      if (e.target.checked) set.add(e.target.value);
      else set.delete(e.target.value);
      update();
    }
  });
  async function load() {
    if (loading) return;
    const target = stock.id,
      box = archive.get(target);
    loading = true;
    failed = false;
    box.error = "";
    show();
    try {
      const [news, report] = await Promise.allSettled([
        call("news"),
        box.linked ? call("research", { id: target }) : null,
      ]);
      globalNews = news.value ?? null;
      failed = !globalNews;
      box.data = report.value ?? null;
      if (report.status === "rejected") box.error = report.reason.message;
      // Ersatta rader får aldrig ärva gamla kryss.
      for (const [id, set] of details)
        for (const key of set)
          if (
            !key.startsWith("study-") &&
            (id === target || !(key === "case" || key.startsWith("stock-")))
          )
            set.delete(key);
    } finally {
      loading = false;
      if (dialog.open && dialog.querySelector(".ev")) show();
    }
  }
  return {
    select,
    load,
    use() {
      if (loading) return;
      const picked = [...details.get(stock.id)].map((k) => rows.get(k)).filter(Boolean);
      const onlyStudy =
        picked.length === 2 && [...details.get(stock.id)].every((key) => key.startsWith("study-"));
      openAnalysis(stock, onlyStudy ? "earnings" : horizon, (old) =>
        appendEvidence(old, picked, transferred.get(stock.id)),
      );
      transferred.set(stock.id, picked);
    },
  };
}
