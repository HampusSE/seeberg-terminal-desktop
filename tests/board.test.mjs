import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { panel, calendar, trial, candles } from "../trial.mjs";
import { inbox, reports, record, radar } from "../radar.mjs";
import { monitor } from "../monitor.mjs";
import { startTest, sweep, advance, inspect, openWindow } from "../intraday.mjs";
import { valuation, rankCards, breakdown } from "../public/scenario.mjs";
import { serve } from "../server.mjs";

const s = panel[1],
  at = Date.parse("2026-12-28T11:00:00Z");
const daily = calendar.map((date) => ({
  timestamp: Date.parse(date + "T10:00:00Z"),
  open: 100,
  close: 100,
}));
function raw(stock = s, t = at) {
  return {
    book: stock.book,
    ticker: stock.id,
    mic: "XSTO",
    currency: "SEK",
    observed: t,
    retrieved: t - 1500,
    market: { marketOpen: true, currentStatus: "OPEN", todayClosingTime: "17:30:00" },
    freshness: "realtime",
    quote: {
      isRealTime: true,
      updated: t - 1000,
      timeOfLast: t - 2000,
      totalVolumeTraded: 100000,
      buy: 99.95,
      sell: 100.05,
      last: 100,
    },
    depth: {
      at: t - 2000,
      levels: [
        { buySide: { price: 99.95, volume: 6000 }, sellSide: { price: 100.05, volume: 6000 } },
        { buySide: { price: 99.9, volume: 5000 }, sellSide: { price: 100.1, volume: 5000 } },
      ],
    },
    depthQuality: { status: "ordered", timing: "recent_observation" },
    daily,
    availability: { reports: true, rejectedReports: 0 },
    reports: [
      { financialYear: 2026, reportPeriod: "Q2", highlights: ["Orderingång och resultat"] },
      {
        financialYear: 2026,
        reportPeriod: "Q3",
        callAt: "2026-10-19T13:00Z",
        highlights: ["Orderingång och ökad marginal", "Starkare kassaflöde"],
      },
    ],
    events: [{ type: "ANNUAL_REPORT", isConfirmed: true, date: "2027-01-21" }],
  };
}
function item(stock = s, t = at) {
  return {
    raw: raw(stock, t),
    q: {
      id: stock.id,
      book: stock.book,
      observed: t,
      at: t - 2000,
      last: 100,
      ratios: { priceEarningsRatio: 20 },
      status: "Test",
      news: {
        stories: [
          {
            id: "1",
            at: at - 3600000,
            updated: at - 3600000,
            title: "Stor order",
            url: null,
            publisher: "Test",
          },
        ],
      },
    },
  };
}
const bundle = () => panel.map((v) => ({ id: v.id, book: v.book, bars: candles(daily, at) }));
function temp() {
  const dir = mkdtempSync(join(tmpdir(), "seeberg-radar-"));
  return {
    dir,
    path: join(dir, "test.sqlite"),
    clean: () => rmSync(dir, { recursive: true, force: true }),
  };
}
test("Låst panel med riktiga kalendergränser, oförändrad kurs och kostnad per affär", () => {
  const a = trial(bundle(), true);
  assert.equal(a.runs.length, 4);
  assert.equal(a.passed, false);
  const [first, stress, check] = a.runs;
  assert.equal(first.signals[0].length, 23);
  assert.equal(check.signals[0].length, 24);
  assert.equal(first.result.orders, 0);
  assert.equal(first.result.net, 0);
  assert.equal(first.benchmark.orders, 20);
  assert.equal(first.benchmark.net, -11900);
  assert.equal(first.benchmark.cost, 11900);
  assert.equal(stress.benchmark.cost, 23800);
  assert.equal(first.worst, 10710);
  assert.deepEqual(first.gates, { positive: false, beats: true, drawdown: true, robust: true });
  assert.equal(check.curve.at(-1).date, "2026-12-23");
  assert.equal(check.result.exposure, 0);
});
test("Skillnad före kostnad och kostnadseffekt summerar till gapet med oförändrade avslut", () => {
  for (const r of trial(bundle(), true).runs) {
    const b = breakdown(r);
    assert.equal(b.before, 0);
    assert.equal(b.costEffect, r.gap);
    assert.deepEqual([b.better, b.worse, b.even], [10, 0, 0]);
    r.components[0].edge++;
    assert.throws(() => breakdown(r));
  }
});

