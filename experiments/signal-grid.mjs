// Public, unverified observations only. No account, order, AI, simulator or model writes.
import { readFileSync, statSync } from "node:fs";
import { dayBounds } from "../day-run.mjs";
import { stockholm } from "../public/decision.mjs";

export const version = "xsto-cross-section-v1";
const horizons = [2, 3, 4, 5, 6];
const signs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const range = [-2, -1, 0, 1, 2];
const depth = 6, ahead = 3, lastFit = 11;
export const auditStart = lastFit + ahead + 1;

function requireValid(value, error) {
  if (!value) throw new Error(error);
}

export function grid() {
  const rules = [];
  for (const lag of horizons)
    for (const [trend, recent] of signs)
      for (const day of range)
        for (const turnover of range)
          for (const flow of range)
            for (const tight of [0, 1, 2, 3])
              rules.push({
                id: "S" + String(1 + rules.length).padStart(5, "0"),
                lag, trend, recent, day, turnover, flow, tight,
              });
  return rules;
}

const rules = grid();

export function frame(snapshot) {
  const { source, expected, rows, fetched, freshness } = snapshot;
  requireValid(
    source === "avanza-public" && freshness === "unverified" &&
    Number.isSafeInteger(fetched) && Array.isArray(rows) &&
    rows.length > 0 && rows.length <= 4000 && rows.length === expected,
    "Förväntade en fullständig publik observation.",
  );
  const { open, close } = dayBounds(stockholm(fetched));
  requireValid(fetched >= open && fetched < close + 300000, "Utanför handelsdagen.");
  const byBook = new Map();
  for (const row of rows) {
    requireValid(
      typeof row.book === "string" && /^[1-9]\d{0,14}$/.test(row.book) &&
      !byBook.has(row.book) && row.venue === "XSTO" &&
      (row.time === null || (Number.isSafeInteger(row.time) && row.time <= fetched)),
      "Ogiltig orderbok, handelsplats eller tid.",
    );
    byBook.set(row.book, row);
  }
  return { fetched, byBook };
}

function contiguous(frames, from, to) {
  for (let i = from + 1; i <= to; i++) {
    const ms = frames[i].fetched - frames[i - 1].fetched;
    if (ms < 45000 || ms > 90000) return false;
  }
  return true;
}

function priced(row, at) {
  return row?.currency === "SEK" && Number.isFinite(row.price) && row.price > 0 &&
    Number.isSafeInteger(row.time) && row.time >= at - 1200000 &&
    stockholm(row.time) === stockholm(at);
}

function spread(row) {
  return Number.isFinite(row.ask) && Number.isFinite(row.bid) && row.bid > 0 &&
    row.ask > row.bid ? (row.ask - row.bid) / row.bid : Infinity;
}

// Use a common universe across lags. Never use a future row to remove a candidate.
function universe(frames, t) {
  return candidates(frames, t, false);
}

// Separate research sample. Keep the original ranking and receipts unchanged.
export function widerUniverse(frames, t) {
  return candidates(frames, t, true);
}

function candidates(frames, t, wide) {
  if (!contiguous(frames, t - depth, t)) return [];
  const selected = [];
  for (const row of frames[t].byBook.values()) {
    if (!(priced(row, frames[t].fetched) && row.price >= 5 && (wide || row.ask <= 249) &&
       spread(row) <= 0.003 && Number.isFinite(row.day) &&
       Number.isFinite(row.turnover) && row.turnover >= 1000000)) continue;
    const history = [row];
    for (let j = 1; j <= depth; j++) {
      const prior = frames[t - j], old = prior.byBook.get(row.book);
      if (!(priced(old, prior.fetched) && Number.isFinite(old.turnover) && old.turnover > 0 &&
        old.turnover <= history[j - 1].turnover && old.time <= history[j - 1].time)) break;
      history.push(old);
    }
    if (history.length === depth + 1 && row.time > history[wide ? depth : 1].time) selected.push(history);
  }
  return selected.sort((a, b) => Number(a[0].book) - Number(b[0].book));
}

