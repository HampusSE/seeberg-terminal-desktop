import { check } from "./simulation.mjs";
import { stockholm } from "./public/decision.mjs";
import { surprise, insider } from "./public/events.mjs";
import { bounded } from "./archive.mjs";

const registry = [
  ["INVE B", "549300VEBQPHRZBKUX38"],
  ["VOLV B", "549300HGV012CNC8JD22"],
  ["ATCO A", "213800T8PC8Q4FYJZR07"],
  ["SEB A", "F3JS33DEI6XQ4ZBPTN86"],
  ["ERIC B", "549300W9JLPW15XIFM52"],
  ["SAAB B", "549300ZHO4JCQQI13M69"],
  ["HM B", "529900O5RR7R39FRDM42"],
  ["EVO", "549300SUH6ZR1RF6TA88"],
  ["SAND", "5299008ZUAXN43LVZF54"],
  ["AZN", "PY6ZZQWO2IZFZC3IOL08"],
];
export const source =
  "https://www.fi.se/sv/vara-register/fis-marknadsregister/blankning/register/?navigation=open";
const valid = (d) =>
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().slice(0, 10) === d;
export function shorts(html, at) {
  const day = html.match(/Aktuella positioner (\d{4}-\d\d-\d\d)/)?.[1];
  const stamp = html.match(/Listan uppdaterades:\s*(\d{4}-\d\d-\d\d \d\d:\d\d)/)?.[1];
  const now = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm",
    dateStyle: "short",
    timeStyle: "short",
  }).format(at);
  check(
    valid(day) &&
      stamp?.startsWith(day + " ") &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(stamp.slice(-5)) &&
      stamp <= now &&
      html.includes("Summa blankning"),
    "FI:s uppdateringstid eller rubrik kan inte verifieras.",
  );
  const found = new Map();
  for (const match of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cols = [...match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
      m[1].replace(/<[^>]*>/g, "").trim(),
    );
    const [, lei, date, pct] = cols;
    if (!registry.some((v) => v[1] === lei)) continue;
    check(
      !found.has(lei) &&
        cols.length === 4 &&
        match[1].includes("Emittent?id=" + lei) &&
        valid(date) &&
        date <= day &&
        /^\d{1,3}(,\d+)?$/.test(pct) &&
        Number(pct.replace(",", ".")) <= 100,
      "Oklar rad i FI:s register.",
    );
    found.set(lei, { date, pct: Number(pct.replace(",", ".")) });
  }
  check(found.size > 0, "Inga kända bolag i blankningsregistret.");
  return {
    stamp,
    at,
    rows: registry.map(([id, lei]) => ({
      id,
      lei,
      ...(found.get(lei) ?? { date: null, pct: null }),
    })),
  };
}
export const issuers = [
  ["VOLV B", "Volvo, AB", "SE0000115446"],
  ["ATCO A", "Atlas Copco", "SE0017486889"],
  ["SEB A", "Skandinaviska Enskilda Banken", "SE0000148884"],
  ["INVE B", "Investor AB", "SE0015811963"],
  ["ERIC B", "Ericsson", "SE0000108656"],
  ["SAAB B", "Saab AB", "SE0021921269"],
  ["HM B", "Hennes & Mauritz", "SE0000106270"],
  ["EVO", "Evolution AB", "SE0012673267"],
  ["SAND", "Sandvik AB", "SE0000667891"],
  ["AZN", "AstraZeneca", "GB0009895292"],
];
const decode = (s) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d{1,5});/g, (_, n) => String.fromCharCode(Number(n)))
    .replaceAll("&nbsp;", " ")
    .trim();
