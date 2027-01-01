import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { observation, activeDesk } from "../active.mjs";
import { continuousTrial } from "../minutes.mjs";
import { dailyStudy, asOfQuote, scenario } from "../desktop/src/analysis.ts";
import { serve } from "../server.mjs";
import { stocks } from "../public/market.mjs";

const stock = stocks[0],
  book = stock.book,
  now = Date.parse("2026-12-28T10:00:00Z");
const observe = { book, mode: "observe", minutes: 2 };
const simulate = { book, mode: "paper", minutes: 30, capitalSek: 10000 };
const model = {
  fast: 5,
  slow: 20,
  feeBps: 10,
  minFeeSek: 1,
  slippageBps: 5,
  positionPct: 25,
  stopPct: 1,
  maxFills: 10,
};
function market() {
  return {
    source: "Avanza",
    book,
    ticker: stock.id,
    name: stock.name,
    currency: "SEK",
    mic: "XSTO",
    period: "today",
    resolution: "minute",
    retrieved: now - 50,
    market: { marketOpen: true, currentStatus: "OPEN" },
    freshness: "realtime",
    quote: {
      last: 101,
      timeOfLast: now - 2300,
      updated: now - 8200,
      buy: 100,
      sell: 102,
      isRealTime: true,
    },
    indicators: { sma5: 101, sma20: 98, rsi14: 55, bars: 46 },
    coverage: { gapCount: 0 },
  };
}
function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), "active-test-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  return dir;
}
function fixture(t) {
  const dir = temporary(t);
  let time = now;
  const track = [];
  const base = { dir, root: "fake", now: () => time };
  const methods = {
    watch_preview: [false, false, false],
    watch_start: [false, true, true],
    watch_status: [true, true, false],
    watch_stop: [false, true, false],
    paper_replay: [true, true, true],
    stock_research: [true, true, true],
  };
  const stub = { id: randomUUID(), spec: null, state: "starting", changes: (x) => x };
  const open = async () => ({
    getServerVersion: () => ({ name: "avanza-market" }),
    listTools: async () => ({
      tools: Object.entries(methods).map(
        ([name, [readOnlyHint, idempotentHint, openWorldHint]]) => ({
          name,
          annotations: { destructiveHint: false, readOnlyHint, idempotentHint, openWorldHint },
        }),
      ),
    }),
    async callTool({ name, arguments: args }) {
      track.push(name);
      if (name === "watch_preview") stub.spec = args;
      else if (name.startsWith("watch_")) assert.deepEqual(args, { id: stub.id });
      if (name === "watch_stop") stub.state = "stopped";
      const data =
        name === "watch_preview"
          ? {
              id: stub.id,
              spec: stub.spec,
              expires: time + 120000,
              execution: "no_bank_orders",
              model: stub.spec.mode === "paper" ? model : null,
            }
          : { id: stub.id, spec: stub.spec, state: stub.state, analysis: stub.analysis };
      return { structuredContent: stub.changes(data, name) };
    },
    async close() {},
  });
  const create = () => activeDesk({ ...base, open });
  const desk = create(),
    call = (cmd, args = {}) => desk.handle(cmd, args);
  return {
    dir,
    call,
    track,
    stub,
    methods,
    create,
    desk,
    tick: (ms) => {
      time += ms;
    },
  };
}