// Twice the average zero-based rank, so exact ties and totals use integer arithmetic.
function rank(rows, score) {
  const values = rows.map((r, i) => ({ i, value: score(r) })).sort((a, b) => a.value - b.value);
  const out = new Int32Array(rows.length);
  for (let first = 0, end; first < values.length; first = end) {
    end = first + 1;
    while (end < values.length && values[first].value === values[end].value) end++;
    for (let k = first; k < end; k++) out[values[k].i] = first + end - 1;
  }
  return out;
}

function picks(rows) {
  if (rows.length < 2) return [];
  const day = rank(rows, (a) => a[0].day);
  const turnover = rank(rows, (a) => a[0].turnover);
  const tight = rank(rows, (a) => -spread(a[0]));
  const recent = rank(rows, (a) => Math.log(a[0].price / a[1].price));
  const history = horizons.map((lag) => ({
    trend: rank(rows, (a) => Math.log(a[0].price / a[lag].price)),
    flow: rank(rows, (a) => (a[0].turnover - a[lag].turnover) / a[lag].turnover),
  }));
  return rules.map((r) => {
    const h = history[r.lag - 2];
    let best = -Infinity, index = -1;
    for (let i = 0; i < rows.length; i++) {
      const score = r.trend * h.trend[i] + r.recent * recent[i] + r.day * day[i] +
        r.turnover * turnover[i] + r.flow * h.flow[i] + r.tight * tight[i];
      if (score > best) {
        best = score;
        index = i;
      }
    }
    return rows[index][0].book;
  });
}

// Observe first, then score a fixed three snapshots later. A stale outcome stays missing.
function outcome(now, end) {
  const later = end.byBook.get(now.book);
  if (!priced(later, end.fetched) || later.time <= now.time) return null;
  return {
    moveBps: 10000 * (later.price / now.price - 1),
    bidVsAskBps: Number.isFinite(spread(later)) ? 10000 * (later.bid / now.ask - 1) : null,
  };
}

function step(frames, t) {
  const rows = universe(frames, t);
  const books = picks(rows);
  const counts = new Map();
  for (const book of books) counts.set(book, (counts.get(book) ?? 0) + 1);
  const end = frames[t + ahead];
  const settled = !!end && contiguous(frames, t, t + ahead);
  const labels = new Map();
  let sum = 0;
  if (settled)
    for (const [r] of rows) {
      const value = outcome(r, end);
      if (value) {
        labels.set(r.book, value);
        sum += value.moveBps;
      }
    }
  const control = labels.size >= 2 ? sum / labels.size : null;
  const summary = {
    index: t, fetched: frames[t].fetched, target: end?.fetched ?? null,
    phase: t <= lastFit ? "fit" : t < auditStart ? "buffer" : "audit",
    eligible: rows.length, chosen: counts.size, priced: labels.size, controlBps: control,
    status: !books.length ? "no-signal" : !end ? "pending" : !settled ? "gap" :
      control === null ? "no-baseline" : "observed",
    selections: [...counts].sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0])),
  };
  return { summary, books, labels };
}

function stats() {
  return { n: 0, missing: 0, positive: 0, beat: 0, move: 0, edge: 0, paired: 0, gap: 0 };
}
function add(s, book, result) {
  const label = result.labels.get(book), control = result.summary.controlBps;
  if (!label || control === null) {
    s.missing++;
    return;
  }
  s.n++;
  s.move += label.moveBps;
  s.edge += label.moveBps - control;
  if (label.moveBps > 0) s.positive++;
  if (label.moveBps > control) s.beat++;
  if (label.bidVsAskBps !== null) {
    s.paired++;
    s.gap += label.bidVsAskBps;
  }
}
function summarize(s) {
  return {
    n: s.n, missing: s.missing, positive: s.positive, beat: s.beat,
    meanBps: s.n ? s.move / s.n : null, excessBps: s.n ? s.edge / s.n : null,
    pairs: s.paired, meanBidVsAskBps: s.paired ? s.gap / s.paired : null,
  };
}

