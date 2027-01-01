// Shared assumptions for two isolated paper ledgers. Every cash amount is in öre.
import { z } from "zod";
export const execution = {
  feeMode: z.enum(["base", "zero"]).default("base"),
  slip: z.union([z.literal(0), z.literal(5), z.literal(15), z.literal(50)]).default(0),
  wait: z.union([z.literal(0), z.literal(5), z.literal(30), z.literal(60)]).default(0),
};

export function commission(value, plan) {
  return value && plan?.feeMode !== "zero" ? Math.max(100, Math.ceil(value / 1000)) : 0;
}

// Cost is always rounded against the simulated order. The spread is already in
// the two prices, so the separately displayed spread must never be subtracted again.
export function pairCost(buy, sell, plan) {
  if (![buy, sell].every((v) => Number.isFinite(v) && v >= 0.01 && v <= 1e8) || sell <= buy)
    return null;
  const rawBid = Math.floor(+(buy * 100).toFixed(6));
  const rawAsk = Math.ceil(+(sell * 100).toFixed(6));
  const slip = plan?.slip ?? 0;
  const bid = rawBid - Math.ceil((rawBid * slip) / 10000);
  const ask = rawAsk + Math.ceil((rawAsk * slip) / 10000);
  return bid > 0 && ask > bid ? { bid, ask, rawBid, rawAsk, spread: rawAsk - rawBid } : null;
}

export function sizeOrder(plan, cash, pair, maxPct = 25) {
  const budget = Math.min(plan.capital * maxPct, cash);
  const { ask, bid } = pair;
  // Find the greatest integer size including the minimum commission.
  let lo = 0,
    hi = Math.floor(budget / ask);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (mid * ask + commission(mid * ask, plan) <= budget) lo = mid;
    else hi = mid - 1;
  }
  const qty = lo;
  const cost = qty * ask + commission(qty * ask, plan);
  const net = qty * bid - commission(qty * bid, plan);
  return { qty, cost, net, budget, roundTrip: cost - net };
}

export function receipt(side, pair, qty, plan, signalAt, at) {
  const buy = side === "buy";
  const price = buy ? pair.ask : pair.bid;
  const raw = buy ? pair.rawAsk : pair.rawBid;
  return {
    side,
    qty,
    price: price / 100,
    at,
    signalAt,
    delayMs: at - signalAt,
    fee: commission(qty * price, plan) / 100,
    spread: pair.spread / 100,
    slippage: (Math.abs(price - raw) * qty) / 100,
  };
}
