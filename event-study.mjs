// Descriptive reactions. Every pairing uses only public prices available
// in the two lists that supplied the instrument's own marks.
import { stockholm } from "./public/decision.mjs";

const minute = 60000;
export const horizons = ["m5", "m30", "d1", "d5"];

function median(numbers) {
  if (!numbers.length) return null;
  const ranked = numbers.slice().sort((a, b) => a - b);
  const mid = Math.floor(ranked.length / 2);
  return ranked.length % 2 ? ranked[mid] : (ranked[mid - 1] + ranked[mid]) / 2;
}

// One share class per other company, determined by TURNOVER AT THE START.
// No later liquidity or closing prices can influence which line was chosen.
export function extract(list) {
  return list.rows
    .filter(
      (r) =>
        r.venue === "XSTO" &&
        r.currency === "SEK" &&
        r.companyId &&
        r.ticker &&
        r.price > 0 &&
        Number.isFinite(r.price) &&
        Number.isSafeInteger(r.time) &&
        r.time <= list.fetched &&
        list.fetched - r.time <= 20 * minute,
    )
    .sort((a, b) => (b.turnover ?? -1) - (a.turnover ?? -1) || Number(a.book) - Number(b.book))
    .map((r) => [r.book, r.companyId, r.ticker, r.time, r.price]);
}

export function reference(rows, start, end, saved, seen) {
  if (!start.companyId || start.venue !== "XSTO" || !saved) return null;
  const marked = new Set([start.companyId]);
  const moves = [];
  for (const [book, company, ticker, time, price] of saved) {
    if (marked.has(company) || time <= seen || time > start.time || start.time - time > 90000)
      continue;
    marked.add(company);
    const r = rows.get(book);
    if (
      !r ||
      r.companyId !== company ||
      r.ticker !== ticker ||
      r.currency !== "SEK" ||
      r.venue !== "XSTO" ||
      !Number.isSafeInteger(r.time) ||
      r.time <= time ||
      r.time > end.time ||
      end.time - r.time > 90000 ||
      end.received - r.time > 20 * minute ||
      !(r.price > 0) ||
      !Number.isFinite(r.price)
    )
      continue;
    const move = 100 * (r.price / price - 1);
    if (Number.isFinite(move)) moves.push(move);
  }
  const eligible = marked.size - 1,
    n = moves.length;
  if (n < 20 || n < eligible * 0.6) return null;
  const move = median(moves);
  return { eligible, n, move, relative: end.move - move };
}

// Ordered by start time, first receipt and event ID. Count a company's
// overlapping observation windows just once in a given selection.
export function summarize(measured, counts, visible) {
  const endByIssuer = new Map(),
    sample = [],
    used = [];
  const keep = new Set(visible);
  for (const r of measured) {
    const issuer = r.company ? "c" + r.company : "b" + r.book;
    if (r.start < (endByIssuer.get(issuer) ?? 0)) continue;
    endByIssuer.set(issuer, r.end);
    if (keep.has(r.id)) used.push(r.id);
    sample.push(r);
  }
  function stats(total, matched, rows) {
    const paired = rows.filter((r) => Number.isFinite(r.relative));
    const up = rows.filter((r) => r.move > 0).length,
      down = rows.filter((r) => r.move < 0).length;
    return {
      total,
      missing: total - matched,
      overlap: matched - rows.length,
      n: rows.length,
      up,
      down,
      flat: rows.length - up - down,
      days: new Set(rows.map((r) => stockholm(r.start))).size,
      median: median(rows.map((r) => r.move)),
      paired: paired.length,
      beat: paired.filter((r) => r.relative > 0).length,
      relative: median(paired.map((r) => r.relative)),
    };
  }
  const groups = counts
    .map(({ kind, n }) => ({
      kind,
      ...stats(
        n,
        measured.filter((r) => r.kind === kind).length,
        sample.filter((r) => r.kind === kind),
      ),
    }))
    .sort((a, b) => b.n - a.n || b.total - a.total || a.kind.localeCompare(b.kind, "sv"));
  return {
    used,
    groups,
    ...stats(
      counts.reduce((n, r) => n + r.n, 0),
      measured.length,
      sample,
    ),
  };
}