test("Signal från avslutad månad handlar först vid nästa öppning och delen efter brytdatum ändrar inte utvecklingen", () => {
  const d = bundle();
  for (const r of d) {
    const b = r.bars.find((v) => v.date === "2023-01-31");
    b.close = 10001;
    r.bars.find((v) => v.date === "2023-02-01").open = 10500;
  }
  const a = trial(d);
  const trades = a.runs[0].signals[0];
  assert.deepEqual(trades[0], {
    id: panel[0].id,
    date: "2023-02-01",
    from: "2022-01-31",
    through: "2023-01-31",
    own: true,
    delta: 95,
    price: 10500,
  });
  assert.equal(trades[1].delta, -95);
  assert.equal(a.runs[0].result.orders, 20);
  for (const r of d) r.bars.at(-1).close = 12000;
  assert.deepEqual(trial(d), a);
  const full = trial(d, true);
  assert.equal(full.runs[2].result.net, 0);
  assert.ok(full.runs[2].benchmark.net > 0);
});
test("Stigande serie ger samma köp som jämförelsen utan ny avgift varje månad", () => {
  const a = bundle();
  for (const r of a)
    r.bars.forEach((v, i) => {
      v.open += i;
      v.close += i;
    });
  for (const r of trial(a, true).runs) {
    assert.deepEqual(r.result, r.benchmark);
    assert.equal(r.gap, 0);
    assert.equal(r.passed, false);
    assert.equal(r.result.orders, 20);
    assert.equal(r.result.exposure, 100);
    assert.equal(r.signals[0].filter((x) => x.delta > 0).length, 1);
  }
});
test("En enda bärare av meravkastningen räcker inte", () => {
  const d = bundle();
  for (const [k, r] of d.entries()) {
    if (k === 0) r.bars.at(-1).close = 8000;
    else
      r.bars.forEach((v, i) => {
        v.open += i;
        v.close += i;
      });
  }
  const r = trial(d, true).runs[2];
  assert.ok(r.gap > 0);
  assert.equal(r.worst, 0);
  assert.equal(r.gates.robust, false);
  assert.equal(
    r.components.reduce((a, b) => a + b.edge, 0),
    r.gap,
  );
});
test("Fel bok, tomt urval, dubbla datum, helgdagsfel, luckor, extrema hopp och omvända tidsstämplar stoppar", () => {
  const a = bundle();
  assert.throws(() => trial(a.slice(1), true));
  assert.throws(() => trial([...a.slice(1), a[1]], true));
  for (const patch of [{ date: "2022-02-01" }, { open: 0 }, { close: NaN }, { close: 13500 }]) {
    const first = a[0].bars[0];
    a[0].bars[0] = { ...first, ...patch };
    assert.throws(() => trial(a));
    a[0].bars[0] = first;
  }
  for (const item of a) item.bars.splice(300, 1);
  assert.throws(() => trial(a, true));
  assert.throws(() => candles([daily[0], daily[0]], at));
  assert.throws(() => candles([{ ...daily[0], open: null }], at));
  assert.throws(() => candles([daily[1], daily[0]], at));
  assert.throws(() => candles([{ ...daily[0], timestamp: at + 1 }], at));
});
test("Analys av rapportteman skiljer publicering, presentation, tidsordning och tvetydiga perioder", () => {
  const x = raw();
  x.reports.push(x.reports[0], {
    financialYear: 2026,
    reportPeriod: "Q4",
    publishedAt: "2027-02-05",
    highlights: ["Ny prognos"],
  });
  const r = reports(x, at);
  assert.equal(r.rejected, 2);
  assert.equal(r.rows[0].published, null);
  assert.equal(r.rows[0].period, "2026 Q3");
  assert.deepEqual(r.rows[0].added, ["Marginal", "Kassaflöde"]);
  assert.deepEqual(r.rows[0].shared, ["Efterfrågan"]);
  const input = item();
  input.raw.events.push({ date: "2027-01-10", type: "INTERIM_REPORT", isConfirmed: false });
  assert.equal(record(s, input.q, input.raw).event, "2027-01-21");
  assert.throws(() => record(s, input.q, { ...input.raw, ticker: "VOLV A" }));
});
test("Nyheter behåller alla berörda aktier, tar bort exakta dubbletter och överlever källavbrott", () => {
  const { q, raw: x } = item();
  const a = record(s, q, x);
  assert.equal(a.newCount, null);
  const b = record(s, { ...q, observed: at + 1 }, x, a);
  assert.equal(b.newCount, 0);
  const c = record(s, { ...q, observed: at + 2, news: null }, x, b);
  assert.equal(c.newsOk, false);
  assert.equal(c.news.length, 1);
  assert.equal(c.newsAt, at + 1);
  const other = item(panel[3]);
  const v = inbox([a, record(panel[3], other.q, other.raw)]);
  assert.equal(v.input, 2);
  assert.equal(v.duplicates, 1);
  assert.equal(v.stories.length, 1);
  assert.deepEqual(v.stories[0].books, [s.book, panel[3].book]);
  assert.equal(v.stories[0].theme, "Order");
});
test("Kalkylen går inte vidare med negativt P/E, bank, substansbolag eller gammal kurs", () => {
  const { q, raw: x } = item(),
    c = record(s, q, x),
    p = { growth: 8, required: 8, exit: 20 };
  assert.equal(valuation(c, p, at).gap, 0);
  assert.ok(valuation(c, p, at).stressed < 0);
  for (const d of [
    { ...c, id: "SEB A" },
    { ...c, id: "INVE B" },
    { ...c, ratios: { priceEarningsRatio: -3 } },
    { ...c, at: at - 9e7 },
  ])
    assert.ok(valuation(d, p, at).reason);
  assert.deepEqual(
    rankCards(
      [
        { id: "EVO", book: "549768" },
        { ...c, book: "5269" },
        { ...c, book: "5234", id: "ATCO A" },
      ],
      p,
      at,
    ).map((r) => r.book),
    ["5234", "5269", "549768"],
  );
});
test("Historik fryses per instrument, överlever omstart och kontrollperioden öppnas sist", () => {
  const tmp = temp();
  let db = radar(tmp.path);
  try {
    for (const v of panel) {
      const { q, raw: x } = item(v);
      db.save(v, q, x);
    }
    assert.equal(db.view().ready.length, 10);
    assert.throws(() => db.run(true), /utvecklingsperioden/);
    const first = db.run(false);
    db.close();
    db = radar(tmp.path);
    const { q, raw: x } = item(s, at + 50);
    x.daily = daily.slice(2);
    db.save(s, q, x);
    assert.deepEqual(db.run(false), first);
    assert.equal(db.run(true).runs.length, 4);
    assert.equal(db.view().test.complete, true);
    assert.equal(db.view().test.passed, false);
  } finally {
    db.close();
    tmp.clean();
  }
});
test("Ändrad fryst historik stoppas innan beräkning", () => {
  const tmp = temp();
  const db = radar(tmp.path);
  try {
    const first = item();
    db.save(s, first.q, first.raw);
    const external = new DatabaseSync(tmp.path);
    try {
      external.exec("UPDATE candles SET digest='changed'");
    } finally {
      external.close();
    }
    assert.throws(() => db.run(false), /ändrats/);
  } finally {
    db.close();
    tmp.clean();
  }
});
test("Realtid kräver aktuell och samstämmig öppen marknad, fullständigt djup och rätt tid", () => {
  assert.ok(inspect(s, raw(), at).ok);
  const edge = raw();
  edge.quote.updated -= 6000;
  assert.equal(inspect(s, edge, at).ok, true);
  for (const change of [
    (x) => (x.book = "1234"),
    (x) => (x.currency = "USD"),
    (x) => (x.freshness = "delayed"),
    (x) => (x.quote.isRealTime = false),
    (x) => (x.quote.buy = 99.92),
    (x) => (x.market.marketOpen = false),
    (x) => (x.market.currentStatus = "CLOSED"),
    (x) => (x.market.todayClosingTime = "13:00:00"),
    (x) => (x.quote.updated -= 6001),
    (x) => (x.retrieved -= 45000),
    (x) => (x.quote.timeOfLast = at + 1),
    (x) => (x.depth.at = at - 32000),
    (x) => (x.depthQuality.timing = "stale"),
    (x) => x.depth.levels.reverse(),
    (x) => (x.depth.levels[0].sellSide.price = 99),
    (x) => (x.depth.levels[1].buySide.volume = 0),
    (x) => (x.depth.levels[0].buySide.price = 99.951),
    (x) => (x.depth = null),
    (x) => (x.depth.levels = []),
    (x) => (x.market = null),
  ]) {
    const x = raw();
    change(x);
    assert.equal(inspect(s, x, at).ok, false, String(change));
  }
  for (const time of [
    "2026-12-24T11:00Z",
    "2026-12-28T16:25Z",
    "2027-01-05T11:51Z",
    "2027-04-04T10:00Z",
    "2028-01-03T11:00Z",
  ])
    assert.equal(openWindow(Date.parse(time)), false);
  assert.equal(openWindow(Date.parse("2027-01-05T11:40Z")), true);
  assert.equal(openWindow(Date.parse("2027-01-05T11:40Z"), 13), false);
});
function picture(i) {
  const t = at + i * 61000,
    x = raw(s, t);
  x.quote.totalVolumeTraded += i;
  x.quote.last += i * 0.01;
  return inspect(s, x, t);
}
test("Orderprov med fördröjt köp, begränsad volym, delavslut och båda avgifterna", () => {
  const state = startTest(s.book, at);
  advance(state, picture(1));
  advance(state, picture(2));
  assert.equal(state.stage, "buy");
  assert.equal(state.qty, 0);
  advance(state, picture(3));
  assert.equal(state.qty, 99);
  const limited = picture(4);
  limited.bids = limited.bids.slice(0, 1);
  advance(state, limited);
  assert.equal(state.qty, 39);
  assert.equal(state.net, null);
  advance(state, picture(5));
  assert.equal(state.closed, true);
  assert.equal(state.qty, 0);
  const net = state.net;
  assert.equal(state.cost, 300 + 99 * 6 + 99 * 5);
  assert.equal(net, -(99 * 10 + 39 * 5 + state.cost));
  advance(state, picture(6));
  assert.equal(state.net, net);
  assert.equal(sweep([{ price: 10, volume: 99 }], true, 10000, 300).qty, 0);
});
test("Återspelning, luckor eller avbrott ger aldrig ett påhittat avslut", () => {
  for (const bad of [picture(3), picture(6), { ok: false, reason: "Avbrott" }]) {
    const state = startTest(s.book, at);
    for (const i of [1, 2, 3]) advance(state, picture(i));
    advance(state, bad);
    assert.equal(state.closed, true);
    assert.equal(state.net, null);
    assert.ok(state.qty > 0);
  }
});
function setup(t, read) {
  let now = at;
  const store = radar(":memory:");
  const client = monitor({ store, read, available: () => 0, linked: true, now: () => now });
  t.after(() => client.close());
  return {
    ...client,
    move: (ms) => {
      now += ms;
    },
    view: () => client.handle("view", {}),
    prepare: async (p) => {
      const { ticket } = await client.handle("plan", p);
      return { ticket };
    },
  };
}
test("Bevakning kräver förhandsvisning, har tidsgräns, återförsök och säkert stopp vid pågående hämtning", async (t) => {
  let unlock,
    calls = 0;
  const client = setup(t, async (v) => {
    calls++;
    await new Promise((r) => (unlock = r));
    return item(v);
  });
  const ticket = await client.prepare({ kind: "news", rounds: 1 });
  await client.tick();
  assert.equal(calls, 0);
  await client.handle("start", ticket);
  await client.handle("start", ticket);
  const first = client.tick();
  await client.tick();
  assert.equal(calls, 1);
  await client.handle("stop", ticket);
  unlock();
  await first;
  assert.equal((await client.view()).cards.length, 0);
  await client.handle("start", ticket);
  await client.tick();
  assert.equal(calls, 1);
  const expired = await client.prepare({ kind: "news", rounds: 1 });
  client.move(120001);
  await assert.rejects(client.handle("start", expired));
});
test("Tre nyhetsrundor hämtar tio bolag vardera utan rusning mellan ronderna", async (t) => {
  let n = 0;
  const client = setup(t, async (s) => item(s, at + ++n));
  const ticket = await client.prepare({ kind: "news", rounds: 3 });
  await client.handle("start", ticket);
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 10; i++) {
      await client.tick();
      await client.tick();
      client.move(61000);
    }
    assert.equal(n, (round + 1) * 10);
    await client.tick();
    assert.equal(n, (round + 1) * 10);
    client.move(3600000 - 610000);
  }
  const v = await client.view();
  assert.equal(v.job.log.length, 30);
  assert.ok(v.job.finished);
  assert.equal(v.cards.length, 10);
  assert.equal(v.inbox.stories.length, 1);
  assert.equal(v.inbox.duplicates, 9);
  assert.equal(v.cards[0].newCount, 0);
});
test("Monitor stoppar på fördröjd marknad utan att skapa affär", async (t) => {
  const client = setup(t, async (v) => {
    const row = item(v);
    row.raw.freshness = "delayed";
    return row;
  });
  const ticket = await client.prepare({ kind: "live", book: s.book });
  await client.handle("start", ticket);
  await client.tick();
  const v = await client.view();
  assert.ok(v.job.finished);
  assert.equal(v.job.test.qty, 0);
  assert.equal(v.job.test.net, null);
  assert.equal(v.cards.length, 0);
});
test("Ingen extern åtkomst eller godtyckliga anrop till bevakningen", async () => {
  for (const hosted of [true, false]) {
    const tempDir = temp(),
      privateURL = "https://test.example.ts.net",
      allowedUser = "demo";
    const app = await serve({
      dir: tempDir.dir,
      port: 0,
      market: null,
      ai: false,
      ...(hosted ? { privateURL, allowedUser } : {}),
    });
    try {
      const post = (path, body = {}) =>
        fetch(app.local + "/api/board/" + path, {
          method: "POST",
          headers: {
            origin: app.origin,
            "Tailscale-User-Login": "demo",
            "X-Terminal": "local",
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        });
      assert.equal((await post("view")).status, hosted ? 403 : 200);
      assert.equal((await post("plan", { kind: "news", rounds: 1 })).status, hosted ? 403 : 400);
      assert.equal((await post("lookup", { book: s.book, url: "x" })).status, hosted ? 403 : 400);
      assert.equal((await post("trial", { complete: true })).status, hosted ? 403 : 400);
      const page = await fetch(app.local + "/bevakning", {
        headers: { "Tailscale-User-Login": "demo" },
      });
      assert.equal(page.status, hosted ? 404 : 200);
    } finally {
      app.close();
      tempDir.clean();
    }
  }
});
