import test from "node:test";
import assert from "node:assert/strict";
import { parseMarket, stockList } from "../stockholm.mjs";
import { inspectSectors } from "./sector-smoke.mjs";
import { candidates, scanner, scanPlan } from "../scan.mjs";
import { verifiedHits } from "../speed.mjs";
import { createNotices, parseFeed } from "../sources.mjs";
import { headlines, listHeadlines } from "../market-link.mjs";
const time = Date.parse("2026-12-29T10:00:00Z");
const base = {
  name: "Exempel",
  shortName: "EX",
  type: "STOCK",
  orderbookId: "123",
  currency: "SEK",
  marketPlaceCode: "XSTO",
  lastPriceUpdated: time,
  oneDayChangePercent: 0.012,
  totalValueTraded: 5e6,
  buyPrice: 49.9,
  sellPrice: 50,
};
function page() {
  return {
    pagination: { offset: 0 },
    filter: { marketPlaces: ["se"] },
    totalNumberOfOrderbooks: 2,
    filterOptions: {
      marketPlaces: [
        {
          value: "se",
          numberOfOrderbooks: "2",
          children: [{ value: "se.xsto", numberOfOrderbooks: "2" }],
        },
      ],
    },
    stocks: [base, { ...base, orderbookId: "122" }],
  };
}
test("Orderböcker behåller sina id, omvandlar kvoter en gång och tappar inte saknade värden", () => {
  const data = parseMarket([page()], time);
  assert.equal(data.expected, 2);
  assert.equal(data.rows[0].day, 1.2);
  assert.equal(data.rows[0].week, null);
  assert.deepEqual(
    candidates(data, time, 500).map((x) => x.book),
    ["122", "123"],
  );
});
test("Ofullständig marknad, fel land, dubblett eller fel lista nekas", () => {
  for (const bad of [
    (p) => p.stocks.pop(),
    (p) => (p.filter.marketPlaces = ["dk"]),
    (p) => (p.stocks[1].orderbookId = "123"),
    (p) => (p.stocks[1].marketPlaceCode = "FNSE"),
  ]) {
    const p = page();
    bad(p);
    assert.throws(() => parseMarket([p], time));
  }
});
test("Samtidiga marknadsanrop delar ett svar. Avbrott behåller föregående tid som gammal", async () => {
  let t = time,
    n = 0;
  const read = stockList(
    async (url, o) => {
      assert.equal(o.credentials, "omit");
      assert.deepEqual(JSON.parse(o.body).filter.marketPlaces, ["se"]);
      if (n++) throw Error();
      return Response.json(page());
    },
    () => t,
  );
  const [x, y] = await Promise.all([read(), read()]);
  assert.deepEqual(x, y);
  assert.equal(n, 1);
  t += 61000;
  const next = await read();
  assert.equal(next.stale, true);
  assert.equal(next.fetched, time);
  assert.equal(candidates(next, t, 500).length, 0);
});
test("En annan sökfras eller ett annat instrumentslag får inte hamna i träfflistan", () => {
  const raw = {
    searchQuery: "Test",
    hits: [
      { type: "STOCK", title: "Test", orderBookId: "123" },
      { type: "FUND", title: "Test", orderBookId: "234" },
    ],
    facets: {
      types: [
        { type: "STOCK", count: 1 },
        { type: "FUND", count: 1 },
      ],
    },
  };
  assert.throws(() => verifiedHits(raw, "Fel", "all"));
  const one = verifiedHits(raw, "Test", "STOCK");
  assert.deepEqual(
    one.hits.map((t) => t.book),
    ["123"],
  );
  assert.ok(one.complete);
});
test("Rubriker skickar ingen journal eller kontoinformation vidare", async () => {
  const stub = async () => ({
    q: { news: { stories: [] }, observed: time },
    raw: { private: true },
  });
  const data = await headlines("mock", { book: "5247" }, { read: stub });
  assert.deepEqual(data.stories, []);
  assert.ok(!("raw" in data));
  await assert.rejects(headlines("mock", { book: "5247", account: "test" }, { read: stub }));
});
const xml =
  "<rss><channel><item><title>Ny lista</title><link>https://view.news.eu.nasdaq.com/view?id=" +
  "a".repeat(33) +
  "&amp;lang=en&amp;src=rss</link><pubDate>Mon, 28 Dec 2026 15:44:31 GMT</pubDate></item></channel></rss>";
