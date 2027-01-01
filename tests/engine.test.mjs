import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { engine, brief } from "../engine.mjs";
import { imported } from "../public/imports.mjs";
import {
  getStock,
  overview,
  estimate,
  market,
  mid,
  tick,
  step,
  series,
  stocks,
  brokers,
} from "../public/market.mjs";
import { normalize } from "../market-link.mjs";
const start = 1798405200000,
  order = { id: "INVE B", broker: "Avanza", side: "buy", qty: 3, limit: null };
const plan = { id: "INVE B", broker: "Nordnet", capital: 100000, loss: 3, minutes: 30 };
const fees = { min: 100, bps: 10 };
function fixture(t, file = ":memory:") {
  let now = start;
  let e = engine(file, () => now);
  t.after(() => e.close());
  return {
    state: () => e.call("state"),
    run: (...args) => e.call(...args),
    next: (n = 1) => (now += step * n),
    restart: () => {
      e.close();
      e = engine(file, () => now);
    },
  };
}
const sample = readFileSync(new URL("../public/exempel.csv", import.meta.url), "utf8");
test("diagram, pris och spread är konsistenta för hela listan", () => {
  for (const s of stocks)
    for (const span of [96, 480, 1920, 5760]) {
      const a = series(s, 10000000, span),
        q = market(s, 10000000);
      assert.equal(a.length, 96);
      assert.equal(a.at(-1).c, q.last);
      assert.ok(a.every((b) => b.h >= Math.max(b.o, b.c) && b.l <= Math.min(b.o, b.c) && b.v > 0));
      assert.ok(q.bids[0].p < q.last && q.asks[0].p > q.last);
    }
});
test("rätt pris, avgift, djup och prisglidning", () => {
  const q = {
    last: 1000,
    asks: [
      { p: 1002, q: 2 },
      { p: 1005, q: 3 },
    ],
  };
  const e = estimate(q, "buy", 5, null, fees);
  assert.deepEqual([e.gross, e.net, e.slip, e.spread, e.filled], [5019, 5119, 9, 10, 5]);
  assert.equal(estimate(q, "buy", 5, 1003, fees).rest, 3);
  assert.equal(estimate(q, "buy", 6, null, fees).rest, 1);
});
test("samma aktie summeras och privatdata saknas i frågeunderlaget", (t) => {
  const { state } = fixture(t),
    d = state(),
    p = overview(d.accounts, d.t);
  assert.equal(p.rows.length, 6);
  assert.equal(p.allocation.length, 5);
  assert.equal(p.allocation.find((a) => a.id === order.id).value, 12 * mid(stocks[0], d.t));
  assert.equal(p.total - p.gain, 3000000);
  assert.ok(!JSON.stringify(brief({ ...d, imported: sample }, order.id)).includes("SE0015811963"));
});
for (const broker of brokers)
  test("köp och sälj i " + broker + " påverkar endast valt konto", (t) => {
    const f = fixture(t),
      a = f.state(),
      idx = brokers.indexOf(broker),
      p = f.run("preview", { ...order, broker }),
      o = f.run("confirm", p);
    assert.equal(o.waiting, false);
    assert.equal(f.run("confirm", p).duplicate, true);
    assert.equal(f.state().fills.length, 1);
    assert.equal(f.state().accounts[idx].cash, a.accounts[idx].cash - p.e.net);
    const sell = f.run("preview", { ...order, broker, side: "sell" });
    f.run("confirm", sell);
    const b = f.state();
    assert.equal(b.accounts[idx].cash, a.accounts[idx].cash - p.e.net + sell.e.net);
    assert.deepEqual(b.accounts[(idx + 1) % 3], a.accounts[(idx + 1) % 3]);
  });
