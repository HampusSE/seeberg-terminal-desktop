// Diagnostics read one day of the existing tape. No feeds, bank session, or
// updates to the lab. Outcome times are never consulted by the two selectors.
import { inflateRawSync } from "node:zlib";
import { setImmediate as release } from "node:timers/promises";
import { z } from "zod";
import { check } from "./engine.mjs";
import { coverageChoice, coverageComparison, coverageVersion } from "./coverage-rule.mjs";
import { dayBounds } from "./day-run.mjs";
import { pair, usable, maxWindow } from "./signal-window.mjs";
import { refine } from "./lab-breadth.mjs";

const minute = 60000,
  maxDelay = maxWindow + 20 * minute,
  count = 10000;
const unpack = (bytes) => JSON.parse(inflateRawSync(bytes, { maxOutputLength: 4000000 }));
const finite = (n) => Number.isSafeInteger(n) && n > 0;
const input = z.strictObject({ run: z.int().positive(), day: z.iso.date() });
const reasonCounts = () => ({ noFirst: 0, lateFirst: 0, noSecond: 0, lateSecond: 0, noControl: 0 });
function readFrame(fetched, raw) {
  check(raw, "Listan saknas i inspelningen.");
  const rows = unpack(raw);
  check(Array.isArray(rows) && rows.length >= 2 && rows.length <= 4000, "Listan är ofullständig.");
  const byBook = new Map();
  for (const row of rows) {
    check(
      typeof row.book === "string" &&
        /^[1-9]\d{0,14}$/.test(row.book) &&
        !byBook.has(row.book) &&
        (row.time == null || (finite(row.time) && row.time <= fetched)),
      "Fel i listans id eller tid.",
    );
    byBook.set(row.book, row);
  }
  return { fetched, byBook };
}

// Replay the lab's first qualifying observation, then explain any missing pair.
// A late visible trade is evidence of a missed window, not of a trading halt.
export function describePair(frames, book, at, close, label) {
  const window = frames.filter((f) => f.fetched > at && f.fetched <= at + maxDelay);
  const observed = pair(window, book, at, close);
  check(
    label === null
      ? observed === null
      : observed &&
          observed.from === label?.from &&
          observed.to === label?.to &&
          observed.moveBps === label?.moveBps,
    "Lagrade avslut och listor stämmer inte. Välj en annan dag.",
  );
  const info = { reason: "noFirst", first: null, second: null, firstSeen: null, secondSeen: null };
  for (const f of window) {
    const row = f.byBook.get(book);
    if (!usable(row, at, close)) continue;
    if (info.first === null) {
      info.first = row.time;
      info.firstSeen = f.fetched;
      if (row.time > at + 90000) return { ...info, reason: "lateFirst" };
      info.reason = "noSecond";
    } else if (row.time >= info.first + 180000) {
      info.second = row.time;
      info.secondSeen = f.fetched;
      info.reason = observed ? "ok" : "lateSecond";
      break;
    }
  }
  return info;
}

export function explainRound(db, round, now) {
  if (!round.labels || round.due > now) return null;
  const { run, day, anchor, items, labels } = round;
  const frames = db
    .prepare(
      "SELECT fetched,data FROM frames WHERE run=? AND day=? AND fetched>? AND fetched<=? ORDER BY fetched LIMIT 40",
    )
    .all(run, day, anchor, anchor + maxDelay)
    .map((r) => readFrame(r.fetched, r.data));
  const { close } = dayBounds(day);
  return Object.fromEntries(
    items.map(({ book, id }) => [id, describePair(frames, book, anchor, close, labels[id])]),
  );
}

function election(point, n, idx, previous) {
  const bytes = Buffer.from(point.picks);
  check(bytes.length === count * 2 && n >= 2 && n <= 4000, "Ofullständig regelkarta.");
  const choices = new Uint16Array(count),
    votes = new Uint16Array(n);
  for (let i = 0; i < count; i++) {
    const c = bytes.readUInt16LE(i * 2);
    check(c < n, "Val saknas för en regel.");
    choices[i] = c;
    votes[c]++;
  }
  const pos = choices[idx];
  const distinct = votes.filter(Boolean).length;
  check(distinct === point.distinct_n, "Fel antal aktieval.");
  return {
    pos,
    votes,
    top: Math.max(...votes),
    distinct,
    classes: previous === true ? true : refine(previous, choices),
  };
}
function rate(a, b) {
  return b ? (100 * a) / b : null;
}
function median(values) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return (sorted[Math.floor(sorted.length / 2)] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
}
function periods(items, open) {
  const groups = new Map();
  for (const row of items) {
    const slot = open + Math.floor((row.at - open) / (30 * minute)) * 30 * minute;
    if (!groups.has(slot))
      groups.set(slot, { slot, total: 0, measured: 0, missing: 0, pending: 0 });
    const v = groups.get(slot);
    v.total++;
    v[row.reason === "ok" ? "measured" : row.reason === "pending" ? "pending" : "missing"]++;
  }
  return [...groups.values()];
}