export function evaluateGrid(snapshots, { detail = false } = {}) {
  requireValid(Array.isArray(snapshots) && snapshots.length > 0 && snapshots.length <= 540,
    "Förväntade observationer från en handelsdag.");
  const frames = snapshots.map(frame);
  const day = stockholm(frames[0].fetched);
  requireValid(frames.every((f, i) => stockholm(f.fetched) === day &&
    (!i || f.fetched > frames[i - 1].fetched)), "Kontrollera dag och tidsordning.");
  const fit = rules.map(stats), audit = rules.map(stats);
  const history = [], paths = rules.map(() => "");
  let leader = -1, complete = 0, signals = 0, missing = 0, scored = 0, pending = 0;
  let sameBest = 0;
  const chosenPath = [];
  for (let t = depth; t < frames.length; t++) {
    // All six training labels can be known at t=14. The next decision is held out.
    if (t === auditStart - 1) {
      for (let i = 0; i < rules.length; i++) {
        if (fit[i].n !== lastFit - depth + 1) continue;
        complete++;
        if (leader === -1 || fit[i].edge > fit[leader].edge) {
          leader = i;
          sameBest = 1;
        } else if (fit[i].edge === fit[leader].edge) sameBest++;
      }
    }
    const result = step(frames, t);
    const { summary, books, labels } = result;
    history.push(summary);
    const stage = summary.phase === "fit" ? fit : summary.phase === "audit" ? audit : null;
    signals += books.length;
    for (let i = 0; i < rules.length; i++) {
      const book = books[i];
      if (detail) paths[i] += (t === depth ? "" : ",") + (book ?? "-");
      if (summary.target === null) {
        if (book) pending++;
        continue;
      }
      if (book) {
        if (summary.controlBps !== null && labels.has(book)) scored++;
        else missing++;
      }
      if (stage) add(stage[i], book, result);
    }
    if (t >= auditStart && leader !== -1) {
      const book = books[leader] ?? null;
      chosenPath.push({
        index: t, book, fetched: summary.fetched, target: summary.target,
        controlBps: summary.controlBps, outcome: labels.get(book) ?? null,
      });
    }
  }
  requireValid(signals === scored + missing + pending, "Antalet signaler stämmer inte.");
  const latest = frames.at(-1);
  const allPicks = new Set(history.flatMap((s) => s.selections.map(([book]) => book)));
  const report = {
    version, day, source: "avanza-public", freshness: "unverified", researchOnly: true,
    from: frames[0].fetched, to: latest.fetched, observations: frames.length,
    rows: frames.reduce((sum, f) => sum + f.byBook.size, 0), variants: rules.length,
    signals, scored, missing, pending, uniqueBooks: allPicks.size,
    uniquePaths: detail && signals ? new Set(paths).size : null,
    fit: {
      lockedAt: frames[auditStart - 1]?.fetched ?? null, complete, sameBest,
      choice: leader < 0 ? null : rules[leader],
      metrics: leader < 0 ? null : summarize(fit[leader]),
    },
    audit: leader < 0 ? null : { metrics: summarize(audit[leader]), decisions: chosenPath },
    history,
  };
  if (detail) report.byRule = rules.map((rule, i) => ({
    ...rule, fit: summarize(fit[i]), audit: summarize(audit[i]), path: paths[i],
  }));
  return report;
}

export function readFrames(file) {
  requireValid(typeof file === "string" && file.endsWith(".jsonl") &&
    statSync(file).size <= 128 * 1024 * 1024, "Ange en lokal JSONL-fil på högst 128 MiB.");
  const contents = readFileSync(file, "utf8");
  requireValid(contents.endsWith("\n"), "Vänta tills sista raden har skrivits färdigt.");
  return contents.trimEnd().split("\n").map((line) => JSON.parse(line));
}

if (import.meta.main) {
  const [file, option, ...extra] = process.argv.slice(2);
  requireValid(!extra.length && (!option || option === "--detail"),
    "Ange en JSONL-fil och eventuellt --detail.");
  console.log(JSON.stringify(evaluateGrid(readFrames(file), { detail: option === "--detail" })));
}

export { universe as signalUniverse, picks as signalPicks };
