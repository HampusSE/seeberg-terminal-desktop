// Endast frysta dagsslut. Ingen bankanslutning, modellserver eller orderfunktion.
import { createHash } from "node:crypto";
import { stockholm, sessionEnd } from "./public/decision.mjs";
import params from "./outlook-model.json" with { type: "json" };
export const hash = (data) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
export const version = "xsto-1-" + hash(params).slice(0, 10);
export const minuteAt = (at) => {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(at)
    .split(":");
  return +parts[0] * 60 + +parts[1];
};
export function sessionNear(d, step) {
  const t = Date.parse(d + "T12:00Z");
  for (let i = 1; i <= 10; i++) {
    const k = new Date(t + i * step * 86400000).toISOString().slice(0, 10);
    if (sessionEnd(k)) return k;
  }
  return null;
}
export function sequence(d, n) {
  const a = [];
  while (d && a.length < n) {
    a.push(d);
    d = sessionNear(d, 1);
  }
  return a;
}
export function timing(at) {
  const d = stockholm(at),
    minute = minuteAt(at),
    end = sessionEnd(d);
  const finished = end && minute >= end + 20;
  const settled = finished ? d : sessionNear(d, -1);
  const next = settled && sessionNear(settled, 1);
  return {
    today: d,
    settled,
    next,
    canLock: !!(settled && next && (next > d || (next === d && minute < 535))),
    canClose: !!(settled && next && (next > d || (next === d && minute < 540))),
  };
}
const numeric = (a, b) => a - b;
const median = (values) => {
  const a = values.slice().sort(numeric),
    n = a.length;
  return (a[(n - 1) >> 1] + a[n >> 1]) / 2;
};
const sum = (items) => items.reduce((a, b) => a + b, 0);
function sigma(a) {
  const m = sum(a) / a.length;
  return Math.sqrt(sum(a.map((x) => (x - m) ** 2)) / (a.length - 1));
}
function top(list, get, limit = 5) {
  return list
    .slice()
    .sort((a, b) => get(b) - get(a) || Number(a.book) - Number(b.book))
    .slice(0, limit);
}
const change = (v, u) => (v > 0 && u > 0 ? (v / u - 1) * 100 : null);
function variation(now, prev) {
  const m = new Map();
  for (const [book, r] of now) {
    const before = prev.get(book);
    if (before && before.currency === r.currency) m.set(book, change(r.close, before.close));
  }
  return m;
}
function extremes(v) {
  const a = [...v].map(([book, move]) => ({ book, move: Math.round(move * 1e8) / 1e8 }));
  return {
    up: top(
      a.filter((x) => x.move > 0),
      (x) => x.move,
    ).map((r) => r.book),
    down: top(
      a.filter((x) => x.move < 0),
      (x) => -x.move,
    ).map((r) => r.book),
  };
}
const dot = (x, w) => sum(x.map((v, i) => v * w[i]));
const bound = (x) => Math.min(5, Math.max(-5, x));
function estimate(values) {
  const z = values.map((v, i) => {
    const [mean, sd, missing] = params.scale[i];
    const val = v === null ? missing : [4, 5, 6, 9, 10, 11].includes(i) ? Math.log1p(v) : v;
    return bound((val - mean) / sd);
  });
  const x = [1, ...z];
  if (!x.every(Number.isFinite)) throw Error("Ogiltigt modellunderlag.");
  return { up: dot(x, params.rise), down: dot(x, params.fall), move: dot(x, params.move) };
}
export const emptyLearner = () => ({ n: 0, w: Array(8).fill(0) });
const sign = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const lean = (x) => (Math.abs(x) < Math.log(1.5) ? 0 : sign(x));
function learnInputs(c) {
  return [
    1,
    bound(c.up - c.down),
    bound(c.r1 / 4),
    bound(c.r5 / 8),
    bound(Math.log1p(c.volumeRatio) - Math.log(2)),
    bound(c.sigma / 4),
    c.event ? 1 : 0,
    bound(c.relative / 4),
  ];
}
export function predict(frames, learner = emptyLearner()) {
  if (frames.length !== 21) throw Error("21 börsdagar krävs.");
  const hist = frames.map((f) => new Map(f.map((r) => [r.book, r])));
  const deltas = hist.slice(1).map((m, i) => variation(m, hist[i]));
  const center = median([...deltas[19].values()]);
  const often = new Map();
  for (const d of deltas) {
    const { up, down } = extremes(d);
    for (const key of [...up, ...down]) often.set(key, 1 + (often.get(key) ?? 0));
  }
  const all = [];
  for (const [book, now] of hist[20]) {
    const trail = hist
      .map((m) => m.get(book))
      .map((r) => (r?.currency === now.currency ? r : null));
    const recent = trail.slice(1).filter(Boolean);
    const prices = recent.map((r) => r.close);
    const vols = trail
      .slice(0, 20)
      .filter(Boolean)
      .map((r) => r.volume);
    const returns = deltas.map((m) => m.get(book)).filter(Number.isFinite);
    const r1 = deltas[19].get(book),
      r5 = change(now.close, trail[15]?.close),
      r20 = change(now.close, trail[0]?.close);
    if (
      ![r1, r5, r20].every(Number.isFinite) ||
      Math.min(returns.length, vols.length, prices.length) < 15
    )
      continue;
    const sigma20 = sigma(returns),
      volumeRatio = now.volume / median(vols),
      relative = r1 - center;
    const turnover = now.currency === "SEK" ? median(recent.map((r) => r.close * r.volume)) : null;
    const scores = estimate([
      r1,
      r5,
      r20,
      relative,
      sigma20,
      volumeRatio,
      turnover,
      change(now.close, Math.max(...prices)),
      change(now.close, Math.min(...prices)),
      now.close,
      Math.abs(r1),
      Math.abs(r5),
      -r1 * Math.sign(r5 - r1),
    ]);
    const entry = {
      book,
      name: now.name,
      ticker: now.ticker,
      currency: now.currency,
      price: now.close,
      curve: trail.map((t) => t?.close ?? null),
      report: now.report || null,
      event: now.event || null,
      turnover,
      sigma: sigma20,
      r1,
      r5,
      volumeRatio,
      relative,
      appearances: often.get(book) ?? 0,
      ...scores,
    };
    entry.fixed = lean(entry.up - entry.down);
    entry.adaptive = learner.n < 20 ? 0 : lean(dot(learnInputs(entry), learner.w));
    all.push(entry);
  }
  const lists = {};
  for (const [key, score] of Object.entries({
    move: (r) => r.move,
    up: (r) => r.up,
    down: (r) => r.down,
    frequent: (r) => r.appearances,
    volatility: (r) => r.sigma,
    absolute: (r) => Math.abs(r.r1),
  })) {
    lists[key] = top(all, score).map((r) => r.book);
  }
  const keys = new Set(Object.values(lists).flat());
  return {
    eligible: all.length,
    lists,
    items: all.filter((r) => keys.has(r.book)).sort((a, b) => +a.book - +b.book),
    learner: structuredClone(learner),
  };
}
// Used both for the read-only intraday preview and the final daily score.
export function scoreMoves(plan, prior, actual) {
  const market = variation(
    new Map(actual.map((r) => [r.book, r])),
    new Map(prior.map((r) => [r.book, r])),
  );
  const { up, down } = extremes(market);
  if (up.length < 5 || down.length < 5 || market.size < Math.ceil(0.9 * prior.length)) return null;
  const picks = {},
    side = {};
  for (const [name, books] of Object.entries(plan.lists)) {
    picks[name] = {
      up: books.filter((b) => up.includes(b)).length,
      down: books.filter((b) => down.includes(b)).length,
      missing: books.filter((b) => !market.has(b)).length,
      first: books.filter((b) => b === up[0] || b === down[0]).length,
    };
  }
  const measured = plan.lists.move.map((book) => plan.items.find((c) => c.book === book));
  for (const [key, decide] of Object.entries({
    fixed: (c) => c.fixed,
    adaptive: (c) => c.adaptive,
    trend: (c) => sign(c.r1),
    reversal: (c) => -sign(c.r1),
  })) {
    const s = (side[key] = { correct: 0, wrong: 0, skip: 0, flat: 0, missing: 0 });
    for (const c of measured) {
      const y = market.get(c.book),
        v = decide(c);
      s[
        !Number.isFinite(y)
          ? "missing"
          : !v
            ? "skip"
            : y === 0
              ? "flat"
              : sign(y) === v
                ? "correct"
                : "wrong"
      ]++;
    }
  }
  const prices = Object.fromEntries(plan.items.map((x) => [x.book, market.get(x.book) ?? null]));
  return { up, down, measured: market.size, picks, prices, side };
}
export function evaluate(plan, prior, actual) {
  const observation = scoreMoves(plan, prior, actual);
  if (!observation) return null;
  const measured = plan.lists.move.map((book) => plan.items.find((c) => c.book === book));
  // Samma låsta femma. Ett steg i skuggmodellen först när hela dagens utfall är känt.
  const next = structuredClone(plan.learner);
  const delta = Array(next.w.length).fill(0);
  for (const c of measured) {
    const y = observation.prices[c.book];
    if (!Number.isFinite(y) || y === 0) continue;
    const x = learnInputs(c);
    const err = (y > 0 ? 1 : 0) - 1 / (1 + Math.exp(-dot(x, plan.learner.w)));
    for (let j = 0; j < x.length; j++) delta[j] += x[j] * err;
    next.n++;
  }
  if (next.n > plan.learner.n) next.w = next.w.map((w, j) => bound(w * 0.995 + 0.04 * delta[j]));
  return { ...observation, next };
}
