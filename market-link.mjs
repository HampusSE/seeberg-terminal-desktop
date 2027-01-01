import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { researchFrom, requestResearch, extractHeadlines } from "./evidence.mjs";
import { cohort } from "./public/decision.mjs";
import { getStock, stocks } from "./public/market.mjs";
import { check } from "./engine.mjs";
import { join, resolve } from "node:path";
export function normalize(data, s, now = Date.now()) {
  check(
    s?.book &&
      data?.book === s.book &&
      data.source === "Avanza" &&
      typeof data.name === "string" &&
      data.name.trim().toUpperCase() === s.name.toUpperCase() &&
      data.currency === "SEK",
    "Inget säkert instrument.",
  );
  const { last, timeOfLast } = data.quote || {};
  check(
    Number.isFinite(last) &&
      last > 0 &&
      last <= 100_000_000 &&
      Math.round(last * 100) > 0 &&
      Number.isSafeInteger(timeOfLast) &&
      timeOfLast > 0 &&
      timeOfLast <= now &&
      Number.isSafeInteger(data.retrieved) &&
      data.retrieved <= now &&
      now - data.retrieved < 90000,
    "Ogiltig kurs eller tid.",
  );
  const realtime =
    data.freshness === "realtime" &&
    data.quote.isRealTime === true &&
    data.market?.marketOpen === true &&
    data.market.currentStatus === "OPEN" &&
    now - timeOfLast <= 30000 &&
    (data.quote.updated == null ||
      (Number.isSafeInteger(data.quote.updated) && data.quote.updated <= now));
  const val = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null);
  const { buy, sell, updated } = data.quote;
  const pair =
    Number.isSafeInteger(updated) &&
    updated <= now &&
    now - updated <= 30000 &&
    Number.isFinite(buy) &&
    Number.isFinite(sell) &&
    buy > 0 &&
    sell >= buy &&
    sell <= 100_000_000;
  return {
    name: s.name,
    book: s.book,
    bid: pair ? val(buy) : null,
    ask: pair ? val(sell) : null,
    last: Math.round(last * 100),
    timeOfLast,
    retrieved: data.retrieved,
    status: realtime
      ? "Realtid vid hämtning"
      : data.freshness === "closed"
        ? "Stängd marknad"
        : "Ej verifierad realtid",
  };
}
export async function quoteFrom(client, s) {
  check(client.getServerVersion()?.name === "avanza-market", "Välj en Avanza MCP-marknadsserver.");
  const { tools } = await client.listTools();
  const tool =
    tools.find((t) => t.name === "stock_quote") ?? tools.find((t) => t.name === "stock_analysis");
  check(
    tool?.annotations?.readOnlyHint === true && tool.annotations.destructiveHint === false,
    "Kursverktyg utan bekräftat läsläge.",
  );
  const res = await client.callTool({
    name: tool.name,
    arguments: { book: s.book, ...(tool.name === "stock_analysis" ? { period: "today" } : {}) },
  });
  check(!res.isError && res.structuredContent, "Kursen kunde inte verifieras hos Avanza.");
  return { ...normalize(res.structuredContent, s), via: tool.name };
}
export function snapshot(root, s, live) {
  return connect(root, async (client) => {
    let raw;
    const q = await researchFrom(
      client,
      s,
      (_, __, x) => {
        raw = x;
      },
      !live,
    );
    check(raw && raw.ticker === s.id && raw.mic === "XSTO", "Säker instrumentkoppling saknas.");
    return { q, raw };
  });
}
// En läsning från den publika källan. Inga konton, modellfrågor eller uppdateringar av journalen.
export function listHeadlines(x, stock, now = Date.now()) {
  const { book, ticker, venue, currency } = stock;
  check(
    x?.book === book &&
      x.url === "https://www.avanza.se/aktier/om-aktien.html/" + book &&
      x.period === "today" &&
      x.currency === currency &&
      x.ticker === ticker &&
      ticker &&
      x.mic === venue &&
      x.name?.trim().toUpperCase() === stock.name.toUpperCase() &&
      Number.isSafeInteger(x.observed) &&
      Number.isSafeInteger(x.retrieved) &&
      x.retrieved <= x.observed &&
      x.observed <= now &&
      now - x.retrieved < 90000,
    "Nyhetens aktie, handelsplats eller tid kunde inte verifieras.",
  );
  return {
    observed: x.observed,
    news: extractHeadlines(x, book),
    rejectedNews: x.availability?.rejectedNews,
  };
}
export async function headlines(root, args, { read = snapshot, marketList } = {}) {
  const invalid = "Välj ett bolag från marknadslistan.";
  check(
    typeof args?.book === "string" &&
      /^[1-9]\d{0,14}$/.test(args.book) &&
      Object.keys(args).length === 1,
    invalid,
  );
  const stock = stocks.find((s) => s.book === args.book);
  let q;
  if (stock) {
    ({ q } = await read(root, stock, true));
  } else {
    // Använd aldrig en ticker, adress eller kontoinformation från anroparen.
    const list = await marketList?.();
    const row = list && !list.stale && list.rows.find((s) => s.book === args.book);
    check(row, invalid);
    q = await connect(root, async (client) =>
      listHeadlines(await requestResearch(client, row.book, false), row),
    );
  }
  check(
    q?.news && Array.isArray(q.news.stories) && Number.isSafeInteger(q.observed),
    "Nyhetsflödet kunde inte bekräftas.",
  );
  return {
    book: args.book,
    fetched: q.observed,
    stories: q.news.stories,
    rejected: q.rejectedNews,
  };
}
export async function reference(root, id, detailed = false, onHistory) {
  const s = getStock(id);
  check(root && s?.book, "Lässerver eller instrument saknas.");
  return connect(root, (client) =>
    detailed ? researchFrom(client, s, onHistory) : quoteFrom(client, s),
  );
}
export async function openMarket(root) {
  check(root, "Anslut Avanza MCP för att hämta kurser.");
  root = resolve(root);
  const client = new Client({ name: "seeberg-terminal", version: "0.18.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(root, "src", "market.ts")],
    cwd: root,
    stderr: "ignore",
  });
  try {
    await client.connect(transport);
    return client;
  } catch (e) {
    await client.close().catch(() => {});
    throw e;
  }
}
async function connect(root, run) {
  const client = await openMarket(root);
  try {
    return await run(client);
  } finally {
    await client.close();
  }
}

