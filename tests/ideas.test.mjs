import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ideas } from "../ideas.mjs";
import {
  scenarios,
  rank,
  stockholm,
  windowFor,
  trade,
  score,
  cohort,
  hurdle,
} from "../public/decision.mjs";
import { stocks } from "../public/market.mjs";
import { comparison } from "../market-link.mjs";
import { serve } from "../server.mjs";
import { dailyBars, researchFrom } from "../evidence.mjs";
const s = stocks[0],
  day = "2026-12-28",
  now = Date.parse(day + "T12:00Z");
const dates = ["2026-12-29", "2026-12-30", "2027-01-04", "2027-01-05", "2027-01-07", "2027-01-08"];
const prices = [100, 99, 102, 108, 100, 105],
  closed = Date.parse("2027-01-09T12:00Z");
const fees = { budget: 1000000, fee: 100, bps: 5 };
const draft = (over = {}) => ({
  request: randomUUID(),
  id: s.id,
  thesis: "Test i minnet",
  against: "Pröva på nytt",
  source: "Syntetiskt prov",
  start: dates[0],
  end: dates.at(-1),
  buy: true,
  horizon: 5,
  prob: 65,
  ai: null,
  ...fees,
  ...over,
});
const history = () => ({
  book: s.book,
  observed: closed,
  bars: dates.map((date, i) => ({ date, close: prices[i] })),
});
function temp() {
  const dir = mkdtempSync(join(tmpdir(), "seeberg-ideas-"));

  return dir;
}
test("Stockholmsdatum vid midnatt, sommartid, helger och halvdagar", () => {
  assert.equal(stockholm(Date.parse("2026-06-01T22:00Z")), "2026-06-02");
  assert.equal(stockholm(Date.parse("2026-12-28T22:59Z")), day);
  assert.deepEqual(windowFor(day, 5), dates);
  assert.equal(windowFor("2027-03-25", 5)[0], "2027-03-30");
  assert.equal(windowFor("2026-06-18", 20)[0], "2026-06-22");
  assert.equal(windowFor("2027-06-24", 60)[0], "2027-06-28");
  for (const a of [
    ["2026-02-29", 5],
    ["2025-12-31", 5],
    ["2027-11-25", 60],
    [day, 4],
  ])
    assert.equal(windowFor(...a), null);
});
test("hela aktier, båda avgifterna och minsta pris för nollresultat", () => {
  const t = trade(10000, 10500, fees);
  assert.deepEqual([t.qty, t.gross, t.costs, t.net, t.target], [99, 49500, 1289, 48211, 10014]);
  assert.equal(trade(10000, 10000, { ...fees, fee: 0, bps: 0 }).net, 0);
  assert.equal(trade(10000, 10000, { ...fees, budget: 10000 }), null);
  for (const p of [13, 999, 10000, 15645, 99999])
    for (const fee of [0, 1, 199, 3900])
      for (const bps of [0, 1, 5, 21, 1000]) {
        const f = { ...fees, fee, bps },
          z = trade(p, p, f);
        assert.ok(trade(p, z.target, f).net >= 0);
        assert.ok(trade(p, z.target - 1, f).net < 0);
        const cost = (q) =>
          BigInt(q) * (BigInt(p) + (BigInt(p) * BigInt(bps) + 9999n) / 10000n) + BigInt(fee);
        assert.ok(cost(z.qty) <= 1000000n && cost(z.qty + 1) > 1000000n);
      }
  for (const p of [NaN, Infinity, -1, 0, 1.3, 1e11]) assert.equal(trade(p, 100, fees), null);
});
test("låst idé kan återförsökas men inte justeras eller dubbleras efter omstart", (t) => {
  let at = now;
  const dir = temp(),
    path = join(dir, "journal.sqlite");
  let j = ideas(path, () => at);
  const a = draft();
  j.register(a);
  assert.throws(() => j.register(draft()), /redan/);
  assert.throws(() => j.register({ ...a, prob: 20 }), /annan idé/);
  for (const patch of [
    { request: "fel" },
    { id: "fake" },
    { end: "2027-01-07" },
    { book: "5247" },
    { start: day },
    { budget: 1 },
    { fee: fees.budget },
    { thesis: " " },
    { registered: now },
    { result: {} },
    { prob: 101 },
    { ai: 1.2 },
    { buy: 1 },
    { bps: -1 },
  ]) {
    assert.throws(() => j.register(draft(patch)));
  }
  j.close();
  at = closed;
  j = ideas(path, () => at);
  t.after(() => {
    j.close();
    rmSync(dir, { recursive: true, force: true });
  });
  j.register(a);
  assert.equal(j.view().rows.length, 1);
  assert.equal(j.view().rows[0].registered, now);
  assert.equal(j.lookup({ id: s.id }).book, s.book);
  assert.throws(() => j.register(draft()), /Datum/);
  assert.equal(j.settle(s, history()), 1);
  j.register(a);
  assert.throws(() => j.lookup({ id: s.id }));
});
test("inget förtida facit, ingen interpolering och inga förändringar efter rättning", (t) => {
  let at = now;
  const j = ideas(":memory:", () => at);
  t.after(() => j.close());
  j.register(draft());
  assert.throws(() => j.lookup({ id: s.id }));
  assert.equal(j.settle(s, history()), 0);
  at = closed;
  const h = history();
  for (const obj of [
    null,
    { ...h, observed: closed - 86400000 },
    { ...h, book: "5269" },
    { ...h, bars: h.bars.slice(1) },
    { ...h, bars: h.bars.filter((_, i) => i !== 3) },
    { ...h, bars: [...h.bars, h.bars[5]] },
    { ...h, bars: h.bars.map((b, i) => (i === 1 ? { ...b, close: NaN } : b)) },
  ]) {
    assert.equal(j.settle(s, obj), 0);
  }
  assert.equal(j.view().rows[0].result, null);
  assert.equal(j.settle(s, h), 1);
  h.bars[5].close = 0.1;
  assert.equal(j.settle(s, h), 0);
  assert.equal(j.view().rows[0].result.trade.net, 48211);
  at += 500;
  const next = windowFor(stockholm(at), 5);
  j.register(draft({ start: next[0], end: next.at(-1) }));
  assert.deepEqual(j.view().rows[0].prior, { n: 1, prob: 100 });
  assert.equal(j.view().rows[1].prior, null);
});
test("saknad köpkraft visas, öresavrundning blir decimal och tomma köp ger ingen poäng", (t) => {
  let at = now;
  const j = ideas(":memory:", () => at);
  t.after(() => j.close());
  j.register(draft({ budget: 10000 }));
  at = closed;
  const h = history();
  h.bars.at(-1).close = 1.005;
  j.settle(s, h);
  const rows = j.view().rows;
  assert.equal(rows[0].result.to.ore, 101);
  assert.equal(score(rows).unfilled, 1);
  assert.equal(score(rows).brier, null);
});
test("samma utvärderade fall för prognoser, köp och kassa med fasta intervall", () => {
  const rows = [
    { prob: 0, ai: 100, buy: false, result: { trade: { net: -30, pct: -3 } } },
    { prob: 100, buy: true, result: { trade: { net: 40, pct: 4 } } },
    { prob: 50, buy: false, prior: { n: 2, prob: 100 }, result: { trade: { net: 0, pct: 0 } } },
    { prob: 20, ai: 50, result: null },
  ];
  const r = score(rows);
  assert.deepEqual(
    [r.total, r.n, r.pairs, r.buy, r.self, r.ai, r.priorPairs, r.priorScore, r.ownScore],
    [4, 3, 1, 1, 0, 1, 1, 1, 0.25],
  );
  assert.equal(r.brier, 0.25 / 3);
  assert.equal(r.difference, 1);
  assert.equal(r.always, 1 / 3);
  assert.deepEqual(
    r.bins.map((b) => b.n),
    [1, 0, 1, 0, 1],
  );
  assert.equal(score([]).average, null);
});
test("övningar sparas aldrig, svar kan upprepas men inte ändras och fall går ut", async (t) => {
  let at = now;
  const j = ideas(":memory:", () => at);
  t.after(() => j.close());
  const a = await j.begin({ real: false });
  assert.deepEqual(await j.begin({ real: false }), a);
  const input = { token: a.token, buy: true, prob: 32 },
    r = j.finish(input);
  assert.equal(r.result.line.length, 66);
  assert.deepEqual(j.finish(input), r);
  assert.throws(() => j.finish({ ...input, prob: 99 }));
  assert.equal(j.view().practice.length, 0);
  const b = await j.begin({ real: false });
  at = b.expires;
  assert.throws(() => j.finish({ ...input, token: b.token }), /gått ut/);
});
test("historiskt fall döljer identitet och alla framtidskurser, referensen använder endast kända dagar", async (t) => {
  const j = ideas(":memory:", () => closed);
  t.after(() => j.close());
  const series = Array.from({ length: 66 }, (_, i) => ({
    date: stockholm(now - (66 - i) * 86400000),
    close: i < 60 ? 200 - i : i === 65 ? 400 : 100,
  }));
  await assert.rejects(j.begin({ real: true }, async () => ({ book: "fel", bars: series })));
  const load = async (stock) => ({ book: stock.book, bars: series, observed: closed });
  const a = await j.begin({ real: true }, load);
  assert.deepEqual(Object.keys(a).sort(), [
    "bps",
    "budget",
    "expires",
    "fee",
    "line",
    "real",
    "token",
  ]);
  assert.equal(a.line.length, 60);
  assert.equal(a.line.at(-1), 70.5);
  assert.equal(j.view().practice.length, 0);
  const reply = { token: a.token, buy: true, prob: 100 };
  assert.throws(() => j.finish({ ...reply, book: "5247" }));
  const result = j.finish(reply).result;
  assert.deepEqual(result.prior, { prob: 0, n: 10 });
  assert.equal(result.line.at(-1), 200);
  assert.ok(result.trade.net > 0);
  j.finish(reply);
  assert.equal(j.view().practice.length, 1);
  assert.equal(score(j.view().practice).priorScore, 1);
});
test("jämförelsen kräver exakt sex identiteter, datum, valuta, färsk hämtning och täckning", () => {
  const firstAt = now - 365 * 86400000,
    lastAt = now - 10000;
  const matches = cohort.map((book) => {
    const v = stocks.find((t) => t.book === book);
    return {
      book,
      ticker: v.id,
      name: v.name,
      source: "https://www.avanza.se/aktier/om-aktien.html/" + book,
      mic: "XSTO",
      currency: "SEK",
      resolution: "day",
      firstAt,
      lastAt,
      retrieved: now - 10,
      changePct: 1,
      coverage: { firstAt, lastAt, observations: 251 },
    };
  });
  const a = { period: "one_year", requested: 6, matches, aligned: true, failed: [], excluded: [] };
  const rows = comparison(a, now).rows;
  assert.equal(rows.length, 6);
  assert.equal(rows[0].pe, null);
  for (const patch of [
    { ticker: "SAND" },
    { mic: "XLON" },
    { currency: "EUR" },
    { name: "Fel" },
    { source: "https://example.org" },
    { firstAt: firstAt - 1 },
    { coverage: null },
    { lastAt: now },
    { retrieved: now - 99000 },
    { changePct: NaN },
    { book: "5269" },
  ])
    assert.throws(() =>
      comparison({ ...a, matches: [{ ...matches[0], ...patch }, ...matches.slice(1)] }, now),
    );
  assert.throws(() => comparison({ ...a, failed: ["5247"] }, now));
  const sorted = rank(
    [
      { book: "5234", pe: null },
      { book: "5269", pe: 1 },
      { book: "5247", pe: 1 },
      { book: "5471", pe: 2 },
    ],
    "pe",
    false,
  );
  assert.deepEqual(
    sorted.map((r) => r.book),
    ["5471", "5247", "5269", "5234"],
  );
});
test("en majoritet rätt kan ge förlust trots nollcourtage", (t) => {
  const levels = { entry: 10000, high: 10200, low: 9600 },
    zero = { ...fees, fee: 0, bps: 0 };
  const x = scenarios(levels, zero, 60);
  assert.deepEqual([x.qty, x.gain, x.loss, x.expected], [100, 20000, -40000, -4000]);
  assert.ok(Math.abs(x.threshold - 200 / 3) < 1e-10);
  assert.ok(scenarios(levels, fees, 60).threshold > x.threshold);
  assert.equal(scenarios({ ...levels, high: 10001 }, fees, 60), null);
  assert.equal(scenarios(levels, fees, 101), null);
  const j = ideas(":memory:", () => now);
  t.after(() => j.close());
  assert.throws(() => j.register(draft({ levels: { ...levels, high: 10001 } })));
  assert.throws(() => j.register(draft({ levels: { ...levels, payout: 5000 } })));
  j.register(draft({ levels }));
  assert.deepEqual(j.view().rows[0].levels, levels);
});
test("omvänd P/E-kalkyl återger kursmålet och ger inget svar för ogiltig vinst", () => {
  for (const years of [1, 3, 5, 20])
    for (const multiple of [5, 15, 20, 25])
      for (const goal of [-15, 0, 8]) {
        const h = hurdle(20, multiple, years, goal);
        assert.ok(
          Math.abs(((1 + h.growth / 100) ** years * multiple) / 20 - (1 + goal / 100) ** years) <
            1e-10,
        );
      }
  assert.equal(hurdle(20, 20, 5, 0).growth, 0);
  assert.ok(hurdle(20, 15, 5, 8).growth > 8);
  assert.equal(hurdle(0, 20, 5, 8), null);
  assert.equal(hurdle(1, 20, 0, 8), null);
  assert.equal(hurdle(NaN, 5, 3, 8), null);
});
test("endast granskad historik från Stockholm når uppföljningen, aldrig webbläsaren", async () => {
  const at = Date.now() - 1;
  const daily = Array.from({ length: 31 }, (_, i) => ({
    timestamp: at + (i - 30) * 86400000,
    close: 321,
  }));
  assert.equal(dailyBars([...daily, daily.at(-1)], at), null);
  const x = {
    name: s.name,
    book: s.book,
    currency: "SEK",
    period: "today",
    mic: "XSTO",
    observed: at,
    retrieved: at,
    daily,
    quote: { last: 310, timeOfLast: at },
    url: "https://www.avanza.se/aktier/om-aktien.html/" + s.book,
  };
  const client = {
    getServerVersion: () => ({ name: "avanza-market" }),
    listTools: () => ({
      tools: [
        { name: "stock_research", annotations: { readOnlyHint: true, destructiveHint: false } },
      ],
    }),
    callTool: () => ({ structuredContent: x }),
  };
  let calls = 0;
  const receive = (stock, h) => {
    calls++;
    assert.equal(stock.book, s.book);
    assert.equal(h.bars.length, 30);
  };
  const data = await researchFrom(client, s, receive);
  assert.ok(!("daily" in data) && !("bars" in data));
  x.mic = "XLON";
  await researchFrom(client, s, receive);
  assert.equal(calls, 1);
});
test("lokalt API isolerar journalen från skrivbord, marknadsdata, AI och andra ursprung", async (t) => {
  const dir = temp(),
    app = await serve({ dir, ai: false, port: 0, market: null });
  t.after(() => {
    app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const post = async (path, args = {}, origin = app.origin) =>
    fetch(app.local + "/api/" + path, {
      method: "POST",
      headers: { origin, "X-Terminal": "local", "content-type": "application/json" },
      body: JSON.stringify(args),
    });
  for (const name of ["ideer", "ideas.mjs", "decision.mjs", "ideas.css"]) {
    const res = await fetch(app.local + "/" + name);
    assert.ok(res.ok);
    assert.equal(res.headers.get("cache-control"), "no-store");
  }
  assert.equal((await post("ideas/view", {}, "https://example.org")).status, 403);
  const view = await (await post("ideas/view")).json();
  assert.equal(view.linked, false);
  const w = windowFor(view.today, 5);
  if (w) {
    const p = draft({ start: w[0], end: w.at(-1) });
    const response = await post("ideas/register", p);
    assert.equal(response.status, 200);
    for (const text of [
      await (await post("state")).text(),
      await (await fetch(app.local + "/desk", { headers: { "X-Terminal": "read" } })).text(),
    ]) {
      assert.ok(!text.includes(p.request) && !text.includes(p.thesis));
    }
  }
  assert.equal((await post("ideas/begin", { real: false })).status, 200);
  assert.equal((await post("ideas/begin", { real: true })).status, 400);
  assert.equal((await post("ideas/resolve", { id: s.id, price: 1 })).status, 400);
  assert.equal((await post("ideas/market")).status, 400);
  assert.equal((await fetch(app.local + "/state/ideas.sqlite")).status, 404);
});
test("webbservern saknar både journal och lokala åtgärder", async (t) => {
  const dir = temp(),
    privateURL = "https://test.example.ts.net",
    allowedUser = "demo";
  const app = await serve({ dir, privateURL, allowedUser, port: 0 });
  t.after(() => {
    app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const headers = {
    origin: privateURL,
    "Tailscale-User-Login": allowedUser,
    "X-Terminal": "local",
    "content-type": "application/json",
  };
  assert.equal((await fetch(app.local + "/ideer", { headers })).status, 404);
  assert.equal(
    (await fetch(app.local + "/api/ideas/view", { method: "POST", headers, body: "{}" })).status,
    403,
  );
  assert.equal(existsSync(join(dir, "ideas.sqlite")), false);
});
