import { check } from "./simulation.mjs";
import { cleanText, collect, safeLink } from "./sources.mjs";
const formatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const day = (t) => formatter.format(t);
const price = (x) => Number.isFinite(x) && x > 0 && x <= 100_000_000;
const stamp = (t) => Number.isSafeInteger(t) && t > 100000000000 && t <= 8640000000000000;
const change = (a, b) => 100 * (a / b - 1);

// Ett historiskt jämförelsetal. Samma startdagar för villkoret och referensen.
// Använd bara tidigare handelsdagar. Dagens sista stapel kan fortfarande vara öppen.
export function dailyBars(daily, cut) {
  if (!Array.isArray(daily) || !daily.length || daily.length > 2000) return null;
  let previous = "";
  const bars = [];
  for (const bar of daily) {
    if (!stamp(bar?.timestamp) || !price(bar.close) || bar.timestamp > cut) return null;
    const date = day(bar.timestamp);
    if (date <= previous) return null;
    previous = date;
    if (date < day(cut)) bars.push({ date, close: bar.close });
  }
  return bars;
}
export function historyReview(daily, cut) {
  const bars = dailyBars(daily, cut);
  if (!bars || bars.length < 21) return null;
  const last = bars.at(-1),
    trailing = bars.slice(-21);
  const five = change(last.close, bars.at(-6).close),
    twenty = change(last.close, bars.at(-21).close);
  const similar = [],
    all = [];
  // Börja på ett fast index. Separata femstegsutfall får dela gränskurs.
  for (let i = 20; i + 5 < bars.length; i += 5) {
    const from = bars[i].close,
      after = change(bars[i + 5].close, from);
    all.push(after);
    if (Math.sign(change(from, bars[i - 20].close)) === Math.sign(twenty)) similar.push(after);
  }
  const stats = (a) => ({
    count: a.length,
    positive: a.filter((v) => v > 0).length,
    mean: a.length ? a.reduce((x, y) => x + y, 0) / a.length : null,
  });
  return {
    first: bars[0].date,
    through: last.date,
    observations: bars.length,
    five,
    twenty,
    fromHigh: change(last.close, Math.max(...trailing.map((b) => b.close))),
    base: stats(all),
    match: stats(similar),
  };
}

function navDiscount(x, q, s, cut) {
  if (
    s.id !== "INVE B" ||
    !x ||
    x.reason !== null ||
    x.book !== s.book ||
    x.currency !== "SEK" ||
    x.basis !== "calculated" ||
    x.alignment !== "same_stockholm_day" ||
    !price(x.nav) ||
    x.price !== q.last ||
    x.priceAt !== q.timeOfLast ||
    !stamp(x.navAt) ||
    x.navAt > cut ||
    day(x.navAt) !== day(q.timeOfLast) ||
    x.date !== day(x.navAt)
  )
    return null;
  return { date: x.date, nav: x.nav, discount: 100 * (1 - q.last / x.nav) };
}
export function extractHeadlines(x, book) {
  const cut = x.observed;
  const news =
    x.availability?.news === true && Array.isArray(x.news) && x.news.length <= 15
      ? collect(
          x.news.map((v, i) => {
            const title = cleanText(v?.headline, 350),
              publisher = cleanText(v?.newsSource, 110),
              at = v?.timePublishedMillis;
            const link = safeLink(v?.url, [
              "www.placera.se",
              "www.avanza.se",
              "www.mfn.se",
              "mfn.se",
            ]);
            return title && publisher && stamp(at) && at <= cut
              ? { id: book + "-" + (i + 1), title, publisher, url: link, at, updated: at }
              : null;
          }),
        )
      : null;
  return news;
}
export function extractCase(data, s, now = Date.now()) {
  const x = data ?? {},
    q = x.quote ?? {},
    cut = x.observed;
  const url = "https://www.avanza.se/aktier/om-aktien.html/" + s.book;
  check(
    x.book === s.book &&
      x.url === url &&
      cleanText(x.name)?.toUpperCase() === s.name.toUpperCase() &&
      x.currency === "SEK" &&
      x.period === "today",
    "Kontrollera aktieslag och valuta hos Avanza.",
  );
  check(
    stamp(cut) &&
      cut <= now &&
      stamp(x.retrieved) &&
      cut >= x.retrieved &&
      now - x.retrieved < 90000 &&
      stamp(q.timeOfLast) &&
      q.timeOfLast <= cut &&
      price(q.last),
    "Kurs eller mättid saknas.",
  );
  const news = extractHeadlines(x, s.book);
  const live =
    x.freshness === "realtime" &&
    x.market?.marketOpen === true &&
    x.market.currentStatus === "OPEN" &&
    q.isRealTime === true &&
    now - q.timeOfLast <= 30000;
  const paired =
    live &&
    stamp(q.updated) &&
    q.updated <= cut &&
    now - q.updated <= 30000 &&
    price(q.buy) &&
    price(q.sell) &&
    q.sell >= q.buy;
  const f = x.fundamentals;
  const ratios = {};
  if (f)
    for (const k of [
      "priceEarningsRatio",
      "priceBookRatio",
      "netDebtEbitdaRatio",
      "returnOnEquity",
      "returnOnCapitalEmployed",
    ]) {
      if (Number.isFinite(f[k])) ratios[k] = f[k];
    }
  return {
    id: s.id,
    book: s.book,
    url,
    observed: cut,
    retrieved: x.retrieved,
    at: q.timeOfLast,
    last: q.last,
    ratios,
    status: live
      ? "Realtid vid hämtning"
      : x.freshness === "closed"
        ? "Stängd marknad"
        : "Realtid ej styrkt",
    spread: paired
      ? {
          bid: q.buy,
          ask: q.sell,
          at: q.updated,
          bps: (20000 * (q.sell - q.buy)) / (q.sell + q.buy),
        }
      : null,
    nav: navDiscount(x.navComparison, q, s, cut),
    history: historyReview(x.daily, cut),
    news,
    rejectedNews: x.availability?.rejectedNews ?? null,
  };
}
export async function requestResearch(client, book, history) {
  check(client.getServerVersion()?.name === "avanza-market", "Marknadsserver krävs.");
  const tool = (await client.listTools()).tools.find((t) => t.name === "stock_research");
  check(
    tool?.annotations?.readOnlyHint === true && tool.annotations.destructiveHint === false,
    "stock_research saknas eller är inte bekräftat skrivskyddat.",
  );
  const r = await client.callTool({ name: tool.name, arguments: { book, history } });
  check(!r.isError && r.structuredContent, "Bolagsuppgifterna kunde inte läsas.");
  return r.structuredContent;
}
export async function researchFrom(client, s, onHistory, history = true) {
  const x = await requestResearch(client, s.book, history);
  const data = extractCase(x, s);
  if (onHistory && x.mic === "XSTO" && (data.history || !history)) {
    onHistory(s, { book: s.book, observed: x.observed, bars: dailyBars(x.daily, x.observed) }, x);
  }
  return data;
}
