// Offline supplement to the choice-only panel. Never used when selecting rules.
// Keep the SAME sampled IDs across decisions. A repeated pair gets just one
// chance per rule, including when a different local book index refers to it.
import { DatabaseSync } from "node:sqlite";
import { inflateRawSync } from "node:zlib";
import { join } from "node:path";
import { verifySession } from "./verify-session.mjs";
import { checkPanel, forwardPanel, compareDays } from "./panel-review.mjs";
import { decodePanel, selectPanel } from "./rule-panel.mjs";
function check(value) {
  if (!value) throw Error("Tider, prispar eller regelval stämmer inte med provet.");
}
function probability(hits, n, size) {
  let absent = 1;
  for (let i = 1; i < size; i++) {
    if (hits >= n - i) return 1;
    absent *= (n - i - hits) / (n - i);
  }
  return 1 - absent;
}
// Points have already been independently verified against the minute lists.
// Each key contains a stable book ID, never a ticker or a per-frame ordinal.
export function pairBreadth(points, indices) {
  const n = points[0]?.row.length;
  check(
    Number.isSafeInteger(n) &&
      n >= 2 &&
      n <= 10000 &&
      indices.length >= 1 &&
      indices.length <= n &&
      new Set(indices).size === indices.length &&
      indices.every((i) => Number.isSafeInteger(i) && i >= 0 && i < n),
  );
  let distinct = 0,
    measured = 0,
    unique = 0,
    expectedTotal = 0,
    possible = 0,
    previous = -1;
  const open = new Map(),
    fixed = new Set(indices);
  function close(x) {
    possible++;
    unique += Number(x.selected);
    expectedTotal += x.rules.has(indices[0]) ? 1 : probability(x.rules.size, n, indices.length);
  }
  for (const { at, row, keys } of points) {
    check(
      Number.isSafeInteger(at) &&
        at > previous &&
        row.length === n &&
        Array.isArray(keys) &&
        keys.length <= 4000,
    );
    previous = at;
    // Once a pair starts, no later decision may use it. Keep only the few
    // overlapping rows of the 90-second first-print window in memory.
    for (const [key, x] of open)
      if (x.from <= at) {
        close(x);
        open.delete(key);
      }
    const seen = new Set();
    const pairs = keys.map((p) => {
      if (!p) return null;
      const { book, from, to } = p;
      check(
        /^[1-9]\d{0,14}$/.test(book) &&
          !seen.has(book) &&
          Number.isSafeInteger(from) &&
          Number.isSafeInteger(to) &&
          from > at &&
          from <= at + 90000 &&
          to - from >= 180000 &&
          to - from <= 270000,
      );
      seen.add(book);
      const key = [book, from, to].join("/");
      if (!open.has(key)) open.set(key, { from, rules: new Set(), selected: false });
      return open.get(key);
    });
    let count = 0;
    for (let i = 0; i < n; i++) {
      const index = row[i];
      check(Number.isInteger(index) && index >= 0 && index < pairs.length);
      const pair = pairs[index];
      if (!pair) continue;
      pair.rules.add(i);
      if (fixed.has(i)) pair.selected = true;
    }
    const choices = new Set(indices.map((i) => row[i]));
    for (const index of choices) if (pairs[index]) count++;
    distinct += choices.size;
    measured += count;
    // An unchosen print may still recur in a later row but it contributes
    // nothing yet. Omit it until some rule actually chooses it.
    for (const [key, x] of open) if (!x.rules.size) open.delete(key);
  }
  for (const x of open.values()) close(x);
  const decisions = points.length;
  check(unique <= measured && measured <= distinct && unique <= possible);
  return {
    decisions,
    distinct,
    measured,
    missing: distinct - measured,
    unique,
    reused: measured - unique,
    possible,
    expectedTotal,
    actual: unique / decisions,
    expected: expectedTotal / decisions,
    difference: (unique - expectedTotal) / decisions,
  };
}
const unpack = (b) => JSON.parse(inflateRawSync(b, { maxOutputLength: 4000000 }));
function review({ archive, file, run, day, now, window, group, total, finished }) {
  const first = window?.begin ?? 0,
    last = window?.through ?? now;
  const db = new DatabaseSync(archive, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout=1000");
    const revision = () => db.prepare("PRAGMA data_version").get().data_version;
    const before = revision();
    const rows = db
      .prepare(
        "SELECT at,ids,picks,labels,control FROM decisions WHERE run=? AND day=? AND at>=? AND at<=? ORDER BY at LIMIT 801",
      )
      .all(run, day, first, Math.min(now, last));
    const decisions = rows.length,
      pending = rows.filter((x) => x.labels === null).length;
    check(decisions <= 800);
    const base = { day, decisions, pending };
    if (!finished || pending) return { ...base, state: "waiting" };
    if (!decisions) return { ...base, state: "empty" };
    const audit = verifySession({ archive, file, run, day, clock: () => now });
    check(revision() === before && !audit.archive && audit.rule === group[0].rule);
    const points = rows.map(({ at, picks, labels, ids, control }) => {
      const books = unpack(ids),
        list = unpack(labels);
      check(books.length === list.length);
      return {
        at,
        row: decodePanel(picks),
        keys: list.map((pair, i) =>
          control === null || pair === null
            ? null
            : { book: books[i][0], from: pair.from, to: pair.to },
        ),
      };
    });
    const data = pairBreadth(
      points,
      group.map((g) => Number(g.rule.slice(1)) - 1),
    );
    check(data.distinct === total && data.possible <= audit.distinct.printPairs);
    if (!window)
      check(data.possible === audit.distinct.printPairs && decisions === audit.decisions);
    return { ...base, state: "ready", ...data };
  } finally {
    db.close();
  }
}
// Separate retrospective check. No return, label or rank is used to
// choose the panel. Keep its IDs separate from the predeclared groups.
export function archiveReplay({ archive, file, audit, now, priorRun, priorDay, period }) {
  check(
    Number.isSafeInteger(priorRun) &&
      priorRun > 0 &&
      priorRun !== audit.run &&
      priorDay < audit.day,
  );
  const old = verifySession({ archive, file, run: priorRun, day: priorDay, clock: () => now });
  check(
    old.archive &&
      !audit.archive &&
      old.rule === audit.rule &&
      old.decisions > 0 &&
      old.last < audit.first &&
      period.day === audit.day &&
      period.start < period.end &&
      period.end <= now,
  );
  const db = new DatabaseSync(archive, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout=1000");
    const q = db.prepare(
      "SELECT at,picks FROM decisions WHERE run=? AND day=? ORDER BY at LIMIT 801",
    );
    const train = q.all(priorRun, priorDay);
    check(train.length === old.decisions && train.length <= 800);
    const group = selectPanel(
      train.map((p) => decodePanel(p.picks)),
      old.rule,
      12,
    );
    const choices = q
      .all(audit.run, audit.day)
      .map((x) => ({ at: x.at, row: decodePanel(x.picks) }));
    check(choices.length === audit.decisions && choices.length <= 800);
    const breadth = compareDays(choices, group);
    const sample = compareDays(
      choices.filter((x) => x.at >= period.start && x.at < period.end),
      group,
    );
    const pairs = review({
      archive,
      file,
      run: audit.run,
      day: audit.day,
      now,
      window: { begin: period.start, through: period.end - 1 },
      group,
      total: sample.total,
      finished: true,
    });
    check(
      pairs.decisions === sample.n &&
        pairs.decisions === period.all.n &&
        pairs.pending === period.all.pending,
    );
    return {
      priorRun,
      priorDay,
      training: train.length,
      gaps: old.gaps,
      group: group.map((g) => g.rule),
      breadth,
      pairs,
    };
  } finally {
    db.close();
  }
}
export function reviewPairs({ archive, file, run, now = Date.now(), receipt }) {
  check(Number.isSafeInteger(run) && run > 0 && Number.isSafeInteger(now));
  if (receipt) {
    check(run === receipt.panel.run);
    const p = checkPanel(archive, receipt, now);
    const row = review({
      archive,
      file,
      run,
      day: p.day,
      now,
      window: p,
      group: p.group,
      total: p.total,
      finished: p.closed,
    });
    check(row.decisions === p.n);
    return { scope: "short", run, training: p.training, group: p.group.map((g) => g.rule), row };
  }
  const p = forwardPanel(archive, run, now);
  const base = { scope: "forward", run, trainingDay: p.day, planned: p.planned, state: p.state };
  if (p.state !== "ready") return base;
  const rows = p.rows.map((d) => {
    const row = review({
      archive,
      file,
      run,
      day: d.day,
      now,
      group: p.group,
      total: d.total,
      finished: d.finished,
    });
    check(row.decisions === d.n);
    return row;
  });
  const done = rows.filter((d) => d.state === "ready");
  const mean = (k) => (done.length ? done.reduce((sum, d) => sum + d[k], 0) / done.length : null);
  return {
    ...base,
    training: p.training,
    group: p.group.map((g) => g.rule),
    rows,
    days: done.length,
    decisions: done.reduce((sum, d) => sum + d.decisions, 0),
    actual: mean("actual"),
    expected: mean("expected"),
    difference: mean("difference"),
  };
}
if (import.meta.main) {
  const [scope, id, folder = "state", ...rest] = process.argv.slice(2);
  if (scope !== "forward" || !/^[1-9]\d*$/.test(id) || rest.length) {
    console.error("Använd node experiments/panel-pairs.mjs forward provnummer [datamapp]");
    process.exitCode = 2;
  } else
    try {
      const options = {
        archive: join(folder, "strategies.sqlite"),
        file: join(folder, "insights.sqlite"),
        run: Number(id),
      };
      console.log(JSON.stringify(reviewPairs(options), null, 2));
    } catch {
      console.error(
        "Kontrollera lokala data och provnummer. Om en ny lista kom samtidigt kan du försöka igen.",
      );
      process.exitCode = 1;
    }
}
