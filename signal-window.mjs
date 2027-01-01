const firstWindow = 90000,
  follow = 180000;
export const maxWindow = 360000;
// dayBounds.close is the beginning of the closing auction.
export const followThrough = 25 * 60000; // 5 minutes of auction + 20 for delayed lists
export function collectionPhase({ open, close }, now) {
  if (now < open || now >= close + followThrough) return "scheduled";
  return now > close - maxWindow ? "settling" : "collecting";
}
export function usable(row, at, close) {
  return (
    row?.currency === "SEK" &&
    Number.isSafeInteger(row.time) &&
    row.time > at &&
    row.time < close &&
    Number.isFinite(row.price) &&
    row.price > 0
  );
}

// No interpolation, time shifting, or simulated fills. First observed qualifying print wins.
export function pair(frames, book, at, close) {
  let first = null;
  if (at + maxWindow > close) return null;
  for (const f of frames) {
    const row = f.byBook.get(book);
    if (!usable(row, at, close)) continue;
    if (!first) {
      if (row.time > at + firstWindow) return null;
      first = row;
    } else if (row.time >= first.time + follow) {
      if (row.time > first.time + follow + firstWindow) return null;
      return {
        from: first.time,
        to: row.time,
        moveBps: 10000 * (row.price / first.price - 1),
      };
    }
  }
  return null;
}
