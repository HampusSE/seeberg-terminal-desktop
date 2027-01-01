import { market, mid, getStock, step, estimate } from "./market.mjs";
// Samma antal och samma tider i varje kolumn. Maxavgiften bestämmer köpstorleken.
export function compare(id, end, minutes, capital, accounts) {
  const s = getStock(id);
  if (!s || ![30, 120, 480].includes(minutes) || ![100000, 1000000].includes(capital))
    throw Error("Ogiltigt test.");
  const start = end - (minutes * 60000) / step;
  const avg = (t, n) => Array.from({ length: n }, (_, i) => mid(s, t - i)).reduce((a, b) => a + b) / n;
  const run = (hold) => {
    const rows = accounts.map(({ broker, fees }) => ({
      broker,
      fees,
      cash: capital,
      totalFees: 0,
      worst: 0,
      peak: capital,
    }));
    let qty = 0,
      raw = 0,
      slip = 0,
      spread = 0;
    const trades = [];
    for (let t = start; t <= end; t++) {
      const q = market(s, t);
      const want = t !== end && (hold || avg(t - 1, 5) > avg(t - 1, 20));
      if (want !== !!qty && (hold || trades.length < 19 || qty)) {
        const side = want ? "buy" : "sell";
        let n = qty || Math.min(15, Math.floor(Math.min(...rows.map((r) => r.cash)) / q.asks[0].p));
        let fills;
        for (; n > 0; n--) {
          fills = rows.map((r) => estimate(q, side, n, null, r.fees));
          if (fills.every((e, i) => !e.rest && (!want || e.net <= rows[i].cash))) break;
        }
        if (n) {
          const e = fills[0];
          rows.forEach((r, i) => {
            r.cash += (want ? -1 : 1) * fills[i].net;
            r.totalFees += fills[i].fee;
          });
          raw += (want ? -1 : 1) * n * q.last;
          spread += e.spread;
          slip += e.slip;
          qty = want ? n : 0;
          trades.push({ at: t * step, qty: n, side, avg: e.avg });
        }
      }
      for (const r of rows) {
        const value = qty ? r.cash + estimate(q, "sell", qty, null, r.fees).net : r.cash;
        r.peak = Math.max(value, r.peak);
        r.worst = Math.max(r.worst, r.peak - value);
      }
    }
    return { rows, raw, spread, slip, trades };
  };
  return { signal: run(false), hold: run(true), start: start * step, end: end * step };
}