// Obtain just the selected rule's observation count for the home page.
// A result from a later clock or inconsistent metadata is never shown.
export function latestSample(db, run, now) {
  if (run.archive || !/^S\d{5}$/.test(run.rule)) return null;
  const row = db
    .prepare(
      "SELECT day,count(*) n,count(labels) done,max(at) newest,max(CASE WHEN labels IS NOT NULL THEN deadline END) lastDue FROM decisions WHERE run=? GROUP BY day ORDER BY day DESC LIMIT 1",
    )
    .get(run.id);
  if (!row || row.newest > now || row.lastDue > now) return null;
  const pending = row.n - row.done,
    idx = Number(run.rule.slice(1)) - 1;
  if (!row.done) return { day: row.day, done: 0, measured: 0, pending };
  const data = db.prepare("SELECT totals FROM scores WHERE run=? AND day=?").get(run.id, row.day);
  if (!data || idx < 0 || idx >= count) return null;
  const scores = inflateRawSync(data.totals, { maxOutputLength: count * 32 });
  if (scores.length !== count * 32) return null;
  const measured = scores.readDoubleLE(idx * 32);
  return Number.isSafeInteger(measured) && measured >= 0 && measured <= row.done
    ? { day: row.day, done: row.done, measured, pending }
    : null;
}

function analysisSet(db, day, run, cut, now) {
  // Read only short queries. Do not retain a transaction across yields.
  const points = db
    .prepare(
      "SELECT at,deadline,ids,picks,distinct_n,labels,control FROM decisions WHERE run=? AND day=? AND at>=? AND at<=? ORDER BY at LIMIT 801",
    )
    .all(run, day, cut, now);
  const times = db
    .prepare(
      "SELECT fetched FROM frames WHERE run=? AND day=? AND fetched<=? ORDER BY fetched LIMIT 801",
    )
    .all(run, day, now)
    .map((r) => r.fetched);
  check(
    times.length && times.length <= 800 && points.length <= times.length,
    "Ofullständig inspelning.",
  );
  const read = db.prepare("SELECT data FROM frames WHERE run=? AND day=? AND fetched=?");
  const frames = new Map();
  const frame = (i) => {
    const at = times[i];
    if (!frames.has(at)) {
      const data = read.get(run, day, at)?.data;
      frames.set(at, readFrame(at, data));
      if (frames.size > 48) frames.delete(frames.keys().next().value);
    }
    return frames.get(at);
  };
  return { times, frame, points };
}

// Recheck the whole basket before counting choices. An inconsistent day must
// never look like a string of losses or like a day with no missing data.
function validateLabels(raw, control, ids, frames, at, close) {
  const labels = unpack(raw);
  check(Array.isArray(labels) && labels.length === ids.length, "Fel antal utfall.");
  let n = 0,
    sum = 0;
  for (const [i, [book]] of ids.entries()) {
    const actual = pair(frames, book, at, close),
      saved = labels[i];
    check(
      actual === null
        ? saved === null
        : saved?.from === actual.from &&
            saved.to === actual.to &&
            saved.moveBps === actual.moveBps &&
            Number.isFinite(actual.moveBps),
      "Prisparet stämmer inte med listan.",
    );
    if (actual) {
      n++;
      sum += actual.moveBps;
    }
  }
  check((n >= 2 ? sum / n : null) === control, "Jämförelsegruppen stämmer inte.");
  return labels;
}

