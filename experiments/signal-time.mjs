// A later download can still contain trades that happened before the decision.
// Measure only reported trade timestamps strictly after a local receipt.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dayBounds } from "../day-run.mjs";
import { stockholm } from "../public/decision.mjs";
import { pair, usable, maxWindow } from "../signal-window.mjs";
export { pair };
import { auditStart, evaluateGrid, frame, readFrames, signalUniverse } from "./signal-grid.mjs";
import { verify } from "./signal-receipt.mjs";

const average = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

function extension(snapshot, previous, close, day) {
  const { fetched, rows, expected, source, freshness } = snapshot;
  if (
    !Number.isSafeInteger(fetched) ||
    fetched <= previous ||
    fetched < close + 300000 ||
    fetched >= close + 1500000 ||
    stockholm(fetched) !== day ||
    source !== "avanza-public" ||
    freshness !== "unverified" ||
    !Array.isArray(rows) ||
    rows.length < 1 ||
    rows.length !== expected ||
    expected > 4000
  )
    throw new Error("Ogiltig uppföljning eller tid.");
  const byBook = new Map();
  for (const r of rows) {
    if (
      r.venue !== "XSTO" ||
      typeof r.book !== "string" ||
      !/^[1-9]\d{0,14}$/.test(r.book) ||
      byBook.has(r.book) ||
      !(r.time === null || (Number.isSafeInteger(r.time) && r.time <= fetched))
    )
      throw new Error("Kontrollera orderböcker och tider i uppföljningen.");
    byBook.set(r.book, r);
  }
  return { fetched, byBook };
}

export function byEventTime(snapshots, locks, additional = [], { detail = false } = {}) {
  const { absent } = verify(locks, snapshots);
  if (absent.length) throw new Error("Saknade beslutskvitton.");
  const report = evaluateGrid(snapshots, { detail: true });
  const frames = snapshots.map(frame);
  const { close } = dayBounds(report.day);
  if (additional.length > 20) throw new Error("Högst tjugo uppföljningar.");
  for (const data of additional)
    frames.push(extension(data, frames.at(-1).fetched, close, report.day));
  const decisions = new Map((report.audit?.decisions ?? []).map((r) => [r.index, r.book]));
  const rows = [];
  const perRule = report.byRule.map((r) => ({
    id: r.id,
    path: r.path.split(","),
    values: [],
    audit: [],
  }));
  let earlier = 0,
    later = 0,
    unpriced = 0,
    pending = 0;
  let eligible = 0,
    possible = 0,
    measured = 0,
    unique = 0;
  for (const step of report.history) {
    const i = step.index;
    const saved = JSON.parse(
      readFileSync(join(locks, "snapshot-" + String(i).padStart(3, "0") + ".json")),
    );
    const at = saved.observed;
    const future = frames.slice(i + 1);
    const end = frames[i + 3];
    for (const [book, n] of step.selections) {
      if (step.target === null) pending += n;
      else {
        const last = end.byBook.get(book),
          initial = frames[i].byBook.get(book);
        if (
          !last ||
          !usable(last, initial.time, Infinity) ||
          last.time < end.fetched - 1200000 ||
          step.controlBps === null
        )
          unpriced += n;
        else if (last.time <= at) earlier += n;
        else later += n;
      }
    }
    if (at + maxWindow > close || !step.chosen) continue;
    const basket = signalUniverse(frames, i);
    const moves = new Map();
    for (const [row] of basket) {
      const match = pair(future, row.book, at, close);
      if (match) moves.set(row.book, match);
    }
    const control = moves.size >= 2 ? average([...moves.values()].map((x) => x.moveBps)) : null;
    const book = decisions.get(i) ?? null;
    const result = moves.get(book) ?? null;
    const excess = result && control !== null ? result.moveBps - control : null;
    for (const [id, count] of step.selections) {
      possible += count;
      eligible++;
      if (moves.has(id) && control !== null) {
        measured += count;
        unique++;
      }
    }
    if (control !== null)
      for (const r of perRule) {
        const label = moves.get(r.path[i - report.history[0].index]);
        if (!label) continue;
        const difference = label.moveBps - control;
        r.values.push(difference);
        if (i >= auditStart) r.audit.push(difference);
      }
    rows.push({
      index: i,
      at,
      cohort: basket.length,
      labels: moves.size,
      controlBps: control,
      book,
      result,
      excessBps: excess,
    });
  }
  if (
    earlier + later !== report.scored ||
    pending !== report.pending ||
    unpriced !== report.missing
  )
    throw new Error("Tidskontrollen avviker från antalet utfall.");
  const audit = rows.filter((r) => r.index >= auditStart && report.fit.choice);
  const valid = audit.filter((r) => r.excessBps !== null);
  if (perRule.reduce((sum, r) => sum + r.values.length, 0) !== measured)
    throw new Error("Antalet tidskontroller stämmer inte.");
  const totals = perRule.map((r) => ({
    id: r.id,
    n: r.values.length,
    excessBps: average(r.values),
    auditN: r.audit.length,
    auditExcessBps: average(r.audit),
  }));
  return {
    day: report.day,
    researchOnly: true,
    additional: additional.length,
    snapshotLabels: { earlier, later, unpriced, pending },
    eventLabels: { possible, measured, uniquePossible: eligible, uniqueMeasured: unique },
    variants: {
      any: totals.filter((r) => r.n > 0).length,
      full: totals.filter((r) => rows.length > 0 && r.n === rows.length).length,
      none: totals.filter((r) => r.n === 0).length,
    },
    ...(detail ? { byRule: totals } : {}),
    frozen: {
      id: report.fit.choice?.id ?? null,
      possible: audit.length,
      measured: valid.length,
      above: valid.filter((r) => r.excessBps > 0).length,
      meanBps: average(valid.map((r) => r.result.moveBps)),
      controlBps: average(valid.map((r) => r.controlBps)),
      excessBps: average(valid.map((r) => r.excessBps)),
    },
    rows,
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const detail = args.at(-1) === "--detail";
  if (detail) args.pop();
  const [file, dir, extra] = args;
  if (!file || !dir || args.length > 3)
    throw new Error("Ange en JSONL-fil, kvittomapp och eventuellt en uppföljningsfil.");
  console.log(
    JSON.stringify(byEventTime(readFrames(file), dir, extra ? readFrames(extra) : [], { detail })),
  );
}
