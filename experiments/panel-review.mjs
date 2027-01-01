// Observation counts only. The queries intentionally never read the outcomes,
// scores, prices or labels. A stopped run never substitutes a new training day.
import { DatabaseSync } from "node:sqlite";
import { inflateRawSync } from "node:zlib";
import { isDeepStrictEqual as same } from "node:util";
import { version } from "./signal-grid.mjs";
import { dayBounds } from "../day-run.mjs";
import { followThrough, maxWindow } from "../signal-window.mjs";
import { selectPanel, comparePanel, decodePanel, panelSpec } from "./rule-panel.mjs";
function valid(ok) {
  if (!ok) throw Error("Tider, regelval eller urval stämmer inte med provet.");
}
function source(archive, run, task) {
  valid(Number.isSafeInteger(run) && run > 0);
  const db = new DatabaseSync(archive, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout=1000");
    const r = JSON.parse(db.prepare("SELECT body FROM runs WHERE id=?").get(run)?.body ?? "null");
    valid(
      r &&
        !r.archive &&
        r.version === version &&
        /^S\d{5}$/.test(r.rule) &&
        Number(r.rule.slice(1)) >= 1 &&
        Number(r.rule.slice(1)) <= 10000 &&
        Number.isSafeInteger(r.from) &&
        Array.isArray(r.dates) &&
        [1, 5, 20].includes(r.dates.length) &&
        r.dates.every((d, i) => /^20\d\d-\d\d-\d\d$/.test(d) && (!i || r.dates[i - 1] < d)),
    );
    const query = db.prepare(
      "SELECT at,ids,distinct_n,picks FROM decisions WHERE run=? AND day=? AND at<=? ORDER BY at LIMIT 801",
    );
    function read(day, through) {
      const { open, close } = dayBounds(day);
      const points = query.all(run, day, through);
      valid(points.length <= 800);
      return points.map((p, i) => {
        valid(
          p.at >= Math.max(open, r.from) &&
            p.at + maxWindow <= close &&
            (!i || p.at > points[i - 1].at),
        );
        const ids = JSON.parse(inflateRawSync(p.ids, { maxOutputLength: 4000000 }));
        const row = decodePanel(p.picks);
        valid(
          Array.isArray(ids) &&
            ids.length >= 2 &&
            ids.length <= 4000 &&
            ids.every(
              (a, k) =>
                Array.isArray(a) &&
                /^[1-9]\d{0,14}$/.test(a[0]) &&
                (!k || Number(ids[k - 1][0]) < Number(a[0])),
            ) &&
            row.every((x) => x < ids.length) &&
            new Set(row).size === p.distinct_n,
        );
        return { at: p.at, row };
      });
    }
    return task(r, read);
  } finally {
    db.close();
  }
}
export function compareDays(observations, group) {
  let total = 0,
    random = 0,
    over = 0,
    equal = 0,
    under = 0;
  let previous = -Infinity;
  for (const { at, row } of observations) {
    valid(Number.isSafeInteger(at) && at > previous);
    previous = at;
    const { actual, expected } = comparePanel(row, group);
    total += actual;
    random += expected;
    if (Math.abs(actual - expected) < 1e-10) equal++;
    else if (actual > expected) over++;
    else under++;
  }
  const n = observations.length;
  return {
    n,
    total,
    random,
    over,
    equal,
    under,
    actual: n ? total / n : null,
    expected: n ? random / n : null,
    difference: n ? (total - random) / n : null,
  };
}
// Fixed single-session trial. No IDs are fitted to the evaluation window.
export function checkPanel(archive, saved, now = Date.now()) {
  const { recorded, panel } = saved;
  const { day, trainingEnd, start, last, size, version: spec } = panelSpec;
  const end = Date.parse(trainingEnd),
    begin = Date.parse(start),
    through = Date.parse(last);
  valid(Number.isSafeInteger(recorded) && recorded >= end && recorded < begin && recorded <= now);
  const { run } = panel;
  return source(archive, run, (meta, read) => {
    valid(meta.dates.includes(day));
    const rows = read(day, Math.min(now, through));
    const train = rows.filter((x) => x.at < end);
    const group = selectPanel(
      train.map((p) => p.row),
      meta.rule,
      size,
    );
    valid(
      same(panel, {
        spec,
        run,
        day,
        trainingEnd,
        training: train.length,
        first: train[0].at,
        last: train.at(-1).at,
        anchor: meta.rule,
        group,
      }),
    );
    const test = rows.filter((x) => x.at >= begin);
    const excluded = rows.length - train.length - test.length;
    return {
      run,
      day,
      recorded,
      group,
      training: train.length,
      excluded,
      begin,
      through,
      closed: now > through,
      first: test[0]?.at ?? null,
      last: test.at(-1)?.at ?? null,
      ...compareDays(test, group),
    };
  });
}
export function forwardPanel(archive, run, now = Date.now()) {
  return source(archive, run, (meta, read) => {
    const day = meta.dates[0],
      end = dayBounds(day).close + followThrough;
    const base = { run, day, rule: meta.rule, now, end, planned: meta.dates.length };
    if (now < end) return { ...base, state: "learning" };
    const train = read(day, end);
    if (!train.length) return { ...base, state: "empty" };
    const group = selectPanel(
      train.map((x) => x.row),
      meta.rule,
      panelSpec.size,
    );
    const rows = [];
    for (const d of meta.dates.slice(1)) {
      const { open, close } = dayBounds(d);
      if (now < open || (meta.end && meta.end < open)) break;
      const stats = compareDays(read(d, now), group);
      rows.push({ day: d, finished: now >= close + followThrough, ...stats });
    }
    const done = rows.filter((x) => x.finished && x.n);
    const mean = (key) =>
      done.length ? done.reduce((sum, d) => sum + d[key], 0) / done.length : null;
    return {
      ...base,
      state: "ready",
      training: train.length,
      group,
      rows,
      days: done.length,
      n: done.reduce((sum, d) => sum + d.n, 0),
      actual: mean("actual"),
      expected: mean("expected"),
      difference: mean("difference"),
    };
  });
}