export async function qualityDay(db, args, days, clock, active = () => true) {
  const valid = input.safeParse(args);
  check(valid.success, "Välj ett prov och ett datum.");
  const { run, day } = valid.data;
  const info = days().find((d) => d.run === run && d.day === day);
  check(
    info && Number.isSafeInteger(info.cut) && /^S\d{5}$/.test(info.rule),
    "Dagen saknar en låst regel.",
  );
  const idx = Number(info.rule.slice(1)) - 1;
  check(idx >= 0 && idx < count, "Okänd regel.");
  const now = clock(),
    { open, close } = dayBounds(day);
  const { times, frame, points } = analysisSet(db, day, run, info.cut, now);
  const rows = [],
    unique = new Set(),
    reasons = reasonCounts(),
    age = [],
    lags = [];
  let priorEnd = 0,
    measured = 0,
    pending = 0,
    nonOverlapping = 0,
    chosen = 0,
    settledChoices = 0,
    withPair = 0,
    sharedVotes = 0,
    mostVotes = 0,
    matchedVotes = 0,
    classes,
    last = -1,
    yieldAt = performance.now() + 6;
  for (const [j, d] of points.entries()) {
    if (j === 0 || performance.now() >= yieldAt) {
      await release();
      check(active(), "Läsningen avbröts.");
      yieldAt = performance.now() + 6;
    }
    const k = times.findLastIndex((t) => t <= d.at);
    check(
      k >= 6 && k > last && d.deadline === d.at + maxDelay && d.at + maxWindow <= close,
      "Beslutets tid är oklar.",
    );
    last = k;
    const past = Array.from({ length: 7 }, (_, i) => frame(k - 6 + i));
    const ids = unpack(d.ids);
    check(
      Array.isArray(ids) &&
        ids.every(
          (x, i) =>
            Array.isArray(x) &&
            x.length === 2 &&
            typeof x[1] === "string" &&
            x[1].length <= 60 &&
            (!i || Number(x[0]) > Number(ids[i - 1][0])),
        ),
      "Ogiltig aktielista.",
    );
    const { pos, votes, top, distinct, classes: next } = election(d, ids.length, idx, classes);
    classes = next;
    if (classes !== true && j % 10 === 9 && new Set(classes).size === count) classes = true;
    const [book, ticker] = ids[pos],
      c = coverageChoice(ids, past, d.at);
    const ageMs = d.at - past[6].byBook.get(book).time;
    age.push(ageMs);
    chosen += distinct;
    mostVotes += top;
    sharedVotes += votes[pos];
    let labels = null,
      detail = { reason: "pending", first: null, second: null, firstSeen: null, secondSeen: null },
      separate = false;
    if (d.labels !== null && d.deadline <= now) {
      settledChoices += distinct;
      const later = [];
      for (let i = k + 1; i < times.length && times[i] <= d.deadline; i++) {
        if (performance.now() >= yieldAt) {
          await release();
          check(active(), "Läsningen avbröts.");
          yieldAt = performance.now() + 6;
        }
        later.push(frame(i));
      }
      labels = validateLabels(d.labels, d.control, ids, later, d.at, close);
      detail = describePair(later, book, d.at, close, labels[pos]);
      if (detail.first !== null) lags.push(detail.firstSeen - detail.first);
      if (detail.reason === "ok" && d.control === null) detail.reason = "noControl";
      if (detail.reason === "ok") {
        measured++;
        if (detail.first > priorEnd) {
          priorEnd = detail.second;
          separate = true;
          nonOverlapping++;
        }
      } else reasons[detail.reason]++;
      if (d.control !== null)
        for (const [i, v] of votes.entries()) {
          if (!v || !labels[i]) continue;
          withPair++;
          matchedVotes += v;
          unique.add([ids[i][0], labels[i].from, labels[i].to].join("/"));
        }
    } else pending++;
    const mark = ({ book, index, advances }) => ({
      book,
      ticker: ids[index][1],
      advances,
      measured: labels ? labels[index] !== null : null,
    });
    rows.push({
      at: d.at,
      due: d.deadline,
      book,
      ticker,
      ageMs,
      shared: votes[pos],
      choices: distinct,
      eligible: ids.length,
      separate,
      ...detail,
      volume: mark(c.volume),
      activity: mark(c.activity),
    });
  }
  const total = rows.length,
    done = total - pending;
  const gaps = times.flatMap((t, i) =>
    i && t - times[i - 1] > 90000 ? [{ before: times[i - 1], after: t }] : [],
  );
  return {
    day,
    run,
    rule: info.rule,
    now,
    archive: info.archive,
    cut: info.cut,
    ended: info.ended,
    open,
    close,
    frames: times.length,
    first: times[0],
    last: times.at(-1),
    gaps,
    rows,
    periods: periods(rows, open),
    reasons,
    total,
    done,
    pending,
    measured,
    missing: done - measured,
    nonOverlapping,
    next: rows.find((r) => r.reason === "pending")?.due ?? null,
    coverage: rate(measured, done),
    medianAge: median(age),
    medianLag: median(lags),
    diversity: {
      paths: classes === true ? count : new Set(classes).size,
      votes: total * count,
      matchedVotes,
      chosen,
      settledChoices,
      withPair,
      printPairs: unique.size,
      topShare: rate(mostVotes, total * count),
      avgShared: total ? sharedVotes / total : null,
    },
    comparison: { version: coverageVersion, ...coverageComparison(rows) },
  };
}
