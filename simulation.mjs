import { profiles } from "./public/profiles.mjs";
import { market, mid, estimate, getStock } from "./public/market.mjs";
export class Problem extends Error {}
export function check(ok, msg) {
  if (!ok) throw new Problem(msg);
}
export const avg = (s, t, n) =>
  Array.from({ length: n }, (_, i) => mid(s, t - i)).reduce((a, b) => a + b) / n;

export function log(d, time, text) {
  d.events.unshift({ time, text });
  d.events.length = Math.min(250, d.events.length);
}
export function applyFill(a, o, e) {
  const lot = a.lots[o.id] ?? { qty: 0, cost: 0 };
  if (o.side === "buy") {
    check(a.cash >= e.net, "Kassan räcker inte.");
    a.cash -= e.net;
    lot.qty += o.qty;
    lot.cost += e.net;
    a.lots[o.id] = lot;
  } else {
    check(lot.qty >= o.qty && e.net >= 0, "Antal eller nettolikvid räcker inte.");
    a.cash += e.net;
    lot.cost -= Math.round((lot.cost * o.qty) / lot.qty);
    lot.qty -= o.qty;
    if (lot.qty === 0) delete a.lots[o.id];
  }
}

// Isolerad experimentkassa. Missade tidpunkter får aldrig fyllas i efterhand.
export function passTick(d, p, now, t, manual = false) {
  if (!p?.active) return;
  const limits = profiles[p.risk] || { fast: 5, slow: 20, cap: 100, maxShares: 15, maxTrades: 20 };
  const s = getStock(p.id),
    q = market(s, t),
    lot = () => p.lots[p.id]?.qty || 0;
  const value = () => p.cash + (lot() ? estimate(q, "sell", lot(), null, p.fees).net : 0);
  const reason = manual
    ? "Stoppat"
    : now >= p.ends
      ? "Tiden ute"
      : value() <= p.capital * (1 - p.loss / 100)
        ? "Förlustgräns"
        : p.trades.length >= limits.maxTrades - 1
          ? "Affärstak"
          : null;
  if (!reason && p.last >= t) return;
  if (p.last < t - 1) p.skipped += t - p.last - 1;
  p.last = t;
  p.samples++;
  const buy = avg(s, t - 1, limits.fast) > avg(s, t - 1, limits.slow);
  const budget = Math.min(p.cash, Math.floor((p.capital * limits.cap) / 100));
  if ((lot() && (!buy || reason)) || (!lot() && buy && !reason)) {
    const side = lot() ? "sell" : "buy";
    let qty = lot() || Math.min(limits.maxShares, Math.floor(budget / q.asks[0].p)),
      e;
    while (qty) {
      e = estimate(q, side, qty, null, p.fees);
      if (!e.rest && (side === "sell" || e.net <= budget)) break;
      qty--;
    }
    if (qty) {
      applyFill(p, { side, qty, id: p.id }, e);
      p.trades.unshift({ at: now, side, qty, avg: e.avg, fee: e.fee, net: e.net });
      log(d, now, "Dagspass · " + (side === "buy" ? "Köpt " : "Sålt ") + qty + " " + p.id);
    }
  }
  p.value = value();
  p.at = now;
  if (reason) {
    p.reason = reason;
    p.active = false;
    log(d, now, "Dagspass · " + reason);
  }
}

export function createPass(a, fees, now, t) {
  return {
    ...a,
    loss: profiles[a.risk]?.stop ?? a.loss,
    cash: a.capital,
    value: a.capital,
    fees: { ...fees },
    active: true,
    started: now,
    ends: now + a.minutes * 60000,
    last: t,
    lots: {},
    samples: 0,
    skipped: 0,
    trades: [],
  };
}