test("BankID kräver först en uttryckligt granskad engångsplan", async (t) => {
  const { call, track, stub } = fixture(t);
  await assert.rejects(call("start", { token: randomUUID() }));
  await assert.rejects(call("plan", { ...observe, login: "public" }));
  await assert.rejects(call("plan", { ...observe, book: "0" }));
  await assert.rejects(call("plan", { ...observe, capitalSek: 2000 }));
  assert.deepEqual(track, []);
  const p = await call("plan", observe);
  assert.equal(p.state, "preview");
  assert.notEqual(p.token, stub.id);
  assert.deepEqual(track, ["watch_preview"]);
  assert.deepEqual(stub.spec, { ...observe, login: "bankid" });
  await assert.rejects(call("start", { token: p.token, minutes: 10 }));
  const start = call("start", { token: p.token });
  await assert.rejects(call("start", { token: p.token }));
  assert.equal((await start).state, "starting");
  await assert.rejects(call("plan", observe));
  assert.equal(track.filter((s) => s === "watch_start").length, 1);
  assert.equal((await call("stop")).state, "stopped");
  assert.equal((await call("stop")).state, "stopped");
  assert.equal(track.filter((s) => s === "watch_stop").length, 1);
});
test("Utgången plan, ändrad orderbok och oväntade verktyg stoppas", async (t) => {
  const { call, tick, stub, methods, track } = fixture(t);
  const p = await call("plan", observe);
  tick(120001);
  await assert.rejects(call("start", { token: p.token }));
  assert.equal((await call("view")).state, "idle");
  stub.changes = (x) => ({ ...x, spec: { ...x.spec, book: "5269" } });
  await assert.rejects(call("plan", observe));
  stub.changes = (x) => ({ ...x, execution: "bank" });
  await assert.rejects(call("plan", observe));
  await call("stop");
  methods.watch_preview = [true, true, true];
  await assert.rejects(call("plan", observe));
  await assert.rejects(call("order", observe));
  assert.ok(!track.includes("watch_start"));
});
test("Om svaret på start tappas följs samma pass utan att starta om", async (t) => {
  const { call, stub, create, track, dir } = fixture(t);
  const { token } = await call("plan", observe);
  stub.changes = (x, cmd) => {
    if (cmd === "watch_start") throw Error("timeout");
    return x;
  };
  await assert.rejects(call("start", { token }));
  const resume = create();
  stub.state = "login";
  assert.equal((await resume.handle("view", {})).state, "login");
  await assert.rejects(resume.handle("start", { token }));
  await resume.close();
  assert.equal(track.filter((x) => x === "watch_start").length, 1);
  assert.equal(track.at(-1), "watch_stop");
  assert.equal(existsSync(join(dir, "active-watch.json")), false);
});
test("Vid förlorad startbekräftelse kan varken gammal plan eller avbrutet pass startas om", async (t) => {
  const { call, stub, track, tick, dir } = fixture(t);
  const { token } = await call("plan", observe);
  stub.state = "preview";
  const pending = await call("start", { token });
  assert.equal(pending.state, "unconfirmed");
  assert.equal(pending.token, undefined);
  await assert.rejects(call("start", { token }));
  stub.state = "interrupted";
  assert.equal((await call("view")).running, true);
  tick(45 * 60000);
  assert.equal((await call("view")).state, "unresolved");
  assert.equal(existsSync(join(dir, "active-watch.json")), false);
  assert.equal(track.filter((s) => s === "watch_start").length, 1);
});
test("Ett aktivt övningspass kontrollerar både kurs och fiktivt saldo vid varje avläsning", async (t) => {
  const { call, stub } = fixture(t);
  const { token } = await call("plan", simulate);
  await call("start", { token });
  stub.state = "active";
  stub.analysis = market();
  const start = now - 120000;
  const paper = {
    simulated: true,
    capitalSek: 10000,
    quantity: 10,
    cashSek: 8999,
    markedAt: now - 2300,
    lastSek: 101,
    equitySek: 10009,
    pnlSek: 9,
    stopped: false,
    fills: [{ at: start + 1, quantity: 10, side: "buy", priceSek: 100, feeSek: 1 }],
  };
  stub.changes = (x) => ({ ...x, start, end: start + 30 * 60000, paper });
  const current = await call("view");
  assert.equal(current.quote.freshness, "realtime");
  assert.equal(current.paper.pnlSek, 9);
  paper.cashSek = 9000;
  const rejected = await call("view");
  assert.equal(rejected.rejected, true);
  assert.equal(rejected.paper, undefined);
  assert.equal(rejected.quote, undefined);
  assert.equal((await call("stop")).running, false);
});
test("Ett stängt prov visar marknadsbilden men inga bankuppgifter eller synliga sidpriser", async (t) => {
  const { call, stub } = fixture(t);
  const { token } = await call("plan", observe);
  await call("start", { token });
  stub.analysis = { ...market(), freshness: "closed", private: "ska inte visas" };
  stub.state = "closed";
  stub.changes = (v) => ({ ...v, display: { last: 9000 }, reason: "ska inte visas" });
  const result = await call("view");
  assert.equal(result.quote.last, 101);
  assert.equal(result.quote.ask, null);
  assert.equal(result.running, false);
  assert.doesNotMatch(JSON.stringify(result), /ska inte visas|9000|display/);
  assert.ok(!JSON.stringify(result).includes(stub.id));
});
test("Fel instrument, korsade prispar och för gamla avslut hindrar realtidsmarkering", () => {
  const raw = market();
  const q = observation(raw, stock, now);
  assert.equal(q.bid, 100);
  assert.equal(asOfQuote(q, "active", now).live, true);
  assert.equal(asOfQuote(q, "active", now + 23000).pair, false);
  assert.equal(asOfQuote(q, "active", now + 29000).live, false);
  assert.equal(asOfQuote(q, "stopped", now).live, false);
  assert.equal(observation({ ...raw, quote: { ...raw.quote, sell: 99 } }, stock, now).bid, null);
  assert.equal(
    observation({ ...raw, quote: { ...raw.quote, isRealTime: false } }, stock, now).freshness,
    "unverified",
  );
  assert.equal(observation(raw, stock, now + 100000).freshness, "stale");
  for (const change of [
    { ticker: "SAND" },
    { mic: "XHEL" },
    { book: "5269" },
    { currency: "USD" },
    { retrieved: now + 1 },
    { period: "year" },
  ])
    assert.throws(() => observation({ ...raw, ...change }, stock, now));
});
test("Varken webbklient eller vanliga HTTP-anrop får använda BankID-ingången", async (t) => {
  for (const desktop of [false, true]) {
    const app = await serve({ dir: temporary(t), market: null, desktop, port: 0 });
    try {
      const r = await fetch(app.local + "/api/active/plan", {
        method: "POST",
        headers: { Origin: app.origin, "Content-Type": "application/json", "X-Terminal": "local" },
        body: JSON.stringify(observe),
      });
      assert.ok(!r.ok);
      await assert.rejects(app.desktopCall("active/plan", observe));
      if (desktop) assert.equal((await app.desktopCall("active/view", {})).linked, false);
    } finally {
      await app.close();
    }
  }
});
test("MCP-staplar med luckor saknar netto, manipulerad kassa och avgift nekas", async (t) => {
  const { stub, call } = fixture(t);
  const from = now - 1800000;
  const raw = {
    book,
    name: stock.name,
    mode: "historical",
    start: from,
    end: now,
    observations: 30,
    model,
    simulated: true,
    capitalSek: 10000,
    quantity: 10,
    cashSek: 8999,
    markedAt: now - 1,
    lastSek: 110,
    equitySek: 10099,
    pnlSek: 99,
    stopped: false,
    fills: [{ at: from, quantity: 10, side: "buy", priceSek: 100, feeSek: 1 }],
    coverage: {
      continuous: true,
      observations: 30,
      gapCount: 0,
      firstAt: from,
      lastAt: now - 60000,
    },
  };
  stub.changes = () => raw;
  assert.equal((await call("replay", simulate)).paper.pnlSek, 99);
  raw.coverage.gapCount = 1;
  assert.equal((await call("replay", simulate)).paper, null);
  raw.coverage.gapCount = 0;
  raw.pnlSek = 9999;
  await assert.rejects(call("replay", simulate));
  raw.pnlSek = 99;
  raw.fills[0].feeSek = 0;
  await assert.rejects(call("replay", simulate));
});

