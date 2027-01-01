// Endast en lokalt betrodd Avanza MCP-installation. Ingen bankinloggning i webbservern.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { bankUrl, windowMode, readLists, listReason } from "./bank-pages.mjs";
import { check } from "./engine.mjs";

export async function modules(root) {
  check(root, "Koppla in Avanza MCP först.");
  const files = [
    "stock",
    "instruments",
    "research",
    "analysis",
    "read-check",
    "avanza",
    "portfolio",
    "extra-views",
    "bank-navigation",
    "lists",
  ];
  const [stock, instruments, research, analysis, read, bank, projection, views, nav, lists] =
    await Promise.all(
      files.map((name) => import(pathToFileURL(resolve(root, "src", name + ".ts")).href)),
    );
  return { stock, instruments, research, analysis, read, bank, projection, views, nav, lists };
}
export const book = z.string().regex(/^[1-9]\d{0,14}$/);
const kind = z.enum(["STOCK", "FUND", "EXCHANGE_TRADED_FUND", "INDEX"]);
export const instrument = z.strictObject({ type: kind, book });
export const period = z.enum([
  "today",
  "one_week",
  "one_month",
  "three_months",
  "one_year",
  "five_years",
]);
export const lookup = z.strictObject({
  type: z.union([kind, z.literal("all")]),
  query: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[\p{L}\p{M}0-9 .&'()+-]+$/u),
});
export const choice = z.strictObject({
  history: z.boolean(),
  lists: z.boolean(),
  minutes: z.union([z.literal(15), z.literal(60), z.literal(480)]),
});
export const empty = z.strictObject({});
export function guard(schema, x) {
  const r = schema.safeParse(x);
  check(r.success, "Kontrollera uppgifterna och försök igen.");
  return r.data;
}
const format = (v) => (typeof v === "string" ? v.slice(0, 160) : null);
const amount = (n) => (Number.isFinite(n) ? n : null);

export function redact(p, options) {
  const accounts = p.accounts.map(
    ({
      account,
      cashSek,
      holdingsSek,
      totalSek,
      count,
      availableWithoutCreditSek,
      bankValueSek,
    }) => ({
      account,
      cashSek,
      holdingsSek,
      totalSek,
      count,
      availableWithoutCreditSek,
      bankValueSek,
    }),
  );
  const positions = p.positions.map(
    ({
      id,
      account,
      name,
      type,
      book,
      quantity,
      valueSek,
      sector,
      marketCountry,
      averageCostSek,
      costSek,
      unrealizedSek,
    }) => ({
      id,
      account,
      name: format(name),
      type,
      book,
      quantity,
      valueSek,
      sector: format(sector),
      country: format(marketCountry),
      averageCostSek,
      costSek,
      unrealizedSek,
    }),
  );
  const accountsSet = new Set(accounts.map((a) => a.account));
  check(
    accounts.length > 0 &&
      accountsSet.size === accounts.length &&
      accounts.every(
        (a, i) =>
          a.account === "K" + (i + 1) &&
          [a.cashSek, a.holdingsSek, a.totalSek].every(Number.isFinite) &&
          a.count === positions.filter((h) => h.account === a.account).length,
      ) &&
      positions.every(
        (h) =>
          accountsSet.has(h.account) && Number.isFinite(h.valueSek) && Number.isFinite(h.quantity),
      ),
    "Kontouppgifterna går inte att stämma av.",
  );
  const performance = (p.performance ?? [])
    .flatMap((a) =>
      a.periods.map((t) => ({ account: a.account, period: t.period, sek: amount(t.absoluteSek) })),
    )
    .filter((t) => t.sek !== null);
  const transactions =
    options.history && Array.isArray(p.transactions?.rows)
      ? p.transactions.rows
          .filter((t) => accountsSet.has(t.account))
          .map((t) => ({
            id: t.id,
            account: t.account,
            date: t.date,
            type: t.category,
            name: format(t.name),
            book: t.book,
            amount: amount(t.amountSek),
            quantity: amount(t.quantity),
            fee: amount(t.commissionSek),
          }))
      : null;
  const lists =
    options.lists && Array.isArray(p.watchlists)
      ? p.watchlists.map(({ id, books }) => ({ id, books }))
      : null;
  return {
    accounts,
    positions,
    transactions,
    performance,
    lists,
    listIssue: options.lists ? listReason(p) : undefined,
    partialLists: !!(
      p.listIssues?.omitted ||
      p.watchlistProbe?.source === "visible" ||
      p.watchlistProbe?.partial
    ),
    history: options.history,
    watch: options.lists,
  };
}

async function refreshViews(page, m) {
  const { bank, nav, read } = m;
  const collected = new Map();
  const response = async (r) => {
    try {
      const key = read.readPath(r.request().method(), r.url(), r.status());
      if (key && r.frame() === page.mainFrame() && !collected.has(key))
        collected.set(key, await r.json());
    } catch {}
  };
  page.on("response", response);
  try {
    for (const [path, url] of [
      [bank.overviewPath, nav.overviewUrl],
      [bank.positionsPath, nav.holdingsUrl],
    ]) {
      if (collected.has(path)) continue;
      const loaded = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
      if (
        !loaded?.ok() ||
        new URL(page.url()).origin !== nav.bankOrigin ||
        page.url().startsWith(nav.bankLogin)
      )
        throw Error();
      await nav.signedIn(page, 8000);
      for (let i = 0; i < 32 && !collected.has(path); i++) await page.waitForTimeout(250);
      if (!collected.has(path)) throw Error();
    }
    return read.snapshot(collected.get(bank.overviewPath), collected.get(bank.positionsPath));
  } finally {
    page.off("response", response);
  }
}

// Avanza får sköta inloggningen. Terminalen anropar inga interna order- eller sessionsadresser.
export async function bankWindow(m, options, ended, frame) {
  const browser = await m.stock.newChrome(true);
  try {
    const context = await browser.newContext({
      locale: "sv-SE",
      serviceWorkers: "block",
      acceptDownloads: false,
      viewport: null,
    });
    const userPages = new WeakSet();
    const initial = await context.newPage();
    initial.once("close", ended);
    await windowMode(initial, "login", frame);
    browser.once("disconnected", ended);
    // Endast den flik som användaren uttryckligen öppnar för manuell handel tillhör användaren.
    await context.route("**/*", (route) => {
      const req = route.request();
      try {
        const u = new URL(req.url());
        if (
          u.origin === m.stock.site &&
          /^\/handla\/order|^\/_api\/(trading|order-entry)/i.test(u.pathname) &&
          !userPages.has(req.frame().page())
        )
          return route.abort();
        return route.continue();
      } catch {
        return route.abort();
      }
    });
    const early = options.lists ? m.views.observeLists(context) : undefined;
    const manual = new Map();
    const open = async (url, key) => {
      const existing = manual.get(key);
      if (existing && !existing.isClosed()) {
        if (existing.url() !== url) throw Error();
        await m.nav.signedIn(existing, 5000);
        await windowMode(existing, "show");
        return;
      }
      const p = await context.newPage();
      try {
        const r = await p.goto(url, { waitUntil: "domcontentloaded", timeout: 18000 });
        if (!r?.ok() || p.url() !== url) throw Error();
        await m.nav.signedIn(p, 6000);
        if (p.url() !== url) throw Error();
        userPages.add(p);
        manual.set(key, p);
        p.once("close", () => manual.delete(key));
        await windowMode(p, "show");
      } catch {
        await p.close().catch(() => {});
        throw Error();
      }
    };
    let selectedIds = [];
    let first = true;
    return {
      close: () => {
        early?.stop();
        return browser.close();
      },
      async read(select, step, report = () => {}) {
        const lists = first ? early : options.lists ? m.views.observeLists(context) : undefined;
        const source = first ? initial : await context.newPage();
        try {
          const api = first
            ? await m.read.collect(
                source,
                240000,
                (_, phase) => {
                  if (phase) step(phase);
                },
                context,
              )
            : await refreshViews(source, m);
          const observed = Date.now();
          let chosen;
          const rows = await m.read.selectedPortfolios(
            api,
            async (accounts, counts) => {
              if (!first)
                return (chosen = selectedIds.map((id) => accounts.find((a) => a.id === id)));
              report(
                (await windowMode(initial, "hide")) ? "window_minimized" : "window_unconfirmed",
              );
              const picks = await select(
                accounts.map((a, i) => ({
                  index: i,
                  label: [
                    format(a.name?.userDefinedName || a.name?.defaultName),
                    format(a.type),
                    "…" + a.id.slice(-4),
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  count: counts.get(a.id) ?? 0,
                })),
              );
              return (chosen = picks.map((i) => accounts[i]));
            },
            true,
            true,
          );
          if (first) selectedIds = rows.map((a) => a.id);
          if (!rows.every((r, i) => r.id === selectedIds[i])) throw Error();
          step("extras");
          const extras = options.history
            ? await m.views.collectExtras(
                source,
                selectedIds,
                { history: true, lists: false },
                lists,
              )
            : {};
          if (lists) Object.assign(extras, await readLists(source, m, lists, report));
          const projection = m.projection.project(
            rows.map((r) => r.portfolio),
            extras,
          );
          const local = redact(projection, options);
          if (local.partialLists && extras.visibleTypes) local.visibleTypes = extras.visibleTypes;
          if (local.listIssue) report("reason_" + local.listIssue);
          local.accounts.forEach((a, i) => {
            const item = chosen[i];
            if (item.id !== selectedIds[i]) throw Error();
            a.bankId = item.id;
            a.kind = format(item.type);
            a.name = format(item.name?.userDefinedName || item.name?.defaultName);
          });
          return { observed, ...local };
        } finally {
          lists?.stop();
          if (!first) await source.close().catch(() => {});
          first = false;
        }
      },
      async market(fn) {
        const p = await context.newPage();
        try {
          p.setDefaultTimeout(12000);
          const data = await fn(p);
          await m.nav.signedIn(p, 6000);
          return data;
        } finally {
          await p.close().catch(() => {});
        }
      },
      async openInstrument(item) {
        const url = m.stock.instrumentUrl(item.type, item.book);
        if (new URL(url).origin !== m.stock.site) throw Error();
        return open(url, item.type + ":" + item.book);
      },
      async showLogin() {
        await windowMode(initial, "show");
      },
      async openBank(key) {
        return open(bankUrl(key), key);
      },
    };
  } catch (e) {
    await browser.close();
    throw e;
  }
}

// Endast diagram som hör till instrumentets egen sida. Ingen jämförelseserie.
export function chartReply(type, id, url) {
  const u = new URL(url);
  if (u.origin !== "https://www.avanza.se" || u.username || u.password) return false;
  if (type === "FUND") return u.pathname === "/_api/fund-guide/chart/" + id + "/one_year";
  return (
    u.pathname === "/_api/price-chart/stock/" + id && u.searchParams.get("timePeriod") === "today"
  );
}
export function normalizeChart(data, item, now) {
  const series =
    item.type === "FUND"
      ? data?.id === item.book
        ? data.dataSerie?.map((p) => ({ timestamp: p.x, close: p.y }))
        : null
      : data?.ohlc;
  if (!Array.isArray(series) || !series.length || series.length > 5000) return [];
  const bars = [];
  let at = 0;
  for (const { timestamp, open, high, low, close } of series) {
    if (
      !Number.isSafeInteger(timestamp) ||
      timestamp <= at ||
      timestamp > now ||
      !Number.isFinite(close)
    )
      return [];
    if (item.type === "FUND") {
      if (close < -100 || close > 1e6) return [];
      bars.push({ timestamp, close });
    } else {
      if (
        ![low, high, open, close].every((v) => Number.isFinite(v) && v > 0) ||
        low > Math.min(open, close) ||
        high < Math.max(open, close)
      )
        return [];
      bars.push({ timestamp, open, high, low, close });
    }
    at = timestamp;
  }
  return bars;
}
async function nonStock(page, m, item) {
  let chart;
  const read = (r) => {
    if (
      r.ok() &&
      r.request().method() === "GET" &&
      r.frame() === page.mainFrame() &&
      chartReply(item.type, item.book, r.url())
    )
      chart = r.json().catch(() => null);
  };
  page.on("response", read);
  try {
    const v = await m.instruments.instrumentPage(page, item);
    if (!chart) await page.waitForTimeout(1400);
    return describeOther(item, v, await chart);
  } finally {
    page.off("response", read);
  }
}
export function describeOther(item, v, chart) {
  check(v.type === item.type && v.book === item.book, "Fel instrument.");
  const bars = normalizeChart(chart, item, Date.now());
  const info = v.details;
  return {
    ...item,
    name: v.name,
    ticker: v.listing?.tickerSymbol,
    exchange: v.listing?.marketPlaceCode,
    currency: v.currency ?? v.listing?.currency,
    at: v.quote?.timeOfLast ?? null,
    navDate: v.navDate?.slice(0, 10),
    last: v.nav ?? v.quote?.last,
    change: v.quote?.changePercent,
    asOf: v.retrieved,
    freshness: v.freshness,
    bars,
    benchmark: v.primaryBenchmark ?? info?.issuer,
    fee: v.totalFeePct ?? info?.fee?.totalPercentageFee,
    risk: v.riskLevel?.riskNumber ?? info?.riskScore,
    weights: (v.holdings ?? []).slice(0, 20).map((h) => ({ label: h.name, value: h.weightPct })),
    constituents: v.constituents?.map((c) => ({
      book: c.orderbookId,
      name: c.name,
      change: c.changePercent,
    })),
    portfolioDate: v.portfolioDate ?? info?.portfolioDate,
    sectors: (v.sectors ?? []).map((h) => ({ label: h.name, value: h.weightPct })),
    changes: v.changesPct,
  };
}
export async function inspect(page, m, item, span, quick = false) {
  if (item.type !== "STOCK") return nonStock(page, m, item);
  const s =
    span !== "today"
      ? await m.stock.loadStock(page, item.book, span)
      : quick
        ? await m.stock.loadOpeningStock(page, item.book)
        : await m.research.researchPage(page, item.book);
  return describeStock(m, item, span, s);
}
export function describeStock(m, item, span, s) {
  check(s.book === item.book && s.period === span, "Fel instrument eller period.");
  const f = s.fundamentals;
  const q = s.quote;
  const a = m.analysis.analyze(s);
  const bars = normalizeChart({ ohlc: s.bars }, item, Date.now());
  const pair = q.buy > 0 && q.sell > q.buy && q.updated > 0 && q.updated <= s.retrieved;
  return {
    ...item,
    name: s.name,
    currency: s.currency,
    exchange: s.mic ?? s.exchange,
    ticker: s.ticker,
    bars,
    span,
    asOf: s.retrieved,
    at: q.timeOfLast,
    last: q.last,
    change: q.changePercent,
    freshness: a.freshness,
    bid: pair ? q.buy : null,
    ask: pair ? q.sell : null,
    pairAt: pair ? q.updated : null,
    volume: q.totalVolumeTraded,
    pe: amount(f?.priceEarningsRatio),
    pb: amount(f?.priceBookRatio),
    vwap: q.volumeWeightedAveragePrice,
    sma5: a.indicators?.sma5,
    sma20: a.indicators?.sma20,
    rsi: a.indicators?.rsi14,
    depth: s.depth,
    newsAt: Array.isArray(s.news) ? Date.now() : undefined,
    news: s.news?.slice(0, 15).map((n) => ({
      title: n.headline,
      source: n.newsSource,
      at: n.timePublishedMillis,
      url: n.url ?? undefined,
    })),
    events: s.events?.slice(0, 6).map((e) => ({ label: e.type, date: e.date })),
    reports: s.reports?.slice(0, 3).map((r) => ({
      year: r.financialYear,
      period: r.reportPeriod,
      text: (r.summary ?? r.highlights?.join(" "))?.slice(0, 650),
    })),
  };
}
export async function withPublic(m, fn) {
  const b = await m.stock.newChrome();
  try {
    return await fn(await m.stock.marketPage(b));
  } finally {
    await b.close();
  }
}
