// Summarise only the rule locked before the run. No ranking or change to
// saved trades. Daily statistics use stored labels, never a new quote.
import { inflateRawSync } from "node:zlib";
import { setImmediate as yieldLoop } from "node:timers/promises";
import { z } from "zod";
import { check } from "./engine.mjs";
import { dayBounds } from "./day-run.mjs";
import { maxWindow, followThrough } from "./signal-window.mjs";
import { version } from "./experiments/signal-grid.mjs";

const minute = 60000,
  followUp = maxWindow + 20 * minute;
const input = z.strictObject({ run: z.int().positive() });
const validRule = /^S\d{5}$/;
const unpack = (raw) => JSON.parse(inflateRawSync(raw, { maxOutputLength: 4000000 }));
const sum = (list, field) => list.reduce((total, x) => total + x[field], 0);
const mean = (list, field) => (list.length ? sum(list, field) / list.length : null);
const sorted = (list) => list.slice().sort((a, b) => a.edge - b.edge || a.day.localeCompare(b.day));
const median = (items) =>
  items.length
    ? (items[Math.floor(items.length / 2)].edge + items[Math.floor((items.length - 1) / 2)].edge) /
      2
    : null;

function counter() {
  return { total: 0, pending: 0, n: 0, above: 0, move: 0, control: 0 };
}
function add(c, point) {
  c.total++;
  if (point === undefined) c.pending++;
  else if (point !== null) {
    c.move += point.move;
    c.control += point.control;
    c.n++;
    if (point.move > point.control) c.above++;
  }
}
function stats(c) {
  const done = c.total - c.pending;
  return {
    total: c.total,
    pending: c.pending,
    done,
    missing: done - c.n,
    n: c.n,
    above: c.above,
    move: c.n ? c.move / c.n : null,
    control: c.n ? c.control / c.n : null,
    edge: c.n ? (c.move - c.control) / c.n : null,
  };
}

// Choose the spaced sample in decision order, before checking availability.
// Selecting only measurable outcomes first would bias the missing-rate test.
export function summarizePoints(points) {
  const all = counter(),
    spaced = counter();
  let prior = 0,
    last = -Infinity;
  for (const { at, result } of points) {
    check(Number.isSafeInteger(at) && at > prior, "Otydlig ordning i provet.");
    prior = at;
    const include = at - last >= maxWindow;
    if (include) last = at;
    add(all, result);
    if (include) add(spaced, result);
  }
  return { all: stats(all), spaced: stats(spaced) };
}

// Equal daily weights keep a long trading session from deciding the result.
// The leave-one-out range is descriptive. It is not a confidence interval.
export function dailyBalance(rows, method) {
  const eligible = rows
    .filter((d) => d.finished && d[method].n > 0)
    .map((d) => ({ day: d.day, partial: d.partial, ...d[method] }));
  const ordered = sorted(eligible),
    best = ordered.at(-1),
    n = ordered.length;
  // Preserve chronological order when ties are removed.
  const top = best && ordered.find((x) => x.edge === best.edge);
  const without = (d) =>
    mean(
      eligible.filter((x) => x.day !== d.day),
      "edge",
    );
  const points = sum(eligible, "n");
  return {
    days: n,
    partial: eligible.filter((x) => x.partial).length,
    points,
    done: sum(
      rows.filter((d) => d.finished).map((d) => d[method]),
      "done",
    ),
    beat: eligible.filter((x) => x.edge > 0).length,
    flat: eligible.filter((x) => x.edge === 0).length,
    move: mean(eligible, "move"),
    control: mean(eligible, "control"),
    edge: mean(eligible, "edge"),
    median: median(ordered),
    weighted: points ? eligible.reduce((acc, x) => acc + x.n * x.edge, 0) / points : null,
    strongest: top?.day ?? null,
    weakest: ordered[0]?.day ?? null,
    low: n >= 2 ? without(top) : null,
    high: n >= 2 ? without(ordered[0]) : null,
  };
}

function observation(row, now, close) {
  check(
    row.deadline === row.at + followUp && row.at + maxWindow <= close,
    "Beslutets uppföljningstid stämmer inte.",
  );
  if (row.labels === null || row.deadline > now) return undefined;
  const labels = unpack(row.labels),
    ids = unpack(row.ids);
  check(
    Array.isArray(labels) &&
      labels.length >= 2 &&
      labels.length <= 4000 &&
      labels.length === ids.length &&
      row.choice?.byteLength === 2 &&
      row.bytes === 20000,
    "Beslutet är ofullständigt.",
  );
  const i = Buffer.from(row.choice).readUInt16LE(0);
  check(i < labels.length, "Valet saknas i gruppen.");
  let total = 0,
    n = 0;
  for (const v of labels) {
    if (v === null) continue;
    check(
      Number.isFinite(v?.moveBps) &&
        Number.isSafeInteger(v.from) &&
        Number.isSafeInteger(v.to) &&
        v.from > row.at &&
        v.from <= row.at + 90000 &&
        v.to - v.from >= 180000 &&
        v.to - v.from <= 270000 &&
        v.to < close,
      "Avsluten ligger utanför mätfönstret.",
    );
    total += v.moveBps;
    n++;
  }
  check((n >= 2 ? total / n : null) === row.control, "Gruppen stämmer inte med prisparen.");
  return n >= 2 && labels[i] ? { move: labels[i].moveBps, control: row.control } : null;
}

