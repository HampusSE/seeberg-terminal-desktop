// Read-only replay. A frame's last trade is not the time of its bid and ask.
// Neither the archive nor a stress scenario may mark those quotes verified.
import { DatabaseSync } from "node:sqlite";
import { inflateRawSync } from "node:zlib";
import { setImmediate as yieldLoop } from "node:timers/promises";
import { z } from "zod";
import { check } from "./engine.mjs";
import { dayBounds } from "./day-run.mjs";
import { commission, execution, pairCost, receipt, sizeOrder } from "./execution.mjs";
import {
  pair as laterPrints,
  maxWindow,
  followThrough,
  collectionPhase,
} from "./signal-window.mjs";
import { version } from "./experiments/signal-grid.mjs";
import { qualityDay, latestSample, explainRound } from "./quality.mjs";
import { forwardReport } from "./forward-report.mjs";
import { scenarios, summarizeLedger } from "./replay-audit.mjs";

const minute = 60000;
const decoded = (x) => JSON.parse(inflateRawSync(x, { maxOutputLength: 4000000 }));
const planSchema = z.strictObject({
  ...execution,
  run: z.int().positive(),
  day: z.iso.date(),
  rule: z
    .string()
    .regex(/^S\d{5}$/)
    .refine((v) => +v.slice(1) >= 1 && +v.slice(1) <= 10000),
  afterLock: z.boolean().default(false),
  mode: z.enum(["strict", "exercise"]).default("strict"),
  stress: z.enum(["recorded", "gap", "halt", "shock"]).default("recorded"),
  size: z.union([z.literal(10), z.literal(25), z.literal(50)]).default(25),
  capital: z.union([z.literal(500), z.literal(1000), z.literal(10000)]).default(1000),
});
function validate(input) {
  const x = planSchema.safeParse(input);
  check(x.success, "Kontrollera dag, regel och kostnadsval.");
  return x.data;
}

function choice(row, plan) {
  const ids = decoded(row.ids);
  const picks = Buffer.from(row.picks);
  check(picks.length === 20000 && ids.length <= 4000, "Ofullständig regelkarta.");
  const index = picks.readUInt16LE((+plan.rule.slice(1) - 1) * 2);
  const counts = new Uint16Array(ids.length);
  for (let i = 0; i < picks.length; i += 2) {
    const j = picks.readUInt16LE(i);
    check(j < counts.length, "En regel saknar aktie.");
    counts[j]++;
  }
  const [book, ticker] = ids[index];
  return { book, ticker, at: row.at, same: counts[index], distinct: row.distinct_n };
}

// Observe the same pair of later prints as the signal study, but release the
// observation only when the second quote has arrived. Never use it to trade.
function measure(pending, rows, at, close) {
  const reports = [];
  for (const [t, s] of pending) {
    if (at > t + 26 * minute) {
      pending.delete(t);
      continue;
    }
    const r = rows.get(s.book);
    if (
      !r ||
      r.currency !== "SEK" ||
      !Number.isSafeInteger(r.time) ||
      r.time <= t ||
      r.time > at ||
      r.time >= close ||
      !(r.price > 0)
    )
      continue;
    if (!s.first) {
      if (r.time <= t + 90000) s.first = r;
      else pending.delete(t);
    } else if (r.time - s.first.time >= 180000) {
      if (r.time - s.first.time <= 270000)
        reports.push({
          signal: t,
          book: s.book,
          ticker: s.ticker,
          from: s.first.time,
          to: r.time,
          move: 10000 * (r.price / s.first.price - 1),
        });
      pending.delete(t);
    }
  }
  return reports;
}

function guard(r, fetched, buy) {
  if (
    r?.currency !== "SEK" ||
    !Number.isSafeInteger(r.time) ||
    r.time > fetched ||
    fetched - r.time >= 20 * minute ||
    !Number.isFinite(r.price) ||
    r.price <= 0
  )
    return "Färskt avslut saknas i listan";
  if (!pairCost(r.bid, r.ask)) return "Prispar saknas eller är korsat";
  if (buy) {
    if (r.ask < 5 || (r.ask - r.bid) / r.bid > 0.003) return "För låg kurs eller för stor spread";
    if (!(r.turnover >= 1000000)) return "För låg eller okänd omsättning";
    if (!(r.day > 0 && r.day <= 5)) return "Dagsrörelse utanför 0–5 %";
  }
  return null;
}

