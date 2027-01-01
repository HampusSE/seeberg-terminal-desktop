// En helt separat övningskassa i öre. Det finns ingen funktion här som kan skicka en order.
import { dayBounds, evaluate } from "./day-run.mjs";
import { stockholm } from "./public/decision.mjs";
import { check } from "./engine.mjs";
import { z } from "zod";
import { commission, execution, pairCost, receipt, sizeOrder } from "./execution.mjs";
import { guard } from "./bank-link.mjs";
const input = z.strictObject({
  ...execution,
  mode: z.literal("scan"),
  compare: z.boolean().optional(),
  capital: z.union([z.literal(500), z.literal(1000), z.literal(10000)]),
  duration: z.union([z.literal(10), z.literal(30), z.literal(0)]),
});

export function scanPlan(args, now, until) {
  const { capital, duration, compare, feeMode, slip, wait } = guard(input, args);
  const { open, close } = dayBounds(stockholm(now));
  const end = Math.min(until, close, duration ? now + duration * 60000 : Infinity);
  check(
    now >= open && end - now >= 180000,
    "Öppna provet under kontinuerlig handel med minst tre minuter kvar.",
  );
  return {
    mode: "scan",
    capital,
    duration,
    compare: compare === true,
    feeMode,
    slip,
    wait,
    start: now,
    end,
  };
}
// The anonymous screener can be delayed. It only supplies identifiers to check,
// never a tradable price. A signed-in, fresh quote is required even for exits.
const watchMs = 20 * 60000;

function affordable(r, capital, plan) {
  const pair = pairCost(r.bid, r.ask, plan);
  return pair && pair.ask + commission(pair.ask, plan) <= capital * 25;
}
function fullList(list, now) {
  return (
    !!list &&
    !list.stale &&
    Array.isArray(list.rows) &&
    Number.isSafeInteger(list.fetched) &&
    now >= list.fetched &&
    now - list.fetched <= 90000 &&
    list.expected === list.rows.length
  );
}
export function candidates(list, now, capital, plan = {}) {
  if (!fullList(list, now)) return [];
  const today = stockholm(now);
  return list.rows
    .filter(
      (r) =>
        r.venue === "XSTO" &&
        r.currency === "SEK" &&
        Number.isSafeInteger(r.time) &&
        r.time > now - watchMs &&
        r.time <= list.fetched &&
        stockholm(r.time) === today &&
        [r.ask, r.bid, r.day, r.turnover].every(Number.isFinite) &&
        r.ask >= 5 &&
        affordable(r, capital, plan) &&
        r.bid > 0 &&
        r.ask > r.bid &&
        (r.ask - r.bid) / r.bid <= 0.003 &&
        r.day > 0 &&
        r.day <= 5 &&
        r.turnover >= 1000000,
    )
    .sort((a, b) => b.turnover - a.turnover || Number(a.book) - Number(b.book));
}
// A missing closed minute between two published candles stays inside the
// 21-minute signal window until 21 later candles have closed. Never mend gaps.
export function nextWindow(bars, at) {
  const ms = 60000;
  if (!Number.isSafeInteger(at) || !Array.isArray(bars)) return null;
  const end = Math.floor(at / ms) * ms;
  let previous,
    until = null;
  for (const bar of bars) {
    const t = bar?.timestamp;
    if (!Number.isSafeInteger(t) || t % ms !== 0 || t <= previous) return null;
    if (t >= end) break;
    if (previous != null && t > previous + ms && t > end - 21 * ms) {
      // t is the first candle *after* the latest gap.
      until = t + 21 * ms;
    }
    previous = t;
  }
  return until;
}
export function rotate(options, recent, holds, at) {
  const ready = options.filter((r) => (holds.get(r.book) ?? 0) <= at);
  const pick =
    ready.find((r) => !recent.includes(r.book)) ??
    [...recent]
      .reverse()
      .map((book) => ready.find((r) => r.book === book))
      .find(Boolean);
  return { pick, waiting: options.length - ready.length };
}