function reconcile(bytes, idx, all) {
  if (!all.done && !bytes) return;
  check(bytes, "Dagspoäng saknas.");
  const sums = inflateRawSync(bytes, { maxOutputLength: 320000 });
  check(sums.length === 320000, "Ofullständig dagspoäng.");
  const read = (i) => sums.readDoubleLE(idx * 32 + i * 8);
  check(
    read(0) === all.n &&
      read(3) === all.above &&
      (!all.n || (read(1) / all.n === all.move && read(2) / all.n === all.control)),
    "Dagsresultatet stämmer inte med laboratoriet.",
  );
}

export async function forwardReport(db, args, clock, active = () => true) {
  const valid = input.safeParse(args);
  check(valid.success, "Välj ett framåttest.");
  const now = clock(),
    { run } = valid.data;
  const source = db.prepare("SELECT body FROM runs WHERE id=?").get(run);
  check(source, "Provet saknas.");
  const meta = JSON.parse(source.body);
  check(
    !meta.archive &&
      meta.version === version &&
      validRule.test(meta.rule) &&
      Number.isSafeInteger(meta.from) &&
      Array.isArray(meta.dates) &&
      [1, 5, 20].includes(meta.dates.length) &&
      meta.dates.every((d, i) => !i || d > meta.dates[i - 1]),
    "Välj ett låst framåttest.",
  );
  const idx = Number(meta.rule.slice(1)) - 1;
  check(idx >= 0 && idx < 10000, "Okänd regel.");
  const lists = db.prepare(
    "SELECT fetched FROM frames WHERE run=? AND day=? AND fetched<=? ORDER BY fetched LIMIT 801",
  );
  const read = db.prepare(
    "SELECT at,deadline,ids,length(picks) bytes,substr(picks,?,2) choice,labels,control FROM decisions WHERE run=? AND day=? AND at<=? ORDER BY at LIMIT 801",
  );
  const score = db.prepare("SELECT totals FROM scores WHERE run=? AND day=?");
  const rows = [];
  let yieldAt = 0;
  for (const day of meta.dates) {
    await yieldLoop();
    check(active(), "Läsningen avbröts.");
    const { open, close } = dayBounds(day);
    const end = close + followThrough;
    // Snapshot one trading day, release the read lock before decompression.
    let times, decisions, stored;
    db.exec("BEGIN");
    try {
      times = lists.all(run, day, now).map((x) => x.fetched);
      decisions = read.all(1 + 2 * idx, run, day, now);
      stored = score.get(run, day);
    } finally {
      db.exec("ROLLBACK");
    }
    check(
      times.length <= 800 && decisions.length <= times.length,
      "För många poster i inspelningen.",
    );
    const first = times[0] ?? null,
      last = times.at(-1) ?? null;
    const gaps = times.filter((t, i) => i && t - times[i - 1] > 90000).length;
    const points = [];
    let k = 0,
      early = false;
    for (const p of decisions) {
      if (performance.now() >= yieldAt) {
        await yieldLoop();
        check(active(), "Läsningen avbröts.");
        yieldAt = performance.now() + 6;
      }
      while (k + 1 < times.length && times[k + 1] <= p.at) k++;
      check(
        k >= 6 && times[k] <= p.at && p.at - times[k] < 45000 && p.at >= Math.max(open, meta.from),
        "Beslut före provstart eller utan lista.",
      );
      if (p.labels !== null && p.deadline > now) early = true;
      points.push({ at: p.at, result: observation(p, now, close) });
    }
    const tally = summarizePoints(points);
    if (!early) reconcile(stored?.totals, idx, tally.all);
    const ended = now >= end;
    const started = now >= Math.max(open, meta.from);
    const cancelled = !!meta.end && meta.end <= now && meta.end < open;
    const finished = ended && !tally.all.pending && !cancelled;
    // The app samples approximately once per minute, including the tail.
    const late = first !== null && first - open > 90000;
    const short = last !== null && ended && end - last > 90000;
    rows.push({
      day,
      until: end,
      ended,
      finished,
      started,
      cancelled,
      first,
      last,
      gaps,
      frames: times.length,
      partial: !!gaps || late || short,
      late,
      short,
      ...tally,
    });
  }
  return {
    run,
    rule: meta.rule,
    from: meta.from,
    now,
    planned: rows.length,
    stopped: !!meta.end && meta.end <= now,
    elapsed: rows.filter((r) => r.ended && !r.cancelled).length,
    rows,
    all: dailyBalance(rows, "all"),
    spaced: dailyBalance(rows, "spaced"),
  };
}