function practice(plan) {
  const { close } = dayBounds(plan.day);
  const capital = plan.capital * 100;
  let cash = capital,
    position,
    order,
    haltUntil,
    stopped = false,
    stressAt,
    lastTime;
  const watching = new Map();
  const frames = [];
  function step(at, rows, signal) {
    const tick = { at, gap: lastTime != null && at - lastTime > 90000, signal };
    lastTime = at;
    if (order && plan.stress === "gap" && !stressAt) stressAt = at;
    if (position && !stressAt && ["shock", "halt"].includes(plan.stress)) {
      stressAt = at;
      haltUntil = at + 3 * minute;
    }
    const gap = plan.stress === "gap" && stressAt && at - stressAt < 2 * minute;
    const halted = plan.stress === "halt" && at < haltUntil;
    const shock = plan.stress === "shock" && at === stressAt;
    if (gap || halted || shock) tick.stress = plan.stress;
    tick.reports = measure(watching, rows, at, close);
    const quote = (book) => {
      const row = rows.get(book);
      if (gap || halted || !row) return null;
      if (!shock) return row;
      return { ...row, bid: row.bid * 0.95, ask: row.ask * 0.95 };
    };
    if (order && at - order.at > 150000) {
      tick.note = "Köpsignalen förföll efter 150 s";
      tick.declined = { signalAt: order.at, reason: tick.note };
      order = null;
    }
    if (position && at < close) {
      const r = quote(position.book);
      tick.note = guard(r, at, false);
      const pair = !tick.note && pairCost(r.bid, r.ask, plan);
      if (pair) {
        const value = pair.bid * position.qty;
        const net = value - commission(value, plan);
        position.net = net;
        position.markedAt = at;
        const limit = cash + net <= capital * 0.99;
        if (limit) stopped = true;
        if (
          !position.exit &&
          (limit ||
            net * 1000 <= position.cost * 985 ||
            at >= position.at + 3 * minute ||
            at >= close - 2 * minute)
        )
          position.exit = {
            at,
            cause: limit
              ? "Kassagräns"
              : net * 1000 <= position.cost * 985
                ? "Positionsgräns"
                : at >= close - 2 * minute
                  ? "Före stängning"
                  : "Tre minuter",
          };
        const exit = position.exit;
        if (exit && at >= exit.at + plan.wait * 1000) {
          cash += net;
          tick.fill = {
            ...receipt("sell", pair, position.qty, plan, exit.at, at),
            book: position.book,
            ticker: position.ticker,
            result: (net - position.cost) / 100,
          };
          tick.note = exit.cause;
          stopped ||= cash <= capital * 0.99;
          position = null;
        } else tick.note = exit ? "Inväntar senare köpbud" : "Positionen är öppen";
      }
    }
    if (order && at > order.at && at >= order.at + plan.wait * 1000 && at < close) {
      const row = quote(order.book);
      const block = guard(row, at, true);
      const pair = !block && pairCost(row.bid, row.ask, plan);
      if (close - at <= 3 * minute + plan.wait * 1000) tick.note = "För kort tid till stängning";
      else if (!pair) tick.note = block || "Prisparet kan inte användas";
      else {
        const { qty, cost, net, roundTrip } = sizeOrder(plan, cash, pair, plan.size);
        if (!qty) tick.note = "En aktie ryms inte längre i budgeten";
        else if (roundTrip >= cash - capital * 0.99)
          tick.note = "Kostnaden överskrider riskbudgeten";
        else {
          cash -= cost;
          const { ticker, book } = order;
          position = { book, ticker, qty, cost, at, net, markedAt: at };
          tick.fill = {
            ...receipt("buy", pair, qty, plan, order.at, at),
            book,
            ticker,
            lastTrade: row.time,
          };
          tick.note = "Köp på senare observation";
        }
      }
      if (!gap && !halted) {
        if (!tick.fill) tick.declined = { signalAt: order.at, reason: tick.note };
        order = null;
      }
    }
    if (at >= close && order) {
      tick.declined = { signalAt: order.at, reason: "Stängt före köp" };
      order = null;
      tick.note = "Stängt före köp";
    }
    if (signal) {
      const r = quote(signal.book);
      const pair = r && pairCost(r.bid, r.ask, plan);
      const budget = pair && sizeOrder(plan, cash, pair, plan.size);
      const block = guard(r, at, true);
      const why =
        plan.mode === "strict"
          ? "Realtid och budtid saknas"
          : stopped
            ? "Kassan stoppad"
            : position
              ? "Kapital bundet i öppen position"
              : order
                ? "Tidigare signal väntar"
                : gap
                  ? "Simulerad datalucka"
                  : halted
                    ? "Simulerat handelsstopp"
                    : block ||
                      (!budget?.qty
                        ? "En hel aktie ryms inte"
                        : budget.roundTrip >= cash - capital * 0.99
                          ? "För hög kostnad för riskbudgeten"
                          : null);
      tick.signal = {
        ...signal,
        age: r?.time ? signal.at - r.time : null,
        bid: r?.bid,
        ask: r?.ask,
        roundTrip: budget?.qty ? budget.roundTrip / 100 : null,
        reason: why || "Inväntar nästa observation",
        queued: !why,
      };
      if (!why) order = signal;
      watching.set(signal.at, { ...signal });
    }
    if (position) {
      tick.position = { ticker: position.ticker, qty: position.qty, markedAt: position.markedAt };
    }
    tick.fetched = at;
    tick.at = signal?.at ?? at;
    if (stopped) tick.stopped = true;
    tick.cash = cash / 100;
    tick.net = (cash + (position?.net ?? 0) - capital) / 100;
    tick.pending = order?.ticker;
    frames.push(tick);
  }
  return { step, frames };
}