export function parsePage(t, isin, cut) {
  const all = [...t.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => m[1]);
  const header = all.find((h) => h.includes("Publiceringsdatum") && h.includes("ISIN"));
  check(header, "Okända kolumner hos FI.");
  const cols = [...header.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map((m) => decode(m[1]));
  check(
    cols.length === 16 &&
      cols[8] === "ISIN" &&
      cols[10] === "Volym" &&
      cols[5] === "Karaktär" &&
      cols[9] === "Transaktionsdatum" &&
      cols[14] === "Status",
    "Kontrollera FI:s kolumner.",
  );
  const ids = new Set(),
    rows = [];
  for (const raw of all) {
    const td = [...raw.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (td.length !== 16 || decode(td[8]) !== isin) continue;
    const id = td[15].match(/\/Index\/([A-Z0-9]{7,16}-\d+)\?/)?.[1];
    check(id, "Anmälnings-id saknas.");
    ids.add(id);
    rows.push(td.map((v, i) => ([2, 3, 4].includes(i) ? "" : i === 15 ? id : decode(v))));
  }
  if (!rows.length)
    return { rows: 0, groups: [], ids: [], ignored: 0, used: 0, uncertain: 0, later: 0 };
  return {
    ...insider(
      [cols, ...rows]
        .map((row) => row.map((v) => '"' + v.replaceAll('"', '""') + '"').join(";"))
        .join("\n"),
      cut,
    ),
    ids: [...ids],
  };
}
export function filings(db, request = fetch) {
  db.exec("CREATE TABLE IF NOT EXISTS shorts (stamp TEXT PRIMARY KEY, body TEXT NOT NULL)");
  let current = null,
    next = 0;
  function view() {
    const [a, b] = db
      .prepare("SELECT body FROM shorts ORDER BY stamp DESC LIMIT 2")
      .all()
      .map((row) => JSON.parse(row.body));
    if (!a) return null;
    return {
      source,
      stamp: a.stamp,
      at: a.at,
      prior: b?.stamp,
      rows: a.rows.map((r) => {
        const prev = b?.rows.find((x) => x.lei === r.lei)?.pct;
        return { ...r, change: prev != null && r.pct != null ? r.pct - prev : null };
      }),
    };
  }
  async function collect() {
    const response = await request(source, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    check(response.ok, "FI svarade inte.");
    const a = shorts((await bounded(response, 1000000)).toString("utf8"), Date.now());
    const prev = view();
    check(!prev || prev.stamp <= a.stamp, "FI returnerade äldre uppgifter.");
    if (prev?.stamp === a.stamp)
      check(
        prev.rows.every((r, i) => r.pct === a.rows[i].pct && r.date === a.rows[i].date),
        "Olika värden med samma tidsstämpel.",
      );
    db.prepare("INSERT OR IGNORE INTO shorts VALUES(?,?)").run(a.stamp, JSON.stringify(a));
    return view();
  }
  function refresh() {
    if (current) return current;
    if (Date.now() < next) {
      check(view(), "Vänta en minut efter förra försöket.");
      return view();
    }
    next = Date.now() + 60000;
    current = collect().finally(() => {
      current = null;
    });
    return current;
  }
  const cache = new Map();
  let until = 0;
  async function page(id) {
    const issuer = issuers.find((row) => row[0] === id);
    check(issuer, "Okänt bolag.");
    const now = Date.now(),
      saved = cache.get(id);
    if (saved && saved.at + 60000 > now) return saved;
    check(until <= now, "Vänta några sekunder mellan uppslagen.");
    until = now + 5000;
    const url =
      "https://marknadssok.fi.se/Publiceringsklient/sv-SE/Search/Search?" +
      new URLSearchParams({
        Page: "1",
        SearchFunctionType: "Insyn",
        Utgivare: issuer[1],
        button: "search",
      });
    const response = await request(url, { redirect: "error", signal: AbortSignal.timeout(16000) });
    check(response.ok, "FI:s insynsregister svarade inte.");
    const result = {
      id,
      isin: issuer[2],
      url,
      at: now,
      ...parsePage((await bounded(response, 1200000)).toString("utf8"), issuer[2], stockholm(now)),
    };
    cache.set(id, result);
    return result;
  }
  return { refresh, view, page };
}
const cases = [
  [
    "VOLV B",
    "Justerat rörelseresultat",
    "Bloomberg",
    "2026-10-21",
    14703,
    "2026-10-23",
    14693,
    "https://www.placera.se/telegram/volvo-volvo-vantas-redovisa-14-703-miljoner-kronor-i-justerat-rorelseresultat-bloomberg-20261021",
    "https://www.volvogroup.com/en/news-and-media/news/2026/oct/volvo-group--the-third-quarter-2026.html",
  ],
  [
    "SAND",
    "Justerad EBITA",
    "FactSet",
    "2026-10-20",
    8265,
    "2026-10-22",
    8477,
    "https://www.placera.se/telegram/sandvik-sandvik-vantas-redovisa-8-265-miljoner-kronor-i-justerat-ebita-factset-20261020",
    "https://www.home.sandvik/se/nyheter-och-media/nyheter/2026/10/del%C3%A5rsrapport-tredje-kvartalet-2026/",
  ],
];
export function events(rows, at) {
  return cases
    .filter((c) => c[5] < stockholm(at))
    .map(([id, metric, provider, before, forecast, day, result, estimateUrl, reportUrl]) => {
      const meta = { id, metric, period: "2026 Q3", unit: "Mkr" };
      const estimate = { ...meta, day: before, value: forecast },
        actual = { ...meta, day, value: result };
      const bars = rows.find((r) => r.id === id)?.bars ?? [],
        i = bars.findIndex((b) => b.date === day);
      const reaction = i > 0 ? 100 * (bars[i].close / bars[i - 1].close - 1) : null;
      return {
        ...meta,
        provider,
        before,
        forecast,
        day,
        result,
        estimateUrl,
        reportUrl,
        ...surprise(estimate, actual),
        reaction,
      };
    });
}
