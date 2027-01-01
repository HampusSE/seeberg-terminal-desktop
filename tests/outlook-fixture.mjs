import { sessionNear } from "../outlook.mjs";

const base = "2026-12-28";
const start = "2026-12-29";
const at = (day, hour = "17:10") => Date.parse(day + "T" + hour + ":00Z");
const before = () => {
  let days = [],
    d = base;
  for (let i = 0; i < 20; i++) {
    d = sessionNear(d, -1);
    days.unshift(d);
  }
  return days;
};
function frame(d, scale = 1) {
  const n = Date.parse(d) / 86400000;
  return Array.from({ length: 110 }, (_, i) => ({
    book: String(i + 1),
    ticker: "AB" + i,
    name: "Exempel " + i,
    currency: "SEK",
    close: scale * (50 + Math.sin((n + i) * 0.51) * (1 + i / 50)),
    volume: 100000 + ((i * 3 + n) % 7500),
  }));
}
const seed = () => Object.fromEntries(before().map((d) => [d, frame(d)]));
function board(d, now, rows = frame(d)) {
  return {
    fetched: now,
    expected: rows.length,
    stale: false,
    rows: rows.map((r, i) => ({
      ...r,
      venue: "XSTO",
      price: r.close,
      report: i < 109 ? "2027-01-22" : null,
      time: at(d, "10:30"),
    })),
  };
}
export { base, start, at, before, frame, seed, board };
