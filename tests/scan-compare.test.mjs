import test from "node:test";
import assert from "node:assert/strict";
import { minuteAudit } from "../experiments/minutkvalitet.mjs";
import { scanSignals } from "../day-run.mjs";
import { scanPlan, scanner, screen } from "../scan.mjs";

const minute = 60000,
  start = Date.parse("2026-12-29T12:00:00+01:00"),
  end = start + 30 * minute;
const flat = Array(21).fill(100);
const all = [...flat.slice(0, 20), 101];
const down = [...flat.slice(0, 20), 99];
// Five-minute average already above the slow one. Only the latest high is new.
const breakout = [...Array(15).fill(99), ...Array(5).fill(100), 101];
const recovery = [...Array(16).fill(101), 99, 99, 99, 99, 101];
const cross = [...Array(15).fill(100), 98, 100, 100, 100, 102, 100];
const signal = (values) => scanSignals(values.map((close) => ({ close })));

test("Exakt likhet ska ge väntan, även om flyttalsmedelvärdena skiljer sig", () => {
  for (const [first, rest] of [
    [100.11, 100.1],
    [10.04, 10.05],
    [2e-7, 1e-7],
  ]) {
    const s = [first, ...Array(20).fill(rest)];
    assert.equal(signal(s).signal, "wait");
    assert.equal(signal([...s.slice(1), rest * 1.001]).signal, "up");
    assert.equal(signal([...s.slice(1), rest * 0.999]).signal, "down");
  }
  assert.deepEqual(signal(flat), { signal: "wait", breakout: false, recovery: false });
  for (const v of [0, null, NaN, Infinity, -1])
    assert.deepEqual(signal([...flat.slice(1), v]), signal(flat));
});
test("Korsning, utbrott och återhämtning kan särskiljas", () => {
  assert.deepEqual(signal(breakout), { signal: "wait", breakout: true, recovery: false });
  assert.deepEqual(signal(recovery), { signal: "wait", breakout: false, recovery: true });
  assert.deepEqual(signal(cross), { signal: "up", breakout: false, recovery: false });
  assert.deepEqual(signal(all), { signal: "up", breakout: true, recovery: true });
});
function make({ compare = true, ids = ["101", "102"], paused, costs = {} } = {}) {
  let at = start,
    feed = {},
    boards = 0;
  const calls = [];
  const engine = scanner({
    clock: () => at,
    marketList: async () => {
      boards++;
      return {
        fetched: at,
        expected: ids.length,
        stale: false,
        rows: ids.map((book, i) => ({
          name: "Bolag " + book,
          book,
          venue: "XSTO",
          currency: "SEK",
          time: at - 950000,
          bid: 99.95,
          ask: 100,
          day: 1,
          turnover: 4000000 - i * 100000,
        })),
      };
    },
    read: async (book) => {
      calls.push(book);
      if (paused) await paused();
      const { values = flat, age = 0, quote = {}, bad = false, incomplete = false } = feed;
      const last = at - age;
      const bars = values.map((close, i) => ({
        timestamp: Math.floor(last / minute) * minute - (21 - i) * minute,
        close,
      }));
      if (incomplete) bars.splice(10, 1);
      bars.push({ timestamp: Math.floor(last / minute) * minute, close: 999 });
      return {
        m: { stock: { freshness: () => "realtime" } },
        s: {
          book: bad ? "999" : book,
          period: "today",
          resolution: "minute",
          currency: "SEK",
          mic: "XSTO",
          market: { currentStatus: "OPEN", marketOpen: true },
          retrieved: at,
          quote: {
            timeOfLast: last,
            isRealTime: true,
            updated: at,
            last: 100,
            buy: 99.95,
            sell: 100,
            changePercent: 1.5,
            totalVolumeTraded: 50000,
            volumeWeightedAveragePrice: 100,
            ...quote,
          },
          bars,
        },
      };
    },
  });
  const plan = scanPlan(
    { mode: "scan", capital: 1000, duration: 30, compare, ...costs },
    start,
    end,
  );
  engine.arm(plan);
  return {
    engine,
    plan,
    calls,
    boards: () => boards,
    step: async (ms, p = {}) => {
      at = start + ms;
      feed = p;
      await engine.advance();
      return engine.view();
    },
  };
}
const sizes = (j) => j.ledgers.map((l) => l.quantity);
test("Tre identiska beslut ger en hämtning, separata kassor och ett enda säljpris", async () => {
  const x = make();
  const a = await x.step(0, { values: all });
  assert.equal(x.calls.length, 1);
  assert.deepEqual(sizes(a), [2, 2, 2]);
  assert.equal(a.next, start + 30000);
  assert.deepEqual(
    a.ledgers.map((l) => l.cash),
    [799, 799, 799],
  );
  assert.equal((await x.step(29999)).checks, 1);
  const b = await x.step(30000, { values: down });
  assert.deepEqual(sizes(b), [2, 2, 2]); // samma avslutade minut
  const sold = await x.step(60000, {
    values: down,
    quote: { changePercent: -4, buy: 100.5, sell: 100.55 },
  });
  assert.deepEqual(sizes(sold), [0, 0, 0]);
  assert.deepEqual(
    sold.ledgers.map((l) => [l.cash, l.pnl, l.fees]),
    [
      [999, -1, 2],
      [999, -1, 2],
      [999, -1, 2],
    ],
  );
  assert.equal(sold.next, start + 121000);
  assert.equal(x.boards(), 1);
  assert.deepEqual(x.calls, ["101", "101", "101"]);
});
test("En enda alternativ strategi kan äga aktien utan att övriga går in i efterhand", async () => {
  const x = make();
  const a = await x.step(0, { values: breakout });
  assert.deepEqual(sizes(a), [0, 2, 0]);
  assert.equal(a.held, true);
  const b = await x.step(30000, { values: all });
  assert.deepEqual(sizes(b), [0, 2, 0]);
  assert.deepEqual(b.history[0].decisions, [
    "Inväntar nästa urval",
    "Behåller positionen",
    "Inväntar nästa urval",
  ]);
  const c = await x.step(60000, { quote: { buy: 90, sell: 90.1 } });
  assert.equal(c.ledgers[1].stopped, true);
  assert.equal(c.state, "running");
  const d = await x.step(121000, { values: all });
  assert.deepEqual(sizes(d), [2, 0, 2]);
  assert.equal(d.ledgers[1].pnl, -22);
  assert.equal(d.history[0].book, "102");
});
test("Stäng tätare mot slutet utan att acceptera gamla, upprepade eller obekräftade priser", async () => {
  const x = make();
  const a = await x.step(0, { values: all });
  const pre = await x.step(1660000);
  assert.equal(pre.next, end - 125000);
  const b = await x.step(1675000, { age: 31000 });
  assert.equal(b.verified, 2);
  assert.equal(b.next, end - 110000);
  await x.step(1690000, { quote: { isRealTime: false } });
  await x.step(1705000, { quote: { updated: start + 1674000 } });
  assert.equal((await x.step(1720000, { quote: { timeOfLast: start + 1659999 } })).verified, 2);
  const c = await x.step(1735000, { incomplete: true, age: 9000 });
  assert.deepEqual(sizes(c), [0, 0, 0]);
  assert.equal(c.fills[1].cause, "Passet avslutas");
  assert.equal(c.fills[1].at, start + 1735000);
  assert.equal(c.fills[1].traded, start + 1726000);
  assert.equal(x.boards(), 1);
  assert.equal(a.fills.length, 1);
});
test("Utebliven säljkurs lämnar varje värdering preliminär och inget avslut hittas på", async () => {
  const x = make();
  await x.step(0, { values: all });
  for (let ms = 1675000; ms < 1800000; ms += 15000) await x.step(ms, { age: 31000 });
  const state = await x.step(1800000);
  assert.equal(state.state, "finished");
  assert.deepEqual(sizes(state), [2, 2, 2]);
  assert.equal(state.held, true);
  assert.ok(state.ledgers.every((l) => l.fills.length === 1 && l.feesIfClosed === 1));
});
test("Två gamla avslut sänker prioriteten tillfälligt men aldrig för enda alternativet", async () => {
  const x = make();
  await x.step(61000, { age: 50000 });
  await x.step(122000);
  const second = await x.step(183000, { age: 40000 });
  assert.equal(second.history[0].lowerUntil, start + 543000);
  await x.step(244000);
  const next = await x.step(305000);
  assert.equal(next.slower, 1);
  assert.deepEqual(x.calls, ["101", "102", "101", "102", "102"]);
  await x.step(543000);
  assert.equal(x.calls.at(-1), "101");
  const row = { book: "42" },
    slow = new Map([["42", { until: end }]]);
  assert.equal(screen([row], [], new Map(), slow, start).pick, row);
  assert.equal(screen([row], [], new Map([["42", end]]), slow, start).pick, undefined);
});
test("Marknadsstatus, instrument, spread och köpkrav gäller alla tre strategierna", async () => {
  for (const bad of [
    { incomplete: true },
    { age: 50000 },
    { bad: true },
    { quote: { isRealTime: false } },
    { quote: { changePercent: 0 } },
    { quote: { updated: start + 61001 } },
    { quote: { totalVolumeTraded: 1 } },
    { quote: { buy: 99 } },
    { quote: { sell: 300.05, buy: 300 } },
  ]) {
    const j = await make().step(61000, { values: all, ...bad });
    assert.deepEqual(sizes(j), [0, 0, 0]);
    assert.ok(j.ledgers.every((l) => l.cash === 1000));
  }
  assert.throws(() =>
    scanPlan({ mode: "scan", capital: 1000, duration: 30, compare: "yes" }, start, end),
  );
});
test("Ett sent svar efter stopp kan inte lägga in nya jämförelseaffärer", async () => {
  const { promise, resolve } = Promise.withResolvers();
  const x = make({ paused: () => promise });
  const p = x.step(0, { values: all });
  await new Promise((r) => setImmediate(r));
  assert.equal(x.engine.busy(), true);
  x.engine.stop();
  resolve();
  const result = await p;
  assert.equal(result.state, "stopped");
  assert.deepEqual(sizes(result), [0, 0, 0]);
  assert.equal(result.history.length, 0);
});
test("Tre samtidiga signaler ger en enda träff i avstämningen", () => {
  const data = ["201", "202"].map((book, i) => ({
    book,
    retrieved: start + 21 * minute,
    series: (i ? flat : all).map((v, n) => [start + n * minute, v]),
  }));
  const r = minuteAudit(data, start, start + 21 * minute);
  for (const x of [r.rotation, r.avoidGaps]) {
    assert.deepEqual(x.signals, {
      cross: 1,
      breakout: 1,
      recovery: 1,
      any: 1,
      overlap: 1,
      none: 0,
    });
    assert.deepEqual(x.selections, { 201: 1, 202: 0 });
  }
});