test("Nasdaqs två källor delar väntetiden och öppnar bara förväntade dokument", async () => {
  let calls = 0,
    t = time;
  const load = createNotices(
    async () => {
      calls++;
      return new Response(xml);
    },
    () => t,
  );
  assert.equal((await load()).groups[1].stories.length, 1);
  t += 30001;
  await load();
  assert.equal(calls, 2);
  t += 5000;
  await load();
  assert.equal(calls, 4);
  assert.throws(() => parseFeed("first", xml.replace(".com/view", ".com.other/view"), time));
});
function setup(overrides = {}, delay = 0) {
  let now = time,
    signal = "up",
    live = true,
    ask = 50,
    bid = 49.9;
  const plan = scanPlan({ mode: "scan", capital: 500, duration: 30 }, now, now + 1800000);
  const clock = () => now;
  const engine = scanner({
    clock,
    marketList: async () => {
      const p = page();
      p.stocks = p.stocks.map((x) => ({ ...x, lastPriceUpdated: now - delay }));
      return parseMarket([p], now);
    },
    read: async (book) => {
      const m = { stock: { freshness: () => "realtime" } };
      const s = {
        book,
        currency: "SEK",
        mic: "XSTO",
        period: "today",
        resolution: "minute",
        retrieved: now,
        market: { marketOpen: true, currentStatus: "OPEN" },
        quote: {
          last: ask,
          updated: now,
          timeOfLast: now,
          isRealTime: live,
          buy: bid,
          sell: ask,
          changePercent: 1,
          totalVolumeTraded: 100000,
          volumeWeightedAveragePrice: 50,
          ...overrides,
        },
        bars: Array.from({ length: 21 }, (_, i) => ({
          timestamp: Math.floor(now / 60000) * 60000 - (21 - i) * 60000,
          close: i < 20 ? ask : ask + (signal === "up" ? 0.1 : signal === "down" ? -0.1 : 0),
        })),
      };
      return { m, s };
    },
  });
  engine.arm(plan);
  return {
    engine,
    step: async (s, verified = true, b = 49.9, a = 50) => {
      signal = s;
      live = verified;
      bid = b;
      ask = a;
      await engine.advance();
      now += 61000;
      return engine.view();
    },
  };
}
test("500 kr ger högst 125 kr per position inklusive avgift och försäljning sker till köpbudet", async () => {
  const { step } = setup();
  let view = await step("up");
  assert.equal(view.quantity, 2);
  assert.equal(view.cash, 399);
  assert.equal(view.fills[0].book, "122");
  view = await step("down", true, 50.5, 50.6);
  assert.equal(view.quantity, 0);
  assert.equal(view.cash, 499);
  assert.equal(view.fills[1].price, 50.5);
  view = await step("up");
  assert.equal(view.fills[2].book, "123");
});
test("Obekräftad realtid, dyr aktie och stor spread ger inga simulerade köp", async () => {
  const { step } = setup();
  assert.equal((await step("up", false)).fills.length, 0);
  assert.equal((await step("up", true, 140, 140.1)).fills.length, 0);
  assert.equal((await step("up", true, 48, 50)).fills.length, 0);
});
test("Förlustgräns kan överskridas och stoppar nya affärer. Stopp fabricerar inga säljkurser", async () => {
  const { step } = setup();
  await step("up");
  const risk = await step("wait", true, 45, 45.1);
  assert.equal(risk.state, "risk");
  assert.equal(risk.pnl, -12);
  assert.equal((await step("up")).fills.length, 2);
  const b = setup();
  await b.step("up");
  b.engine.stop();
  assert.equal(b.engine.view().quantity, 2);
});
test("Ingen simulering utanför handelsfönstret eller över återstående session", () => {
  const input = { mode: "scan", capital: 500, duration: 30 };
  assert.throws(() => scanPlan(input, time, time + 30000));
  assert.throws(() => scanPlan(input, time - 10 * 3600000, time));
  assert.throws(() => scanPlan({ ...input, live: true }, time, time + 1800000));
});
test("Skrivbordsappen avstår från relativa och ofullständiga MCP-mappar", async (t) => {
  const { serve } = await import("../server.mjs");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "terminal-invalid-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const market of ["mock", dir]) {
    const app = await serve({ dir, market, port: 0, desktop: true });
    try {
      await assert.rejects(app.desktopCall("headlines", { book: "x" }), /Anslut Avanza MCP/);
    } finally {
      await app.close();
    }
  }
});
test("En rubrikkontroll förbrukar inte användarens manuella uppslag", async () => {
  const { serve } = await import("../server.mjs");
  const { mkdtemp, rm, mkdir, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "terminal-news-"));
  const market = join(dir, "mock");
  await mkdir(join(market, "src"), { recursive: true });
  await writeFile(join(market, "src", "market.ts"), 'throw Error("Får inte laddas");');
  const app = await serve({ dir, market, port: 0, desktop: true });
  try {
    // Ogiltiga id når respektive validering men gör ingen nätverksförfrågan.
    const news = () => app.desktopCall("headlines", { book: "x" });
    const manual = () => app.desktopCall("reference", { id: "x" });
    await assert.rejects(news(), /Välj ett bolag/);
    await assert.rejects(news(), /minut/);
    await assert.rejects(manual(), /instrument saknas/);
    await assert.rejects(manual(), /minut/);
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("Nyheter utanför analysurvalet måste gälla rätt bok, marknad och kontrolltid", async () => {
  const security = { book: "123", ticker: "EX", currency: "SEK", venue: "FNSE", name: "Exempel" };
  const story = {
    timePublishedMillis: time - 200,
    newsSource: "Exempel",
    headline: "En rubrik",
    url: "https://www.placera.se/telegram/test",
  };
  const value = {
    ...security,
    period: "today",
    mic: "FNSE",
    observed: time,
    retrieved: time - 100,
    url: "https://www.avanza.se/aktier/om-aktien.html/123",
    news: [story, { ...story, timePublishedMillis: time + 5 }],
    availability: { news: true },
  };
  const result = listHeadlines(value, security, time);
  assert.equal(result.news.stories.length, 1);
  assert.equal(result.news.stories[0].title, story.headline);
  for (const other of [
    { book: "321" },
    { ticker: "XX" },
    { mic: "XSTO" },
    { currency: "EUR" },
    { name: "Annat" },
    { period: "one_month" },
    { url: "https://wrong.test/" },
    { observed: time + 1 },
    { retrieved: time - 90000 },
  ]) {
    assert.throws(() => listHeadlines({ ...value, ...other }, security, time));
  }
  for (const list of [
    { stale: true, rows: [security] },
    { stale: false, rows: [] },
  ]) {
    await assert.rejects(
      headlines("mock", { book: security.book }, { marketList: async () => list }),
      /Välj ett bolag/,
    );
  }
});
test("Ogiltig kalenderdag, nollkurs och oändlig procent kan inte visas som uppgifter", () => {
  const data = page();
  data.stocks = [
    {
      ...data.stocks[0],
      lastPrice: 0,
      nextCompanyReport: "2027-02-29",
      oneDayChangePercent: Number.MAX_VALUE,
    },
    { ...data.stocks[1], lastPrice: 0.0001, nextCompanyReport: "2028-02-29" },
  ];
  const [a, b] = parseMarket([data], time).rows;
  assert.deepEqual([a.report, a.price, a.day], [null, null, null]);
  assert.deepEqual([b.report, b.price], ["2028-02-29", 0.0001]);
});

test("Fördröjd lista ger endast kandidater, alla beslut hämtar nya priser", async () => {
  const { step } = setup({}, 960000);
  const pending = await step("up", false);
  assert.equal(pending.eligible, 2);
  assert.equal(pending.fills.length, 0);
  assert.equal(pending.history[0].listAge, 960);
  assert.equal(pending.verified, 0);
  const purchased = await step("up", true, 49.95, 50.05);
  assert.equal(purchased.verified, 1);
  assert.equal(purchased.fills[0].price, 50.05);
  assert.equal(purchased.history[0].book, "123");
  assert.equal(purchased.history[0].age, 0);
  assert.equal(purchased.history[0].pairAge, 0);
  assert.equal((await step("down", false)).quantity, 2);
  assert.equal((await step("down", true)).quantity, 0);
});
test("En gammal lista, fel börsdag eller för gamla avslut används aldrig i urvalet", async () => {
  for (const delay of [1200000, 1200001, 86400000]) {
    const v = await setup({}, delay).step("up");
    assert.equal(v.checks, 0);
    assert.equal(v.fills.length, 0);
    assert.equal(v.eligible, 0);
  }
  const b = parseMarket([page()], time);
  for (const bad of [
    { ...b, fetched: time - 91000 },
    { ...b, fetched: time + 1 },
    { ...b, stale: true },
    { ...b, expected: 3 },
    { ...b, fetched: NaN },
  ])
    assert.deepEqual(candidates(bad, time, 500), []);
});
test("Inloggad dagsrörelse, omsättning, prispar och tid granskas på nytt för köp", async () => {
  for (const input of [
    { changePercent: null },
    { changePercent: 0 },
    { changePercent: 5.1 },
    { totalVolumeTraded: 20 },
    { volumeWeightedAveragePrice: null },
    { updated: time + 1 },
    { updated: time - 31000 },
    { timeOfLast: time - 31000 },
    { sell: "50" },
  ]) {
    assert.equal((await setup(input, 950000).step("up")).fills.length, 0);
  }
  const opts = { changePercent: 1 };
  const { step } = setup(opts, 950000);
  assert.equal((await step("up")).quantity, 2);
  opts.changePercent = -1;
  opts.totalVolumeTraded = 0;
  const exit = await step("down");
  assert.equal(exit.quantity, 0);
  assert.equal(exit.fills[1].side, "sell");
});
test("Två kandidater turas om och alla tolv besluten finns i det korta passet", async () => {
  const { step } = setup({}, 950000);
  let final;
  for (let i = 0; i < 12; i++) final = await step("wait");
  assert.equal(final.history.length, 12);
  assert.equal(final.attempts, 12);
  assert.equal(final.verified, 12);
  assert.deepEqual(
    final.history.slice(0, 4).map((x) => x.book),
    ["123", "122", "123", "122"],
  );
});

test("Bolagsdata hämtar bara tillåtna nyckeltal och ger kvoter en entydig skala", () => {
  const x = page();
  x.stocks[0] = {
    ...base,
    priceBookRatio: 1.3,
    earningsPerShare: -0.5,
    dividendRatio: 0.6,
    shortSellingRatio: 0.012,
    returnOnEquity: -0.1,
    returnOnCapitalEmployed: 0.055,
    netDebtEbitdaRatio: 2,
    sales: 30,
    netProfit: 3,
    operatingCashFlow: -10,
    numberOfOwners: 210,
    ownersChangeOneMonth: 0.03,
    profitMargin: 0.1,
    accountNumber: "PRIVAT",
    ownedByUser: true,
    isFavorite: true,
  };
  x.stocks[1].numberOfOwners = -3;
  x.stocks[1].profitMargin = "0,25";
  x.stocks[1].lastPriceUpdated = time + 1;
  const { rows } = parseMarket([x], time);
  assert.deepEqual(rows[0].fund, {
    pb: 1.3,
    eps: -0.5,
    evEbit: null,
    debt: 2,
    equityDebt: null,
    roe: -10,
    roce: 5.5,
    margin: 10,
    payout: 60,
    sales: 30,
    earnings: 3,
    cash: -10,
    owners: 210,
    ownersMonth: 3,
    shorts: 1.2,
  });
  assert.doesNotMatch(JSON.stringify(rows), /PRIVAT|ownedByUser|isFavorite/);
  assert.equal(rows[1].time, null);
  assert.equal(rows[1].fund.owners, null);
  assert.equal(rows[1].fund.margin, null);
});

test("Branschprovet stämmer av id, alla listor och tre värderingar utan att öppna nätet", async () => {
  const calls = [];
  const data = (id) => {
    const p = page();
    p.filter.sectors = id ? [id] : [];
    p.filterOptions.sectors = ["8", "29"].map((value) => ({
      value,
      displayName: "Grupp " + value,
      numberOfOrderbooks: "1",
    }));
    p.stocks[0] = { ...base, lastPrice: 42, priceEarningsRatio: 14, earningsPerShare: 3 };
    if (id) {
      p.stocks = [p.stocks[id === "8" ? 0 : 1]];
      p.totalNumberOfOrderbooks = 1;
      p.filterOptions.marketPlaces[0].numberOfOrderbooks = "1";
      p.filterOptions.marketPlaces[0].children[0].numberOfOrderbooks = "1";
    }
    return p;
  };
  const summary = await inspectSectors(
    async (_, options) => {
      const [id] = JSON.parse(options.body).filter.sectors;
      calls.push(id);
      return Response.json(data(id));
    },
    async () => {},
  );
  assert.deepEqual(calls, [undefined, "8", "29"]);
  assert.deepEqual(
    [summary.stocks, summary.assigned, summary.groups, summary.sek, summary.xsto],
    [2, 2, 2, 2, 2],
  );
  assert.equal(summary.valuations, 3);
  assert.equal(summary.eps, 1);
  assert.equal(summary.requests, 3);
  await assert.rejects(
    inspectSectors(
      async (_, options) =>
        Response.json(data(JSON.parse(options.body).filter.sectors[0] ? "8" : null)),
      async () => {},
    ),
    /liststorlek/,
  );
});
