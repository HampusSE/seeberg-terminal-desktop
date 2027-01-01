// Endast Avanzas publika svenska lista. Ingen banksession, ingen användaradress och ingen orderkanal.
import { check } from "./engine.mjs";
const endpoint = "https://www.avanza.se/_api/market-stock-filter/stocks";
const limit = 1000;
const n = (x) => (Number.isFinite(x) ? x : null);
const pct = (x) => (Number.isFinite(x) ? n(100 * x) : null);
function reportDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const stamp = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === value
    ? value
    : null;
}
function text(s, max) {
  return typeof s === "string" && s.length <= max && !/[\x00-\x1f\x7f]/u.test(s) ? s.trim() : "";
}
export function parseMarket(pages, fetched) {
  const first = pages[0],
    expected = first?.totalNumberOfOrderbooks;
  check(
    Number.isSafeInteger(expected) && expected > 0 && expected <= 4000,
    "Marknadens storlek kunde inte bekräftas.",
  );
  const sweden = first.filterOptions?.marketPlaces?.find((c) => c.value === "se");
  const counts = Object.fromEntries(
    (sweden?.children ?? []).map((c) => [
      c.value.slice(3).toUpperCase(),
      Number(c.numberOfOrderbooks),
    ]),
  );
  check(
    Number(sweden?.numberOfOrderbooks) === expected &&
      Object.values(counts).reduce((a, b) => a + b, 0) === expected,
    "Sverigefiltret kunde inte bekräftas.",
  );
  const seen = new Set(),
    rows = [];
  for (const p of pages) {
    check(
      p.pagination?.offset === rows.length &&
        p.totalNumberOfOrderbooks === expected &&
        p.filter?.marketPlaces?.length === 1 &&
        p.filter.marketPlaces[0] === "se" &&
        Array.isArray(p.stocks),
      "Listan ändrades under hämtningen.",
    );
    for (const s of p.stocks) {
      const book = text(s.orderbookId, 15),
        name = text(s.name, 200),
        ticker = text(s.shortName, 90),
        venue = text(s.marketPlaceCode, 8);
      check(
        s.type === "STOCK" &&
          /^[1-9]\d*$/.test(book) &&
          !seen.has(book) &&
          name &&
          Object.hasOwn(counts, venue) &&
          counts[venue] > 0,
        "Okänd eller upprepad aktie i listan.",
      );
      seen.add(book);
      counts[venue]--;
      const updated = s.lastPriceUpdated;
      rows.push({
        book,
        companyId: /^[1-9]\d{0,14}$/.test(s.companyId) ? String(s.companyId) : null,
        name,
        ticker,
        venue,
        currency: text(s.currency, 3),
        price: s.lastPrice > 0 ? n(s.lastPrice) : null,
        time: Number.isSafeInteger(updated) && updated > 0 && updated <= fetched ? updated : null,
        day: pct(s.oneDayChangePercent),
        week: pct(s.oneWeekChangePercent),
        month: pct(s.oneMonthChangePercent),
        year: pct(s.startOfYearChangePercent),
        bid: n(s.buyPrice),
        ask: n(s.sellPrice),
        volume: n(s.totalVolumeTraded),
        turnover: n(s.totalValueTraded),
        pe: n(s.priceEarningsRatio),
        // Explicit projection. The feed can also contain user-specific flags.
        fund: {
          pb: n(s.priceBookRatio),
          eps: n(s.earningsPerShare),
          evEbit: n(s.evEbitRatio),
          debt: n(s.netDebtEbitdaRatio),
          equityDebt: n(s.debtToEquityRatio),
          roe: pct(s.returnOnEquity),
          roce: pct(s.returnOnCapitalEmployed),
          margin: pct(s.profitMargin),
          payout: pct(s.dividendRatio),
          sales: n(s.sales),
          earnings: n(s.netProfit),
          cash: n(s.operatingCashFlow),
          owners:
            Number.isSafeInteger(s.numberOfOwners) && s.numberOfOwners >= 0
              ? s.numberOfOwners
              : null,
          ownersMonth: pct(s.ownersChangeOneMonth),
          shorts: pct(s.shortSellingRatio),
        },
        cap: n(s.marketCap),
        yield: pct(s.directYield),
        report: reportDate(s.nextCompanyReport),
      });
    }
  }
  check(
    rows.length === expected && Object.values(counts).every((v) => v === 0),
    "Ofullständig marknadslista.",
  );
  const categories = first.filterOptions?.sectors;
  const sectors =
    Array.isArray(categories) && categories.length <= 16
      ? categories.flatMap((s) => {
          const name = text(s?.displayName, 75),
            count = Number(s?.numberOfOrderbooks);
          return typeof s?.value === "string" &&
            /^\d{1,5}$/.test(s.value) &&
            name &&
            Number.isSafeInteger(count) &&
            count > 0 &&
            count <= expected
            ? [{ id: s.value, name, count }]
            : [];
        })
      : [];
  return { fetched, expected, rows, sectors };
}
export function stockList(request = fetch, clock = Date.now, sector = null) {
  check(
    sector === null || (typeof sector === "string" && /^\d{1,5}$/.test(sector)),
    "Okänd bransch.",
  );
  let pending,
    cached,
    retry = 0;
  async function refresh() {
    const pages = [];
    for (let offset = 0; offset < 4000; ) {
      const response = await request(endpoint, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(14500),
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          filter: { sectors: sector ? [sector] : [], marketPlaces: ["se"] },
          offset,
          limit,
          sortBy: { field: "numberOfOwners", order: "desc" },
        }),
      });
      check(
        response.ok && response.body && Number(response.headers.get("content-length")) <= 12000000,
        "Aktielistan svarade inte.",
      );
      let bytes = 0;
      const chunks = [];
      for await (const part of response.body) {
        bytes += part.length;
        check(bytes <= 12000000, "Listan var för stor.");
        chunks.push(part);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      check(
        data?.stocks?.length > 0 &&
          data.pagination?.offset === offset &&
          (sector === null
            ? !data.filter?.sectors?.length
            : data.filter?.sectors?.length === 1 && data.filter.sectors[0] === sector) &&
          data.stocks.length <= limit &&
          data.totalNumberOfOrderbooks <= 4000 &&
          pages.length < 4,
        "Ogiltig liststorlek.",
      );
      pages.push(data);
      offset += data.stocks.length;
      if (offset >= data.totalNumberOfOrderbooks) break;
    }
    cached = { ...parseMarket(pages, clock()), stale: false };
    retry = clock() + 60000;
    return cached;
  }
  return async () => {
    if (pending) return pending;
    if (clock() < retry && retry - clock() <= 60000) {
      check(cached, "Listan är tillfälligt otillgänglig.");
      return cached;
    }
    pending = refresh()
      .catch((e) => {
        retry = clock() + 30000;
        if (!cached) throw e;
        return (cached = { ...cached, stale: true });
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };
}
