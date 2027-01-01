import { sessionEnd, stockholm } from "./public/decision.mjs";
import { ore } from "./trial.mjs";

const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});
export function openWindow(at, extra = 0) {
  const end = sessionEnd(stockholm(at));
  const [h, m] = clock.format(at).split(":").map(Number),
    minute = h * 60 + m;
  return !!end && minute >= 545 && minute + extra < end - 10;
}

export function inspect(s, x, now) {
  const off = (reason) => ({ ok: false, reason, at: now });
  if (!openWindow(now)) return off("Utanför provtiden i Stockholm");
  if (x.book !== s.book || x.ticker !== s.id || x.mic !== "XSTO" || x.currency !== "SEK")
    return off("Fel instrument");
  const q = x.quote,
    dp = x.depth,
    m = x.market,
    end = sessionEnd(stockholm(now));
  if (
    !m?.marketOpen ||
    m.marketOpen !== true ||
    m.currentStatus !== "OPEN" ||
    m.todayClosingTime !== (end === 780 ? "13:00:00" : "17:30:00")
  )
    return off("Handel eller stängning ej bekräftad");
  if (x.freshness !== "realtime" || q?.isRealTime !== true) return off("Realtid ej styrkt");
  if (
    x.depthQuality?.status !== "ordered" ||
    x.depthQuality?.timing !== "recent_observation" ||
    !Array.isArray(dp?.levels) ||
    !dp.levels.length ||
    dp.levels.length > 10
  )
    return off("Kan inte verifiera orderdjup");
  const times = [x.observed, x.retrieved, q.timeOfLast, q.updated, dp.at];
  if (
    times.some(
      (t) =>
        !Number.isSafeInteger(t) || t > now || now - t > 30000 || t > x.observed || !openWindow(t),
    ) ||
    Math.abs(dp.at - q.updated) > 5000
  )
    return off("Gammal eller osynkron prisbild");
  const cents = (p) => (ore(p) && Math.abs(p * 100 - ore(p)) < 0.000001 ? ore(p) : 0);
  let bid = Infinity,
    ask = 0;
  const bids = [],
    asks = [];
  for (const level of dp.levels) {
    const b = level?.buySide,
      a = level?.sellSide;
    if (
      !cents(b?.price) ||
      !cents(a?.price) ||
      !(b.price < bid && a.price > ask && b.price < a.price) ||
      ![b.volume, a.volume].every((n) => Number.isSafeInteger(n) && n > 0)
    )
      return off("Saknad volym eller fel nivåordning");
    bid = b.price;
    ask = a.price;
    bids.push({ price: cents(bid), volume: b.volume });
    asks.push({ price: cents(ask), volume: a.volume });
  }
  if (
    !cents(q.last) ||
    cents(q.buy) !== bids[0].price ||
    cents(q.sell) !== asks[0].price ||
    !Number.isSafeInteger(q.totalVolumeTraded) ||
    q.totalVolumeTraded <= 0
  )
    return off("Kurs och orderbok stämmer inte");
  return {
    ok: true,
    at: now,
    book: s.book,
    bids,
    asks,
    last: cents(q.last),
    volume: q.totalVolumeTraded,
    quoteAt: q.timeOfLast,
    depthAt: dp.at,
  };
}

