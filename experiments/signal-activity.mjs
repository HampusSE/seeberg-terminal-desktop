// Can we prioritize candidates with frequent trades without looking at future prices?
// This measures delayed timestamp changes only. It never certifies a real-time feed.
import { candidates } from "../scan.mjs";
import { auditStart, frame, readFrames } from "./signal-grid.mjs";
import { stockholm } from "../public/decision.mjs";

const width = 5,
  previous = 5;
function valid(row, now) {
  return (
    row?.currency === "SEK" &&
    Number.isSafeInteger(row.time) &&
    row.time > 0 &&
    stockholm(row.time) === stockholm(now)
  );
}

export function recentActivity(snapshots) {
  if (!Array.isArray(snapshots) || !snapshots.length || snapshots.length > 540)
    throw new Error("Välj en handelsdag.");
  const frames = snapshots.map(frame);
  const day = stockholm(frames[0].fetched);
  if (
    !frames.every(
      (f, i) => stockholm(f.fetched) === day && (!i || f.fetched > frames[i - 1].fetched),
    )
  )
    throw new Error("Kontrollera dag och tidsordning.");
  const results = [];
  let gaps = 0,
    tooFew = 0;
  for (let t = auditStart; t + 1 < frames.length; t++) {
    const group = frames.slice(t - previous, t + 2);
    if (
      !group.slice(1).every((f, i) => {
        const dt = f.fetched - group[i].fetched;
        return dt >= 45000 && dt <= 90000;
      })
    ) {
      gaps++;
      continue;
    }
    const choices = [];
    const source = snapshots[t];
    for (const { book, turnover } of candidates(
      { ...source, stale: false },
      source.fetched,
      1000,
    )) {
      let count = 0,
        last = 0;
      for (let i = t - previous; i <= t; i++) {
        const f = frames[i],
          row = f.byBook.get(book);
        if (!valid(row, f.fetched) || row.time < last) {
          last = 0;
          break;
        }
        if (last > 0 && row.time > last) count++;
        last = row.time;
      }
      if (last) choices.push({ book, last, turnover, count });
    }
    if (choices.length < width) {
      tooFew++;
      continue;
    }
    const baseline = choices.slice(0, width);
    const active = choices
      .slice()
      .sort(
        (a, b) => b.count - a.count || b.turnover - a.turnover || Number(a.book) - Number(b.book),
      )
      .slice(0, width);
    const later = frames[t + 1];
    function score({ book, last, count }) {
      const row = later.byBook.get(book);
      const advanced = valid(row, later.fetched) && row.time >= last ? row.time > last : null;
      return { book, count, advanced };
    }
    results.push({
      index: t,
      fetched: source.fetched,
      target: later.fetched,
      baseline: baseline.map(score),
      active: active.map(score),
      overlap: active.filter((x) => baseline.some((y) => y.book === x.book)).length,
    });
  }
  function report(name) {
    const picks = results.flatMap((r) => r[name]);
    const missing = picks.filter((x) => x.advanced === null).length;
    const advanced = picks.filter((x) => x.advanced === true).length;
    const measured = picks.length - missing;
    return {
      slots: picks.length,
      unique: new Set(picks.map((x) => x.book)).size,
      measured,
      advanced,
      same: measured - advanced,
      missing,
      rate: measured ? advanced / measured : null,
    };
  }
  return {
    day,
    source: "avanza-public",
    freshness: "unverified",
    intervals: results.length,
    gaps,
    tooFew,
    overlap: results.reduce((sum, r) => sum + r.overlap, 0),
    baseline: report("baseline"),
    active: report("active"),
    results,
  };
}

if (import.meta.main) {
  console.log(JSON.stringify(recentActivity(readFrames(process.argv[2]))));
}