test("utgången granskning, negativt antal, okänt konto och riktiga order avvisas", (t) => {
  const f = fixture(t),
    p = f.run("preview", order);
  f.next();
  assert.throws(() => f.run("confirm", p));
  for (const o of [
    { qty: -1 },
    { qty: 1.5 },
    { qty: 99 },
    { limit: 0 },
    { broker: "okänt" },
    { live: true },
    { id: "OKÄND" },
    { side: "sell", qty: 9 },
  ])
    assert.throws(() => f.run("preview", { ...order, ...o }));
  assert.throws(() => f.run("live", order));
  assert.equal(f.state().fills.length, 0);
});
test("reservation och makulering skyddar kassan", (t) => {
  const f = fixture(t),
    limit = { ...order, qty: 18, limit: 30000 };
  const p = f.run("preview", limit);
  assert.equal(f.run("confirm", p).waiting, true);
  assert.throws(() => f.run("preview", limit));
  assert.throws(() => f.run("fees", { name: "Avanza", min: 0, bps: 0 }));
  f.run("cancel", p);
  assert.equal(f.state().orders.length, 0);
  f.run("preview", limit);
});
test("limit säljer inte reserverade aktier och löper ut", (t) => {
  const f = fixture(t),
    o = { ...order, side: "sell", qty: 5, limit: 90000 };
  f.run("confirm", f.run("preview", o));
  assert.throws(() => f.run("preview", o));
  f.next(120);
  assert.equal(f.state().orders.length, 0);
  assert.equal(f.state().fills.length, 0);
});
test("ingen delaffär, hela ordern fylls först när priset passar", (t) => {
  const f = fixture(t);
  let count = 0;
  while (
    market(stocks[0], f.state().t).asks[0].p <= market(stocks[0], f.state().t + 1).asks[0].p &&
    count++ < 200
  )
    f.next();
  const limit = market(stocks[0], f.state().t + 1).asks[0].p;
  assert.ok(f.run("confirm", f.run("preview", { ...order, limit })).waiting);
  f.next();
  assert.equal(f.state().fills.length, 1);
  assert.ok(f.state().fills[0].avg <= limit);
});
test("ny prislista gör förhandsbesked ogiltiga", (t) => {
  const f = fixture(t),
    p = f.run("preview", order);
  f.run("fees", { name: "Avanza", min: 0, bps: 0 });
  assert.throws(() => f.run("confirm", p));
  assert.equal(f.run("preview", order).e.fee, 0);
});
test("larm utlöses en gång och väntande order överlever omstart", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "nord-"));
  const file = join(dir, "test.sqlite");
  let now = start;
  const first = engine(file, () => now);
  first.call("alert", { id: order.id, price: 1, dir: "up" });
  const p = first.call("preview", { ...order, limit: 1 });
  first.call("confirm", p);
  first.close();
  now += step;
  const second = engine(file, () => now);
  try {
    assert.ok(second.call("state").alerts[0].hit);
    now += step;
    assert.equal(second.call("state").orders.length, 1);
    assert.equal(second.call("state").events.filter((e) => e.text.includes("Larm")).length, 1);
    assert.ok(second.call("confirm", p).duplicate);
  } finally {
    second.close();
    rmSync(dir, { recursive: true });
  }
});
test("isolering, tidsgräns, ingen dubblering och stopp efter frånvaro", (t) => {
  const f = fixture(t),
    a = f.state().accounts;
  f.run("start", plan);
  assert.throws(() => f.run("start", plan));
  f.next(4);
  assert.equal(f.state().pass.skipped, 3);
  assert.equal(f.state().pass.samples, 1);
  f.next(120);
  let p = f.state().pass;
  assert.equal(p.active, false);
  assert.equal(p.reason, "Tiden ute");
  assert.deepEqual(p.lots, {});
  assert.deepEqual(a, f.state().accounts);
  f.run("start", plan);
  f.run("stop");
  assert.equal(f.state().history.length, 1);
  assert.equal(f.state().pass.reason, "Stoppat");
  f.next(-1);
  assert.throws(() => f.state());
});
test("30 dagspass med upp till 2 040 kontroller vardera", (t) => {
  let trades = 0;
  for (const broker of brokers)
    for (const { id } of stocks) {
      const f = fixture(t);
      f.run("start", { ...plan, id, broker, minutes: 510, capital: 1000000, loss: 2 });
      for (let i = 0; i < 2040 && f.state().pass.active; i++) {
        f.next();
        let p = f.state().pass;
        assert.ok(p.cash >= 0);
        assert.equal(p.skipped, 0);
      }
      const p = f.state().pass;
      assert.ok(!p.active && p.trades.length <= 20);
      assert.equal(p.trades.length % 2, 0);
      assert.deepEqual(p.lots, {});
      assert.equal(
        p.cash,
        p.trades.reduce((sum, o) => sum + (o.side === "buy" ? -o.net : o.net), p.capital),
      );
      trades += p.trades.length;
    }
  assert.ok(trades > 0);
  t.diagnostic("Antal simulerade avslut totalt " + trades);
});
test("import summerar per ISIN utan att blanda datumen", () => {
  const p = imported(sample);
  assert.equal(p.rows.length, 3);
  assert.equal(p.group.length, 2);
  assert.equal(p.total, 540000);
  assert.equal(p.cost, 524000);
  assert.equal(p.group[0].qty, 10);
  for (const bad of [
    sample.replace("2025", "2024"),
    sample.replace("Investor", "<img>"),
    sample.replace("1963", "1962"),
    sample.replace("Nordnet", "Avanza"),
    sample.replace("300,00", "300,01"),
    sample.replace("Volvo", "=Volvo"),
    sample.replace(";4;", ";-1;"),
  ])
    assert.throws(() => imported(bad));
});
test("bara rätt aktie, rätt tid och öppen marknad kan ge realtid", () => {
  const now = Date.now(),
    s = getStock(order.id);
  const snap = {
    book: s.book,
    name: s.name,
    currency: "SEK",
    source: "Avanza",
    retrieved: now,
    freshness: "realtime",
    quote: { last: 300, timeOfLast: now, isRealTime: true },
    market: { currentStatus: "OPEN", marketOpen: true },
  };
  assert.match(normalize(snap, s, now).status, /^Realtid/);
  for (const patch of [
    { market: {} },
    { quote: { ...snap.quote, timeOfLast: now - 31000 } },
    { freshness: "unverified" },
  ])
    assert.doesNotMatch(normalize({ ...snap, ...patch }, s, now).status, /^Realtid/);
  for (const patch of [{ book: "1" }, { currency: "USD" }, { retrieved: now - 91000 }])
    assert.throws(() => normalize({ ...snap, ...patch }, s, now));
});