// Ett enskilt simulerat svep. Max en procent av visad volym per nivå.
// Avrundning mot positionen och 5 bp extra motgång utöver orderboken.
export function sweep(levels, buy, cash, wanted) {
  const fee = 100;
  let value = 0,
    qty = 0,
    cost = 0;
  for (const { price, volume } of levels) {
    const slip = Math.ceil((price * 5) / 10000),
      p = buy ? price + slip : price - slip;
    if (p <= 0) break;
    const capacity = Math.floor(volume / 100);
    const count = Math.min(
      capacity,
      wanted - qty,
      buy ? Math.floor((cash - fee - value) / p) : Infinity,
    );
    if (count <= 0) continue;
    qty += count;
    value += count * p;
    cost += count * slip;
    if (qty === wanted) break;
  }
  if (!qty || (!buy && value <= fee)) return { qty: 0, cash, cost: 0 };
  return { qty, cash: cash + (buy ? -value : value) - fee, cost: cost + fee };
}
export function startTest(book, at) {
  return {
    book,
    started: at,
    until: at + 12 * 60000,
    cash: 1000000,
    qty: 0,
    cost: 0,
    log: [],
    stage: "observe",
    closed: false,
    net: null,
  };
}
export function stopTest(state, reason) {
  state.closed = true;
  state.reason = reason;
  if (state.qty > 0) state.reason += " · Öppen simulerad position, resultat saknas";
  return state;
}
export function advance(state, tick) {
  if (state.closed) return state;
  if (!tick.ok) return stopTest(state, tick.reason);
  const p = state.previous;
  if (
    tick.book !== state.book ||
    tick.at < state.started ||
    tick.at >= state.until ||
    tick.quoteAt <= state.started ||
    tick.depthAt <= state.started ||
    (p &&
      (tick.quoteAt <= p.quoteAt ||
        tick.depthAt <= p.depthAt ||
        tick.volume < p.volume ||
        tick.at - p.at > 120000 ||
        tick.at - p.at < 60000))
  )
    return stopTest(state, "För gammal, upprepad eller felaktig observation");
  const log = {
    at: tick.at,
    price: tick.last,
    bid: tick.bids[0].price,
    ask: tick.asks[0].price,
    qty: 0,
    event: "Observation",
    quoteAge: tick.at - tick.quoteAt,
    depthAge: tick.at - tick.depthAt,
    spread:
      (20000 * (tick.asks[0].price - tick.bids[0].price)) /
      (tick.asks[0].price + tick.bids[0].price),
    fee: 0,
    slippage: 0,
    average: null,
  };
  state.log.push(log);
  state.previous = {
    at: tick.at,
    quoteAt: tick.quoteAt,
    depthAt: tick.depthAt,
    last: tick.last,
    volume: tick.volume,
  };
  if (state.stage === "observe") {
    if (p && tick.volume > p.volume && tick.last > p.last && state.log.length <= 5) {
      state.stage = "buy";
      log.event = "Stigande avslut";
    } else if (state.log.length >= 5) stopTest(state, "Ingen signal");
  } else if (state.stage === "buy") {
    const wanted = Math.floor((state.cash - 100) / tick.asks[0].price);
    const a = sweep(tick.asks, true, state.cash, wanted);
    if (!a.qty) return stopTest(state, "Ingen simulerbar volym");
    log.fee = 100;
    log.slippage = a.cost - log.fee;
    log.average = (state.cash - a.cash - a.cost) / a.qty;
    state.cash = a.cash;
    state.qty = a.qty;
    state.cost = a.cost;
    log.event = "Simulerat köp";
    log.qty = a.qty;
    state.stage = "sell";
  } else {
    const b = sweep(tick.bids, false, state.cash, state.qty);
    if (b.qty) {
      log.fee = 100;
      log.slippage = b.cost - log.fee;
      log.average = (b.cash - state.cash + b.cost) / b.qty;
    }
    state.cash = b.cash;
    state.cost += b.cost;
    state.qty -= b.qty;
    log.event = b.qty ? "Simulerad försäljning" : "Otillräcklig volym";
    log.qty = -b.qty;
    if (!state.qty) {
      state.net = state.cash - 1000000;
      stopTest(state, "Simulering klar");
    }
  }
  return state;
}
export function replay(kind) {
  const start = Date.parse("2026-12-28T10:00:00Z");
  const state = startTest("5269", start);
  for (let i = 1; i <= 5 && !state.closed; i++) {
    const t = start + 61000 * i,
      last = 10000 + i,
      cap = kind === "limited" && i === 4 ? 3000 : 10000;
    const tick = {
      at: t,
      ok: true,
      quoteAt: t - 2000,
      depthAt: t - 1000,
      volume: 100000 + i,
      last,
      book: state.book,
      bids: [{ price: last - 5, volume: cap }],
      asks: [{ price: last + 5, volume: 10000 }],
    };
    advance(state, kind === "stale" && i === 4 ? { ok: false, reason: "Realtid ej styrkt" } : tick);
  }
  return state;
}