// Open an independent **read-only** handle. Never import or revise a run here.
export function tapeStore(file, clock = Date.now) {
  const db = new DatabaseSync(file, { readOnly: true });
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  let generation = 0,
    qualityGeneration = 0,
    reportGeneration = 0,
    closed = false;
  function days() {
    return all(`SELECT f.run,f.day,min(f.fetched) AS first,max(f.fetched) AS last,count(*) AS frames,
      (SELECT count(*) FROM decisions d WHERE d.run=f.run AND d.day=f.day) AS steps,
      r.body FROM frames f JOIN runs r ON r.id=f.run GROUP BY f.run,f.day
      ORDER BY f.day DESC, f.run DESC LIMIT 100`).flatMap(({ body, ...d }) => {
      const run = JSON.parse(body);
      const ended = clock() >= dayBounds(d.day).close + followThrough;
      return run.version === version && d.last <= clock()
        ? [{ ...d, ended, cut: run.cut ?? run.from, rule: run.rule, archive: !!run.archive }]
        : [];
    });
  }
  async function replay(input) {
    const plan = validate(input);
    check(
      plan.mode === "exercise" || plan.stress === "recorded",
      "Välj övningsläge för stresstest.",
    );
    const { run, day } = plan;
    const available = days().find((d) => d.run === run && d.day === day);
    check(
      available?.ended && available.frames <= 800 && available.steps <= available.frames,
      "Återspelning öppnas efter dagens sista uppföljning.",
    );
    check(
      !plan.afterLock || (available.rule === plan.rule && available.cut),
      "Välj den låsta regeln.",
    );
    // A changed control supersedes a pending render, with no writes to undo.
    const ticket = ++generation;
    const replay = practice(plan);
    const others = scenarios(plan).map(([id, input]) => ({ id, input, ledger: practice(input) }));
    const marks = all("SELECT at FROM decisions WHERE run=? AND day=? ORDER BY at", run, day);
    const times = all(
      "SELECT fetched FROM frames WHERE run=? AND day=? ORDER BY fetched",
      run,
      day,
    );
    let index = 0;
    const frame = db.prepare("SELECT data FROM frames WHERE run=? AND day=? AND fetched=?");
    const point = db.prepare(
      "SELECT at,ids,picks,distinct_n FROM decisions WHERE run=? AND day=? AND at=?",
    );
    for (let i = 0; i < times.length; i++) {
      if (i && i % 10 === 0) await yieldLoop();
      check(!closed && ticket === generation, "Återspelningen avbröts.");
      const { fetched } = times[i];
      const trade = marks[index]?.at;
      let signal;
      if (trade != null && trade < (times[i + 1]?.fetched ?? Infinity)) {
        check(trade >= fetched && trade - fetched < 45000, "Tidpunkten för beslutet är oklar.");
        signal = choice(point.get(run, day, trade), plan);
        if (plan.afterLock && trade < available.cut) signal = undefined;
        index++;
      }
      if (plan.afterLock && !signal && fetched < available.cut) continue;
      const data = decoded(frame.get(run, day, fetched).data);
      check(Array.isArray(data) && data.length <= 4000, "Inspelningen är ofullständig.");
      const byBook = new Map(data.map((r) => [r.book, r]));
      replay.step(fetched, byBook, signal);
      for (const { ledger } of others) ledger.step(fetched, byBook, signal);
    }
    check(index === marks.length, "En tidpunkt saknas i inspelningen.");
    check(replay.frames.length, "Inga observationer efter låsningen.");
    const ledgers =
      plan.mode === "exercise"
        ? [
            summarizeLedger("selected", plan, replay.frames, replay.frames),
            ...others.map(({ id, input, ledger }) =>
              summarizeLedger(id, input, ledger.frames, replay.frames),
            ),
          ]
        : [];
    return {
      plan,
      ledgers,
      frames: replay.frames,
      lockedRule: available.rule,
      cut: available.cut,
      close: dayBounds(day).close,
      archive: available.archive,
    };
  }
  function outcomes(run, day, anchor, ids) {
    const until = anchor + maxWindow + 20 * minute;
    check(clock() >= until, "Uppföljningstiden är inte slut.");
    const { close } = dayBounds(day);
    const frames = all(
      "SELECT fetched,data FROM frames WHERE run=? AND day=? AND fetched>? AND fetched<=? ORDER BY fetched",
      run,
      day,
      anchor,
      until,
    ).map((f) => ({
      fetched: f.fetched,
      byBook: new Map(decoded(f.data).map((r) => [r.book, r])),
    }));
    return Object.fromEntries(
      ids.map(({ id, book }) => [id, laterPrints(frames, book, anchor, close)]),
    );
  }
  function quality(args) {
    const ticket = ++qualityGeneration;
    return qualityDay(db, args, days, clock, () => !closed && ticket === qualityGeneration);
  }
  function report(args) {
    const ticket = ++reportGeneration;
    return forwardReport(db, args, clock, () => !closed && ticket === reportGeneration);
  }
  function status() {
    const row = db.prepare("SELECT id,body FROM runs ORDER BY id DESC LIMIT 1").get();
    if (!row) return null;
    const run = JSON.parse(row.body),
      now = clock();
    const counts = db
      .prepare(
        "SELECT count(*) AS frames,count(DISTINCT day) AS days,max(fetched) AS last FROM frames WHERE run=? AND fetched<=?",
      )
      .get(row.id, now);
    const decisions = db
      .prepare(
        "SELECT count(*) AS steps,count(labels) AS done FROM decisions WHERE run=? AND at<=?",
      )
      .get(row.id, now);
    const next = run.dates.find((day) => dayBounds(day).close + followThrough > now);
    const bounds = next && dayBounds(next);
    const phase = !bounds || now < run.from ? "scheduled" : collectionPhase(bounds, now);
    const active =
      !run.archive && !run.end && !run.paused && now < run.until && phase !== "scheduled";
    let sample = null;
    try {
      sample = latestSample(db, { ...run, id: row.id }, now);
    } catch {
      // Older databases may have no scores. Preserve the rest of the start page.
    }
    return {
      ...counts,
      ...decisions,
      sample,
      id: row.id,
      rule: run.rule,
      planned: run.dates.length,
      state: run.archive
        ? "Arkiv"
        : run.end
          ? "Avslutat"
          : now >= run.until
            ? "Färdigt"
            : run.paused
              ? "Pausat"
              : phase === "scheduled"
                ? "Planerat"
                : phase === "collecting"
                  ? "Samlar data"
                  : "Följer upp",
      decisionUntil: active ? bounds.close - maxWindow : null,
      followUntil: active ? bounds.close + followThrough : null,
      next: bounds ? Math.max(bounds.open, run.from) : null,
      until: run.until,
    };
  }
  return {
    days,
    status,
    quality,
    report,
    explain: (round) => explainRound(db, round, clock()),
    replay,
    outcomes,
    close: () => {
      closed = true;
      db.close();
    },
  };
}
