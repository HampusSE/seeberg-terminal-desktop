import { check } from "./engine.mjs";
import { sessionEnd, stockholm } from "./public/decision.mjs";
import { stocks } from "./public/market.mjs";
const minute = 60000;
const formatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});
const minuteOfDay = (at) => {
  const [h, m] = formatter.format(at).split(":").map(Number);
  return h * 60 + m;
};
const good = (x) => Number.isFinite(x) && x >= 0.01 && x <= 1e8;
const fee = (gross) => Math.max(100, Math.ceil((gross * 10) / 10000));

// Fönstret bestäms av börsklockan innan täckningen granskas.
// Order får alltid tidigast ett pris vid NÄSTA stapels öppning.
export function continuousTrial(x, input, now) {
  const stock = stocks.find((s) => s.book === input.book);
  check(
    stock &&
      x.book === stock.book &&
      x.ticker === stock.id &&
      x.name === stock.name &&
      x.currency === "SEK" &&
      x.mic === "XSTO" &&
      x.resolution === "minute" &&
      x.period === "today" &&
      x.url === "https://www.avanza.se/aktier/om-aktien.html/" + stock.book,
    "Fel serie eller instrument.",
  );
  const { capitalSek, minutes } = input;
  check(
    input.mode === "paper" &&
      Number.isInteger(minutes) &&
      minutes > 0 &&
      minutes <= 120 &&
      Number.isInteger(capitalSek) &&
      capitalSek >= 1000 &&
      capitalSek <= 1000000,
    "Ogiltig simulering.",
  );
  check(
    Array.isArray(x.bars) &&
      x.bars.length > 0 &&
      x.bars.length <= 600 &&
      Number.isSafeInteger(x.retrieved) &&
      now >= x.retrieved &&
      now - x.retrieved < 90000,
    "Minutserie saknas.",
  );
  const last = x.bars.at(-1)?.timestamp;
  check(
    Number.isSafeInteger(last) &&
      last <= x.retrieved &&
      last > 0 &&
      Number.isSafeInteger(x.quote?.timeOfLast) &&
      x.quote.timeOfLast <= x.retrieved &&
      stockholm(last) === stockholm(x.quote.timeOfLast),
    "Avslut och minutserie avser olika dagar.",
  );
  const day = stockholm(last);
  const end = sessionEnd(day);
  check(end, "Handelskalender saknas för den här dagen.");
  const midnight = last - minuteOfDay(last) * minute;
  const until = Math.min(midnight + (end - 5) * minute, Math.floor(x.retrieved / minute) * minute);
  const from = until - minutes * minute;
  const warmup = from - 21 * minute;
  check(warmup >= midnight + 540 * minute, "För få avslutade minuter sedan öppning.");
  let previous = 0;
  for (const bar of x.bars) {
    check(
      Number.isSafeInteger(bar?.timestamp) &&
        bar.timestamp % minute === 0 &&
        bar.timestamp > previous &&
        stockholm(bar.timestamp) === day &&
        [bar.open, bar.close, bar.low, bar.high].every(good) &&
        bar.low <= Math.min(bar.open, bar.close) &&
        bar.high >= Math.max(bar.open, bar.close),
      "Fel i minutserien.",
    );
    previous = bar.timestamp;
  }
  const bars = x.bars.filter((b) => b.timestamp >= warmup && b.timestamp < until);
  const samples = bars.filter((b) => b.timestamp >= from);
  const present = new Set(bars.map((bar) => bar.timestamp));
  const missing = [];
  for (let at = warmup; at < until; at += minute) {
    if (!present.has(at)) missing.push(at);
  }
  const output = {
    state: "continuous",
    linked: true,
    input,
    from,
    until,
    observations: samples.length,
    prelude: bars.length - samples.length,
    missing,
    complete: missing.length === 0,
    paper: null,
  };
  if (!output.complete) return output;
  const avg = (end, n) => bars.slice(end - n, end).reduce((a, b) => a + b.close, 0) / n;
  const difference = (end) => avg(end, 5) - avg(end, 20);
  let cash = capitalSek * 100,
    qty = 0,
    stopped = false,
    fees = 0;
  const fills = [],
    series = [];
  for (let i = 21; i < bars.length; i++) {
    const bar = bars[i];
    const before = difference(i - 1),
      after = difference(i);
    const stop = cash + qty * Math.round(bars[i - 1].close * 100) <= capitalSek * 99;
    const buy = !qty && !stopped && !stop && before <= 0 && after > 0 && fills.length < 9;
    const sell = qty && (stop || (before >= 0 && after < 0));
    if (buy || sell) {
      const base = Math.round(bar.open * 100);
      const cents = buy ? Math.ceil((base * 10005) / 10000) : Math.floor((base * 9995) / 10000);
      const budget = Math.min(cash, capitalSek * 25);
      let count = buy ? Math.floor(budget / cents) : qty;
      while (buy && count > 0 && count * cents + fee(count * cents) > budget) count--;
      if (count && cents > 0) {
        const cost = fee(count * cents);
        qty += buy ? count : -count;
        cash += (buy ? -1 : 1) * count * cents - cost;
        fees += cost;
        fills.push({
          at: bar.timestamp,
          side: buy ? "buy" : "sell",
          priceSek: cents / 100,
          quantity: count,
          feeSek: cost / 100,
        });
      }
    }
    stopped = stopped || stop || fills.length >= 10;
    series.push({
      at: bar.timestamp,
      open: bar.open,
      close: bar.close,
      fast: avg(i + 1, 5),
      slow: avg(i + 1, 20),
    });
  }
  const lastSek = Math.round(samples.at(-1).close * 100) / 100;
  const equity = cash + qty * Math.round(lastSek * 100);
  return {
    ...output,
    series,
    paper: {
      simulated: true,
      capitalSek,
      cashSek: cash / 100,
      quantity: qty,
      lastSek,
      equitySek: equity / 100,
      pnlSek: (equity - capitalSek * 100) / 100,
      markedAt: until - 1,
      stopped,
      fills,
      feesSek: fees / 100,
    },
  };
}
