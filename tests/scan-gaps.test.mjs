import test from "node:test";
import assert from "node:assert/strict";
import { nextWindow, rotate, scanner, scanPlan } from "../scan.mjs";
import { minuteAudit } from "../experiments/minutkvalitet.mjs";

const minute = 60000,
  now = Date.parse("2026-12-29T11:00:00Z");
const series = Array.from({ length: 26 }, (_, i) => ({
  timestamp: now - (25 - i) * minute,
  close: 50,
}));
const remove = (...indices) => series.filter((_, i) => !indices.includes(i));
test("Endast luckor mellan avslutade staplar ger väntetid", () => {
  assert.equal(nextWindow(series, now), null);
  assert.equal(nextWindow(remove(24), now + 59000), null);
  assert.equal(nextWindow(remove(3), now), null);
  assert.equal(nextWindow(remove(4), now), now + minute);
  assert.equal(nextWindow(remove(5, 6, 23), now), now + 20 * minute);
  assert.equal(nextWindow(remove(23), now + 20 * minute), null);
  assert.equal(nextWindow([series[3], series[3], series[7]], now), null);
  assert.equal(nextWindow([{ timestamp: 42 }], now), null);
});
test("Först vid nästa hela fönster kan aktien prövas på nytt", () => {
  const a = { book: "42" },
    b = { book: "43" };
  const holds = new Map([["42", now + minute]]);
  assert.deepEqual(rotate([a, b], ["43"], holds, now), { pick: b, waiting: 1 });
  assert.deepEqual(rotate([a], [], holds, now), { pick: undefined, waiting: 1 });
  assert.deepEqual(rotate([a, b], [], holds, now + minute), { pick: a, waiting: 0 });
});
test("En pågående position får ett säljpris trots lucka i signalunderlaget", async () => {
  let time = now;
  const engine = scanner({
    clock: () => time,
    marketList: async () => ({
      stale: false,
      fetched: time,
      expected: 1,
      rows: [
        {
          book: "42",
          name: "Exempel",
          venue: "XSTO",
          currency: "SEK",
          bid: 49.9,
          ask: 50,
          time: time - 940000,
          day: 1,
          turnover: 2e6,
        },
      ],
    }),
    read: async (book) => {
      const entry = time === now;
      return {
        m: { stock: { freshness: () => "realtime" } },
        s: {
          book,
          mic: "XSTO",
          period: "today",
          resolution: "minute",
          retrieved: time,
          currency: "SEK",
          quote: {
            last: entry ? 50 : 46,
            isRealTime: true,
            updated: time,
            timeOfLast: time,
            buy: entry ? 49.9 : 46,
            sell: entry ? 50 : 46.1,
            totalVolumeTraded: 50000,
            volumeWeightedAveragePrice: 50,
            changePercent: entry ? 2 : -8,
          },
          bars: entry ? series.map((b, i) => (i === 24 ? { ...b, close: 51 } : b)) : remove(22),
          market: { marketOpen: true, currentStatus: "OPEN" },
        },
      };
    },
  });
  engine.arm(scanPlan({ mode: "scan", capital: 1000, duration: 10 }, now, now + 600000));
  await engine.advance();
  assert.equal(engine.view().quantity, 4);
  time += 61000;
  await engine.advance();
  assert.equal(engine.view().state, "risk");
  assert.equal(engine.view().quantity, 0);
  assert.equal(engine.view().fills[1].side, "sell");
});
test("Kontrollaktien ligger utanför rotationen. Inga interpolerade värden eller borttappade minuter.", () => {
  const rows = ["10", "11", "12"].map((book) => ({
    book,
    retrieved: now + 50 * minute,
    series: Array.from({ length: 50 }, (_, i) => [now + i * minute, 5]),
  }));
  rows[0].series.splice(19, 1);
  const result = minuteAudit(rows, now, now + 50 * minute, "12");
  assert.equal(result.windows, 30);
  assert.equal(result.coverage[0].incomplete, 20);
  for (const set of [result.rotation, result.avoidGaps]) {
    assert.equal(set.selections["12"], undefined);
    assert.equal(set.complete + set.incomplete + set.idle, 30);
    assert.equal(
      Object.values(set.selections).reduce((a, b) => a + b),
      30 - set.idle,
    );
  }
  assert.equal(result.avoidGaps.incomplete, 1);
  assert.throws(() => minuteAudit([rows[0], rows[0]], now, now + 50 * minute));
  assert.throws(() => minuteAudit(rows, now, now + 51 * minute));
});
test("Ett bekräftat hål skjuter upp en ny kontroll men bara under det egna passet", async () => {
  let at = now,
    reads = 0;
  const engine = scanner({
    clock: () => at,
    marketList: async () => ({
      stale: false,
      fetched: at,
      expected: 1,
      rows: [
        {
          book: "42",
          name: "Exempel",
          venue: "XSTO",
          currency: "SEK",
          bid: 49.9,
          ask: 50,
          time: at - 960000,
          day: 1,
          turnover: 2e6,
        },
      ],
    }),
    read: async (book) => {
      reads++;
      return {
        m: { stock: { freshness: () => "realtime" } },
        s: {
          book,
          mic: "XSTO",
          period: "today",
          resolution: "minute",
          retrieved: at,
          currency: "SEK",
          market: { marketOpen: true, currentStatus: "OPEN" },
          quote: {
            isRealTime: true,
            updated: at,
            timeOfLast: at,
            buy: 49.9,
            sell: 50,
            last: 50,
            changePercent: 1,
            totalVolumeTraded: 100000,
            volumeWeightedAveragePrice: 50,
          },
          bars: remove(10),
        },
      };
    },
  });
  const plan = () => scanPlan({ mode: "scan", capital: 1000, duration: 30 }, at, at + 1800000);
  engine.arm(plan());
  await engine.advance();
  const due = now + 7 * minute;
  assert.equal(engine.view().history[0].retryAt, due);
  at += 61000;
  await engine.advance();
  assert.equal(engine.view().deferred, 1);
  assert.equal(engine.view().attempts, 2);
  assert.equal(reads, 1);
  at = due;
  await engine.advance();
  assert.equal(reads, 2);
  assert.equal(engine.view().deferred, 0);
  engine.clear();
  at = now;
  engine.arm(plan());
  await engine.advance();
  engine.stop();
  at += 61000;
  engine.arm(plan());
  await engine.advance();
  assert.equal(reads, 4);
  assert.equal(engine.view().attempts, 1);
});