const round = Date.parse("2026-12-28T16:25:00Z");
const minute = 60000;
function day(until = round) {
  const bars = Array.from({ length: 51 }, (_, i) => {
    const price = i === 20 ? 110 : i >= 24 ? 95 : 100;
    return { timestamp: until + (i - 51) * minute, open: 100, high: 110, low: 95, close: price };
  });
  return {
    ...market(),
    url: "https://www.avanza.se/aktier/om-aktien.html/" + book,
    bars,
    retrieved: until + 15 * minute,
    quote: { timeOfLast: until + 4 * minute },
  };
}
test("Före auktion används 21 tidigare minuter och 30 nya med avslut tidigast nästa öppning", () => {
  const history = day();
  const report = continuousTrial(history, simulate, history.retrieved);
  assert.equal(report.complete, true);
  assert.deepEqual(report.missing, []);
  assert.equal(report.until, round);
  assert.equal(report.prelude, 21);
  assert.equal(report.observations, 30);
  assert.equal(report.paper.fills[0].at, round - 30 * minute);
  assert.equal(report.paper.fills[0].priceSek, 100.05);
  assert.equal(report.paper.fills[0].quantity, 24);
  assert.equal(report.paper.fills[1].side, "sell");
  assert.equal(report.paper.quantity, 0);
  assert.equal(report.paper.fills[1].priceSek, 99.95);
  assert.equal(report.paper.pnlSek, -7.21);
  const changed = day();
  changed.bars[21].close = 95;
  assert.deepEqual(
    continuousTrial(changed, simulate, changed.retrieved).paper.fills[0],
    report.paper.fills[0],
  );
});
test("En stängningsauktion förändrar inte provet och ett saknat pris fylls aldrig i", () => {
  const raw = day();
  const baseline = continuousTrial(raw, simulate, raw.retrieved);
  raw.bars.push({ timestamp: round + 4 * minute, open: 150, close: 500, high: 500, low: 150 });
  assert.deepEqual(continuousTrial(raw, simulate, raw.retrieved), baseline);
  for (const i of [1, 20, 23, 50]) {
    const missing = structuredClone(raw);
    missing.bars.splice(i, 1);
    const result = continuousTrial(missing, simulate, raw.retrieved);
    assert.equal(result.paper, null);
    assert.deepEqual(result.missing, [raw.bars[i].timestamp]);
  }
  raw.bars[1].timestamp = raw.bars[0].timestamp;
  assert.throws(() => continuousTrial(raw, simulate, raw.retrieved));
});
test("Svensk halvdag och sommartid flyttar fönstret, ingen förväxling med heldag", () => {
  for (const end of ["2026-12-28T16:25:00Z", "2026-06-22T15:25:00Z", "2026-04-30T10:55:00Z"]) {
    const at = Date.parse(end),
      raw = day(at);
    assert.equal(continuousTrial(raw, simulate, raw.retrieved).until, at);
  }
});
test("Historik från fel bolag, handelsdag eller tidszon avvisas", () => {
  const raw = day();
  for (const fields of [
    { ticker: "SAND" },
    { quote: { timeOfLast: now - 86400000 } },
    { mic: "XLON" },
    { resolution: "day" },
    { name: "Avanza" },
    { url: "https://example.invalid/" },
  ]) {
    assert.throws(() => continuousTrial({ ...raw, ...fields }, simulate, raw.retrieved));
  }
  const weekend = day(round - 86400000);
  assert.throws(() => continuousTrial(weekend, simulate, weekend.retrieved));
});
const dates = Array.from({ length: 100 }, (_, i) =>
  new Date(now + i * 86400000).toISOString().slice(0, 10),
);
test("Dagsanalysen mäter förändring mot rätt bas och jämför endast separata perioder", () => {
  const prices = dates.map((_, i) => 100 + i);
  const basket = dates.map((_, i) => 2 * i);
  const d = dailyStudy(prices, dates, basket);
  assert.equal(d.size, 16);
  assert.equal(d.history.positive, 16);
  assert.equal(d.fast, 197);
  assert.equal(d.slow, 189.5);
  assert.ok(Math.abs(d.relative20 - 100 * (199 / 179 - 298 / 258)) < 1e-8);
  assert.equal(d.series.length, 60);
  assert.equal(dailyStudy(prices, dates, []).relative20, null);
  assert.equal(dailyStudy(prices.slice(0, 40), dates.slice(0, 40), []).history, null);
});
test("Använd aldrig saknade eller dubblerade dagar som en mätpunkt", () => {
  assert.equal(dailyStudy([100, 0], dates.slice(0, 2), []), null);
  assert.equal(dailyStudy([100, 90], [dates[0], dates[0]], []), null);
  assert.equal(dailyStudy([100, 90], ["2026-02-28", "2026-02-31"], []), null);
  const flat = dailyStudy(
    dates.map(() => 50),
    dates,
    [],
  );
  assert.equal(flat.volatility, 0);
  assert.equal(flat.history.positive, 0);
  assert.equal(flat.history.median, 0);
});
test("Båda sidors kostnader och minsta pris för nollresultat beräknas i ören", () => {
  const zero = scenario(100, 10000, 4, 2, 0, 0);
  assert.deepEqual(
    [zero.qty, zero.loss, zero.gain, zero.ratio, zero.flat, zero.breakEven],
    [100, -400, 200, 0.5, 0, 100],
  );
  const r = scenario(100, 10000, 2, 4, 1, 5);
  assert.equal(r.qty, 99);
  assert.equal(r.flat, -11.9);
  assert.equal(r.breakEven, 100.14);
  for (const [entry, budget] of [
    [NaN, 999],
    [100, 99],
    [1, 1e15],
    [Infinity, 1000],
  ])
    assert.equal(scenario(entry, budget, 2, 4, 1, 5), null);
});