// A repeat stale trade lowers priority for six minutes. A thin universe can
// still be sampled. Only gaps are hard exclusions and neither affects exits.
export function screen(options, recent, holds, stale, at) {
  const ordinary = [],
    slow = [];
  for (const row of options) {
    if ((holds.get(row.book) ?? 0) > at) continue;
    const lag = stale.get(row.book);
    (lag?.until > at ? slow : ordinary).push(row);
  }
  const pool = ordinary.length ? ordinary : slow;
  return {
    pick: rotate(pool, recent, holds, at).pick,
    waiting: options.length - ordinary.length - slow.length,
    slower: slow.length,
  };
}

const strategies = ["cross", "breakout", "recovery"];
const runningPosition = (j) => j.ledgers.find((l) => l.position)?.position;
const pendingEntry = (j) => j.ledgers.find((l) => l.entry)?.entry;
const freshExitMs = 125000;
function nextCheck(j, start, now) {
  if (!runningPosition(j)) return start + 61000;
  // Do not miss the start of the final exit window by up to a full period.
  const exitAt = j.plan.end - freshExitMs;
  const due =
    now >= exitAt ? start + 15000 : Math.max(start + 15000, Math.min(start + 30000, exitAt));
  return Math.max(due, now + 1000);
}
function ledgerView(l, plan) {
  const pos = l.position;
  const marked = pos ? pos.bid * pos.qty : 0;
  return {
    id: l.id,
    stopped: l.stopped,
    cash: l.cash / 100,
    quantity: pos?.qty ?? 0,
    pnl: (l.cash + marked - commission(marked, plan) - plan.capital * 100) / 100,
    fills: l.fills.slice(),
    fees: l.fills.reduce((sum, f) => sum + Math.round(f.fee * 100), 0) / 100,
    feesIfClosed: commission(marked, plan) / 100,
    slippage: l.fills.reduce((sum, f) => sum + Math.round(f.slippage * 100), 0) / 100,
    markedAt: pos?.markedAt,
    position: pos?.name,
  };
}
function entryBlock(q, sample, bid, ask, end, now) {
  if (end - now <= 180000) return "För kort tid för ett nytt köp";
  if (!Number.isFinite(q.changePercent) || q.changePercent <= 0 || q.changePercent > 5)
    return "Ingen bekräftad uppgång inom 0–5 %";
  const turnover = q.totalVolumeTraded * q.volumeWeightedAveragePrice;
  if (
    !Number.isFinite(q.totalVolumeTraded) ||
    q.totalVolumeTraded <= 0 ||
    !Number.isFinite(q.volumeWeightedAveragePrice) ||
    q.volumeWeightedAveragePrice <= 0 ||
    !Number.isFinite(turnover) ||
    turnover < 1000000
  )
    return "Omsättningen kan inte bekräftas över en miljon";
  if (!sample.complete) return "Behöver 21 avslutade minutstaplar";
  if ((ask - bid) / bid > 0.003 || ask < 500) return "För stor spread eller för låg kurs";
}
function decide(l, ctx) {
  const { plan, held, sample, pair, now, block, pick, updated } = ctx;
  if (l.stopped) return "Kassan stoppad";
  const { bid } = pair;
  const pos = l.position;
  const lag = plan.wait * 1000;
  if (pos) {
    pos.bid = bid;
    pos.markedAt = updated;
    const value = bid * pos.qty,
      net = value - commission(value, plan);
    const limit = l.cash + net <= plan.capital * 99;
    const cause = limit
      ? "Kassagräns"
      : net * 1000 <= pos.cost * 985
        ? "Positionsgräns"
        : plan.end - now <= freshExitMs
          ? "Passet avslutas"
          : sample.bar > pos.entryBar && sample.signal === "down"
            ? "Korsning nedåt"
            : null;
    if (limit) pos.limit = true;
    if (!pos.exit && cause) pos.exit = { cause, at: now };
    if (!pos.exit) return "Behåller positionen";
    if (lag && updated < pos.exit.at + lag) return "Säljsignal · inväntar senare prispar";
    l.cash += net;
    l.fills.push({
      book: pos.book,
      name: pos.name,
      ...receipt("sell", pair, pos.qty, plan, pos.exit.at, now),
      traded: sample.at,
      quoted: updated,
      cause: pos.exit.cause,
    });
    l.position = undefined;
    l.stopped = !!pos.limit || l.fills.length >= 6;
    return pos.limit ? "Förlustgränsen nådd" : "Sålt mot köpbudet";
  }
  // A deferred entry is tied to one signal and book. Recheck all filters
  // on the later quote, including the risk budget at the new ask.
  if (held && !l.entry) return "Inväntar nästa urval";
  if (block) {
    l.entry = undefined;
    return block;
  }
  if (!l.entry) {
    if (!(l.id === "cross" ? sample.signal === "up" : sample[l.id])) return "Ingen köpsignal";
    l.entry = { name: pick.name, book: pick.book, at: now };
  }
  const signalAt = l.entry.at;
  if (
    pick.book !== l.entry.book ||
    now - signalAt > 150000 ||
    now < signalAt ||
    sample.signal === "down"
  ) {
    l.entry = undefined;
    return "Köpsignalen har upphört";
  }
  if (lag && updated < signalAt + lag) return "Köpsignal · inväntar senare prispar";
  l.entry = undefined;
  const { qty, cost, roundTrip } = sizeOrder(plan, l.cash, pair);
  if (!qty) return "En hel aktie ryms inte i positionsgränsen";
  if (roundTrip >= l.cash - plan.capital * 99) return "Kostnaden ryms inte i riskbudgeten";
  l.position = {
    name: pick.name,
    book: pick.book,
    qty,
    bid,
    cost,
    entryBar: sample.bar,
    markedAt: updated,
  };
  l.cash -= cost;
  l.fills.push({
    book: pick.book,
    name: pick.name,
    ...receipt("buy", pair, qty, plan, signalAt, now),
    traded: sample.at,
    quoted: updated,
  });
  return "Köpt mot säljbudet";
}
export function scanner({ clock = Date.now, marketList, read }) {
  let job,
    waiting = false;
  function stop(state = "stopped") {
    if (job?.state === "running") job.state = state;
    return view();
  }
  function view() {
    if (!job) return null;
    if (job.state === "running" && (clock() >= job.plan.end || clock() < job.plan.start))
      job.state = "finished";
    const { plan, state, reason, at, name, next, checks, eligible, attempts, verified, history } =
      job;
    const ledgers = job.ledgers.map((l) => ledgerView(l, plan));
    return {
      ...ledgers[0],
      plan,
      state,
      reason,
      at,
      name,
      next,
      checks,
      eligible,
      attempts,
      verified,
      history: history.slice(),
      deferred: job.deferred,
      slower: job.slower,
      held: !!runningPosition(job),
      ...(plan.compare ? { ledgers } : {}),
    };
  }
  function arm(plan, delay = 0) {
    check(
      !waiting && view()?.state !== "running" && plan.mode === "scan" && plan.end > clock(),
      "Granska passet igen.",
    );
    job = {
      plan,
      ledgers: (plan.compare ? strategies : strategies.slice(0, 1)).map((id) => ({
        id,
        cash: plan.capital * 100,
        fills: [],
        stopped: false,
      })),
      stale: new Map(),
      slower: 0,
      checks: 0,
      next: Math.max(clock(), plan.start) + delay,
      attempts: 0,
      verified: 0,
      history: [],
      state: "running",
      reason: "Väntar på en färsk kurs",
      recent: [],
      holds: new Map(),
      deferred: 0,
    };
    return view();
  }
  async function advance() {
    if (waiting || view()?.state !== "running" || clock() < job.next) return;
    const j = job;
    const valid = () => job === j && view()?.state === "running";
    waiting = true;
    const record = { at: clock(), verified: false };
    j.attempts++;
    j.next = clock() + 61000;
    try {
      for (const l of j.ledgers) {
        if (l.entry && clock() - l.entry.at > 150000) {
          l.entry = undefined;
          record.expired = true;
        }
      }
      let pick = runningPosition(j) ?? pendingEntry(j);
      const held = !!pick;
      record.following = held;
      if (!pick) {
        const list = await marketList();
        if (!valid()) return;
        const options = candidates(list, clock(), j.plan.capital, j.plan);
        j.eligible = options.length;
        const selection = screen(options, j.recent, j.holds, j.stale, clock());
        pick = selection.pick;
        j.deferred = selection.waiting;
        j.slower = selection.slower;
        if (!pick) {
          j.name = undefined;
          j.reason = j.deferred
            ? "Inväntar nya minutstaplar för samtliga kandidater"
            : fullList(list, clock())
              ? "Ingen aktie klarade urvalet"
              : "Listan är gammal eller ofullständig";
          return;
        }
        record.listAge = Math.floor((clock() - pick.time) / 1000);
        j.recent = [pick.book, ...j.recent.filter((b) => b !== pick.book)].slice(0, 4);
      }
      j.name = pick.name;
      record.name = pick.name;
      record.book = pick.book;
      const { m, s } = await read(pick.book);
      if (!valid()) return;
      const now = clock();
      j.checks++;
      const sample = evaluate(m, { ...j.plan, book: pick.book, mode: "paper" }, s, now, []);
      if (!held && !sample.skip && !sample.complete) {
        const until = nextWindow(s.bars, sample.at);
        if (until && until > now) {
          j.holds.set(pick.book, until);
          record.retryAt = until;
        }
      }
      const q = s.quote;
      if (Number.isSafeInteger(q.timeOfLast) && q.timeOfLast <= now && q.timeOfLast > 0)
        record.age = Math.floor((now - q.timeOfLast) / 1000);
      if (Number.isSafeInteger(q.updated) && q.updated <= now && q.updated > 0)
        record.pairAge = Math.floor((now - q.updated) / 1000);
      if (
        sample.skip ||
        !Number.isSafeInteger(q.updated) ||
        q.updated > s.retrieved ||
        !Number.isFinite(q.sell) ||
        !Number.isFinite(q.buy) ||
        q.updated > now ||
        now - q.updated > 30000 ||
        q.updated < j.plan.start ||
        !(q.sell > q.buy && q.buy > 0 && q.sell <= 1e8) ||
        sample.at <= (j.at ?? 0) ||
        q.updated <= (j.lastPair ?? 0)
      ) {
        if (
          !held &&
          sample.skip &&
          q.isRealTime === true &&
          record.age != null &&
          now - q.timeOfLast > 30000 &&
          q.timeOfLast >= j.plan.start &&
          s.market?.currentStatus === "OPEN" &&
          s.market.marketOpen === true
        ) {
          const prior = j.stale.get(pick.book);
          const until = prior && now - prior.at <= 480000 ? now + 360000 : 0;
          j.stale.set(pick.book, { at: now, until });
          if (until) record.lowerUntil = until;
        }
        j.reason = sample.skip
          ? !q.isRealTime
            ? "Realtid ej bekräftad"
            : record.age != null && now - q.timeOfLast > 30000
              ? "Avslutet är för gammalt"
              : q.timeOfLast < j.plan.start
                ? "Avslut före start"
                : "Nytt verifierat avslut saknas"
          : "Nytt verifierat prispar saknas";
        return;
      }
      j.at = sample.at;
      j.lastPair = q.updated;
      const pair = pairCost(q.buy, q.sell, j.plan);
      if (!pair) {
        j.reason = "Ogiltigt prispar";
        return;
      }
      j.verified++;
      record.verified = true;
      record.bid = pair.rawBid / 100;
      record.ask = pair.rawAsk / 100;
      record.updated = q.updated;
      j.stale.delete(pick.book);
      const block = entryBlock(q, sample, pair.rawBid, pair.rawAsk, j.plan.end, now);
      const ctx = { plan: j.plan, held, sample, pair, now, block, pick, updated: q.updated };
      const reasons = j.ledgers.map((l) => decide(l, ctx));
      if (j.plan.compare) record.decisions = reasons;
      j.reason = reasons[0];
      if (j.ledgers.every((l) => l.stopped)) j.state = "risk";
    } catch {
      if (valid()) {
        j.reason = "Läsningen bröts. Kontrollera sessionen.";
        stop("error");
      }
    } finally {
      if (job === j && !["finished", "stopped"].includes(j.state)) {
        j.next = nextCheck(j, record.at, clock());
        j.history = [{ ...record, reason: j.reason }, ...j.history.slice(0, 2199)];
      }
      waiting = false;
    }
  }
  return {
    view,
    advance,
    arm,
    stop,
    busy: () => waiting,
    clear() {
      stop();
      job = undefined;
    },
  };
}