test("Fördröjda beslut kräver senare prispar för rätt aktie på båda sidor", async () => {
  const x = make({ costs: { feeMode: "zero", slip: 5, wait: 60 } });
  assert.equal((await x.step(0, { values: all })).quantity, 0);
  assert.equal((await x.step(61000, { quote: { updated: start + 59999 } })).quantity, 0);
  const a = await x.step(122000, { quote: { buy: 100.95, sell: 101 } });
  assert.equal(a.fills[0].price, 101.06);
  assert.equal(a.fills[0].delayMs, 122000);
  assert.equal(a.fills[0].slippage, 0.12);
  assert.equal(a.fees, 0);
  assert.equal(a.cash, 797.88);
  assert.equal(a.feesIfClosed, 0);
  assert.equal((await x.step(182000, { values: down })).quantity, 2);
  assert.equal((await x.step(212000, { quote: { isRealTime: false } })).quantity, 2);
  const sold = await x.step(242000, { quote: { buy: 102, sell: 102.15 } });
  assert.equal(sold.quantity, 0);
  assert.equal(sold.fills[1].price, 101.94);
  assert.equal(sold.fills[1].signalAt, start + 182000);
  assert.equal(sold.slippage, 0.24);
  assert.equal(sold.pnl, 1.76);
  assert.deepEqual(x.calls, Array(6).fill("101"));
  assert.equal(x.boards(), 1);
});

test("En väntande signal får inte köpa på gammal, dyr, spärrad eller utgången kurs", async () => {
  for (const [at, p] of [
    [61000, { quote: { isRealTime: false } }],
    [61000, { quote: { buy: 299.8, sell: 300 } }],
    [61000, { quote: { updated: start } }],
    [61000, { quote: { changePercent: -1 } }],
    [61000, { values: down }],
    [152000, {}],
  ]) {
    const x = make({ costs: { wait: 30 } });
    await x.step(0, { values: all });
    const v = await x.step(at, p);
    assert.equal(v.quantity, 0);
    assert.equal(v.cash, 1000);
    assert.equal(v.fees, 0);
    assert.equal(v.history.length, 2);
    assert.ok(v.history.every((r) => r.reason));
  }
  for (const costs of [{ slip: -1 }, { feeMode: "free" }, { wait: 200 }, { real: true }])
    assert.throws(() => make({ costs }));
});