export function comparison(x, now = Date.now()) {
  const invalid = "Ofullständig jämförelse. Kontrollera bolag och mätperiod hos Avanza.";
  check(
    x?.period === "one_year" &&
      x.requested === cohort.length &&
      x.aligned === true &&
      Array.isArray(x.matches) &&
      x.matches.length === cohort.length &&
      Array.isArray(x.failed) &&
      !x.failed.length &&
      Array.isArray(x.excluded) &&
      !x.excluded.length,
    invalid,
  );
  const first = x.matches[0];
  const rows = cohort.map((book) => {
    const s = stocks.find((t) => t.book === book),
      m = x.matches.find((r) => r?.book === book);
    check(
      m &&
        m.ticker === s.id &&
        typeof m.name === "string" &&
        m.name.toUpperCase() === s.name.toUpperCase() &&
        m.source === "https://www.avanza.se/aktier/om-aktien.html/" + book &&
        m.mic === "XSTO" &&
        m.currency === "SEK" &&
        m.resolution === "day" &&
        Number.isSafeInteger(m.firstAt) &&
        Number.isSafeInteger(m.lastAt) &&
        m.firstAt === first.firstAt &&
        m.lastAt === first.lastAt &&
        m.lastAt - m.firstAt > 340 * 86400000 &&
        m.lastAt - m.firstAt < 380 * 86400000 &&
        m.lastAt <= m.retrieved &&
        m.retrieved - m.lastAt < 10 * 86400000 &&
        Number.isSafeInteger(m.retrieved) &&
        m.retrieved <= now &&
        now - m.retrieved < 90000 &&
        Number.isFinite(m.changePct) &&
        m.changePct >= -100 &&
        m.coverage?.firstAt === m.firstAt &&
        m.coverage.lastAt === m.lastAt &&
        Number.isInteger(m.coverage.observations) &&
        m.coverage.observations >= 200 &&
        m.coverage.observations <= 265,
      invalid,
    );
    const metric = (v) => (Number.isFinite(v) ? v : null);
    return {
      book,
      id: s.id,
      source: m.source,
      at: m.retrieved,
      count: m.coverage.observations,
      change: m.changePct,
      pe: metric(m.pe),
      yieldPct: metric(m.yieldPct),
      debt: metric(m.netDebtEbitda),
    };
  });
  return { first: first.firstAt, last: first.lastAt, rows };
}
export function compare(root) {
  return connect(root, async (client) => {
    check(
      client.getServerVersion()?.name === "avanza-market",
      "Välj en Avanza MCP-marknadsserver.",
    );
    const tool = (await client.listTools()).tools.find((t) => t.name === "stock_compare");
    check(
      tool?.annotations?.readOnlyHint === true && tool.annotations.destructiveHint === false,
      "stock_compare saknas eller är inte bekräftat skrivskyddat.",
    );
    const r = await client.callTool(
      { name: tool.name, arguments: { books: cohort, period: "one_year" } },
      {},
      { timeout: 80000 },
    );
    check(!r.isError, "Kunde inte jämföra bolagen.");
    return comparison(r.structuredContent);
  });
}
