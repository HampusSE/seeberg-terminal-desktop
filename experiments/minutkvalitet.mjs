// Inspect missing minutes in an existing public sample, without requesting additional quotes.
// Input is a fixed list. Only already observed gaps can change the next choice.
import { readFileSync } from "node:fs";
import { nextWindow, rotate } from "../scan.mjs";
import { check } from "../engine.mjs";
import { scanSignals } from "../day-run.mjs";
const minute = 60_000;
const length = 21;

function prepare(row, start, stop) {
  check(
    Array.isArray(row.series) &&
      row.series.length > 0 &&
      row.series.length <= 500 &&
      Number.isSafeInteger(row.retrieved) &&
      row.retrieved >= stop,
    "Fel hämtningstid eller serielängd.",
  );
  const times = new Map();
  let prev = 0;
  for (const [t, value] of row.series) {
    check(
      Number.isSafeInteger(t) &&
        t % minute === 0 &&
        t > prev &&
        t <= row.retrieved &&
        Number.isFinite(value) &&
        value > 0,
      "Ogiltig eller upprepad minut.",
    );
    prev = t;
    if (t >= start && t < stop) times.set(t, value);
  }
  check(prev >= stop - minute, "Den valda perioden är inte färdig i källan.");
  return times;
}

export function minuteAudit(rows, start, stop, reference) {
  check(
    Number.isSafeInteger(start) &&
      Number.isSafeInteger(stop) &&
      start % minute === 0 &&
      stop % minute === 0 &&
      stop - start >= length * minute &&
      stop - start <= 510 * minute,
    "Välj hela minuter under en handelsdag.",
  );
  const n = (stop - start) / minute,
    windows = n - length + 1;
  check(
    Array.isArray(rows) &&
      rows.length >= 2 &&
      rows.length <= 50 &&
      rows.every((r) => typeof r.book === "string" && /^[1-9]\d{0,14}$/.test(r.book)) &&
      new Set(rows.map((r) => r.book)).size === rows.length,
    "Förväntade unika orderböcker.",
  );
  check(!reference || rows.some((r) => r.book === reference), "Okänd kontrollaktie.");
  const books = new Map(rows.map((r) => [r.book, prepare(r, start, stop)]));
  const universe = [...books.keys()].filter((k) => k !== reference);
  // Only test the minute that just closed and its twenty predecessors.
  function gap(book, at) {
    for (let i = 0; i < length; i++) {
      const t = at - i * minute;
      if (!books.get(book).has(t)) return t;
    }
    return null;
  }
  const first = start + (length - 1) * minute;
  const coverage = [...books].map(([book, times]) => {
    let complete = 0;
    for (let at = first; at < stop; at += minute) if (gap(book, at) === null) complete++;
    return { book, missingMinutes: n - times.size, complete, incomplete: windows - complete };
  });
  function run(avoidKnownGaps) {
    // Match the terminal's "last four" rotation. Input order resolves ties.
    let recent = [],
      idle = 0,
      complete = 0,
      incomplete = 0;
    // These are entry conditions only. No simulated holdings or exit prices.
    const signals = { cross: 0, breakout: 0, recovery: 0, any: 0, overlap: 0, none: 0 };
    const available = new Map(),
      selections = Object.fromEntries(universe.map((id) => [id, 0]));
    for (let at = first; at < stop; at += minute) {
      const id = rotate(
        universe.map((book) => ({ book })),
        recent,
        available,
        at + minute,
      ).pick?.book;
      if (!id) {
        idle++;
        continue;
      }
      selections[id]++;
      recent = [id, ...recent.filter((k) => k !== id)].slice(0, 4);
      const lastGap = gap(id, at);
      if (lastGap === null) {
        complete++;
        const prices = books.get(id);
        const bars = Array.from({ length }, (_, i) => ({
          close: prices.get(at - (length - 1 - i) * minute),
        }));
        const s = scanSignals(bars);
        if (s.signal === "up") signals.cross++;
        if (s.breakout) signals.breakout++;
        if (s.recovery) signals.recovery++;
        const n = Number(s.signal === "up") + Number(s.breakout) + Number(s.recovery);
        if (n) signals.any++;
        else signals.none++;
        if (n > 1) signals.overlap++;
      } else {
        incomplete++;
        if (avoidKnownGaps) {
          const observed = Array.from(books.get(id).keys())
            .filter((t) => t <= at)
            .map((timestamp) => ({ timestamp }));
          const until = nextWindow(observed, at + minute);
          if (until) available.set(id, until);
        }
      }
    }
    check(complete + incomplete + idle === windows, "Antalet minuter stämmer inte.");
    check(signals.any + signals.none === complete, "Antalet prövade signaler stämmer inte.");
    return { complete, incomplete, idle, selections, signals };
  }
  return { start, stop, windows, coverage, reference, rotation: run(false), avoidGaps: run(true) };
}
if (import.meta.main) {
  const [file, start, stop, reference] = process.argv.slice(2);
  check(
    file && file.toLowerCase().endsWith(".json"),
    "Ange en lokal JSON-fil med publika minutserier.",
  );
  const data = JSON.parse(readFileSync(file, "utf8"));
  console.log(
    JSON.stringify(minuteAudit(data, Date.parse(start), Date.parse(stop), reference), null, 2),
  );
}
