import { z } from "zod";
import { stockholm, sessionEnd } from "./public/decision.mjs";
import { check } from "./engine.mjs";
import { book, guard } from "./bank-link.mjs";
const minute = 60000;
const stockholmHour = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  hourCycle: "h23",
  hour: "2-digit",
});
export const daySchema = z.strictObject({
  book,
  day: z.iso.date(),
  capital: z.int().min(1000).max(100000),
  duration: z.union([z.literal(2), z.literal(10), z.literal(30), z.literal(0)]),
});
export function dayBounds(day) {
  const end = sessionEnd(day);
  check(end, "Välj en bekräftad handelsdag i Stockholm.");
  const midday = Date.parse(day + "T12:00Z");
  const hour = Number(stockholmHour.format(midday));
  const midnight = midday - hour * 60 * minute;
  return { open: midnight + 540 * minute, close: midnight + (end - 5) * minute };
}
export function paperPlan(args, now, until = Infinity) {
  const data = guard(daySchema, args);
  const { open, close } = dayBounds(data.day);
  const start = Math.max(open, now),
    end = Math.min(close, until, data.duration ? start + data.duration * minute : Infinity);
  check(
    start < end && stockholm(start) === data.day,
    "Handelsfönstret är stängt eller delningen är för kort.",
  );
  return { ...data, start, end, mode: "paper", interval: minute };
}
// The ticket shows the model's first whole-share threshold, including costs in öre.
export function firstShare(capital, price) {
  if (!Number.isFinite(price) || price < 0.01 || price > 1e8) return;
  const buy = Math.ceil((Math.round(price * 100) * 10005) / 10000);
  const gross = buy + Math.max(100, Math.ceil((buy * 10) / 10000));
  return { limit: capital / 4, minimum: gross / 100, fits: gross <= capital * 25 };
}
function inspectTime(s, at) {
  const q = s.quote;
  const traded = Number.isSafeInteger(q.timeOfLast) && q.timeOfLast > 0 ? q.timeOfLast : null;
  const seconds = traded === null ? null : Math.floor((at - traded) / 1000);
  return { at, traded, seconds, flagged: q.isRealTime === true };
}
// Classify a completed window only. Compare the decimal closes as integers,
// since two equal moving averages can differ by a rounding error in binary.
export function scanSignals(bars) {
  const wait = { signal: "wait", breakout: false, recovery: false };
  if (bars.length !== 21 || bars.some((b) => !Number.isFinite(b.close) || b.close <= 0))
    return wait;
  const prices = bars.map(({ close }) => {
    const [digits, power] = close.toExponential().split("e");
    const units = digits.replace(".", "");
    return { value: BigInt(units), exponent: Number(power) + 1 - units.length };
  });
  const base = Math.min(...prices.map((p) => p.exponent));
  const values = prices.map((p) => p.value * 10n ** BigInt(p.exponent - base));
  const sum = (start, end) => values.slice(start, end).reduce((a, b) => a + b, 0n);
  const oldSum = sum(0, 20),
    newSum = sum(1, 21);
  const before = 4n * sum(15, 20) - oldSum,
    after = 4n * sum(16, 21) - newSum;
  return {
    signal: before <= 0n && after > 0n ? "up" : before >= 0n && after < 0n ? "down" : "wait",
    breakout: values.slice(0, 20).every((v) => values[20] > v),
    recovery: 20n * values[19] <= oldSum && 20n * values[20] > newSum,
  };
}
export function evaluate(m, plan, s, now, samples) {
  check(now >= plan.start && now < plan.end && plan.mode === "paper", "Tiden är ute.");
  check(
    s.book === plan.book &&
      s.period === "today" &&
      s.mic === "XSTO" &&
      s.currency === "SEK" &&
      s.resolution === "minute",
    "Fel instrument för passet.",
  );
  const at = s.quote.timeOfLast;
  if (
    m.stock.freshness(s, now) !== "realtime" ||
    s.quote.isRealTime !== true ||
    s.market?.currentStatus !== "OPEN" ||
    s.market.marketOpen !== true ||
    !Number.isSafeInteger(at) ||
    at < plan.start ||
    at > now ||
    at > s.retrieved ||
    now - at > 30000 ||
    !Number.isSafeInteger(s.retrieved) ||
    s.retrieved > now ||
    now - s.retrieved >= 90000 ||
    !Number.isFinite(s.quote.last) ||
    !(s.quote.last >= 0.01 && s.quote.last <= 1e8)
  )
    return { skip: "no_realtime" };
  if (at <= (samples.at(-1)?.at ?? 0)) return { skip: "duplicate" };
  const bars = s.bars.filter((b) => b.timestamp + minute <= at).slice(-21);
  const final = bars.at(-1)?.timestamp;
  const complete =
    bars.length === 21 &&
    bars.every(
      (b, i) =>
        Number.isFinite(b.close) &&
        b.close > 0 &&
        b.timestamp % minute === 0 &&
        (!i || b.timestamp === bars[i - 1].timestamp + minute),
    ) &&
    at - final < 2 * minute &&
    final + minute >= plan.start;
  const signals = scanSignals(complete && final > (samples.at(-1)?.bar ?? 0) ? bars : []);
  return { at, price: s.quote.last, bar: final ?? 0, ...signals, complete };
}
export function replayLedger(m, plan, samples) {
  const paper = new m.analysis.Paper(plan.capital);
  for (const x of samples) {
    check(
      Number.isSafeInteger(x.at) &&
        x.at >= plan.start &&
        x.at < plan.end &&
        ["up", "down", "wait"].includes(x.signal),
      "Fel i provjournalen.",
    );
    paper.observe(x.at, x.price, x.signal);
  }
  return paper.result();
}
export function localPaper({ clock, read }) {
  let job,
    waiting = false;
  function halt(reason = "stopped") {
    if (job?.state === "running") job.state = reason;
    return view();
  }
  function view() {
    if (!job) return null;
    if (clock() >= job.plan.end && job.state === "running") job.state = "finished";
    const { samples, ...rest } = job;
    return { ...rest, count: samples.length, latest: samples.at(-1) };
  }
  async function advance() {
    if (waiting || !job || view().state !== "running" || clock() < job.next) return;
    const j = job;
    waiting = true;
    j.next = clock() + minute;
    try {
      const { m, s } = await read(j.plan);
      if (job !== j || view().state !== "running") return;
      const now = clock();
      const x = evaluate(m, j.plan, s, now, j.samples);
      const timing = inspectTime(s, now);
      const reason =
        x.skip === "no_realtime"
          ? !s.market?.marketOpen || s.market.currentStatus !== "OPEN"
            ? "closed"
            : !timing.flagged
              ? "unconfirmed"
              : timing.seconds === null || timing.seconds < 0 || timing.traded > s.retrieved
                ? "invalid"
                : now - timing.traded > 30000
                  ? "stale"
                  : timing.traded < j.plan.start
                    ? "early"
                    : "invalid"
          : (x.skip ?? (x.complete ? "verified" : "insufficient"));
      j.checks = [...j.checks.slice(-2), { ...timing, reason }];
      if (!x.skip) j.capacity = firstShare(j.plan.capital, x.price);
      if (x.skip) {
        j.reason = x.skip;
        j.skipped++;
        return;
      }
      const updated = [...j.samples, x];
      const paper = replayLedger(m, j.plan, updated);
      j.samples = updated;
      j.paper = paper;
      j.reason = x.complete ? "verified" : "insufficient";
      j.decision =
        paper.fills?.at(-1)?.at === x.at
          ? paper.fills.at(-1).side
          : !x.complete
            ? "bars"
            : paper.quantity
              ? "held"
              : x.signal === "up" && j.capacity?.fits === false
                ? "budget"
                : x.signal === "up"
                  ? "blocked"
                  : "waiting";
      if (paper.stopped) halt("risk");
    } catch {
      if (job === j && j.state === "running") halt("error");
    } finally {
      waiting = false;
    }
  }
  function arm(plan, delay = 0) {
    check(!waiting && view()?.state !== "running", "Ett pass är redan aktivt.");
    job = {
      state: "running",
      plan,
      skipped: 0,
      next: plan.start + delay,
      checks: [],
      samples: [],
      reason: "waiting",
    };
    void advance();
    return view();
  }
  return {
    arm,
    view,
    advance,
    halt,
    clear() {
      halt();
      job = undefined;
    },
  };
}
