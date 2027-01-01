import type { Board, Security } from "./stockholm";

export const followingStorage = "seeberg.following.v1";
const bookId = (id: unknown): id is string => typeof id === "string" && /^[1-9]\d{0,14}$/.test(id);
export function unpack(raw: string | null): string[] {
  const ids: unknown = JSON.parse(raw ?? "[]");
  if (!Array.isArray(ids) || !ids.every(bookId)) throw Error("Skadad lista");
  return [...new Set(ids)];
}
export function flip(ids: string[], id: string) {
  if (!bookId(id)) throw Error("Okänt aktieslag");
  return ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
}
const day = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const current = (r: Security) =>
  r.time !== null &&
  Number.isSafeInteger(r.time) &&
  r.time > 0 &&
  r.price !== null &&
  Number.isFinite(r.price) &&
  r.price > 0;
export const fields = ["day", "week", "month", "year"] as const;
export type Field = (typeof fields)[number];
export const captions = { day: "Senaste dagen", week: "En vecka", month: "En månad", year: "I år" };
export function stats(group: Security[], key: Field) {
  const values = group
    .filter((r) => Number.isFinite(r[key]))
    .sort((a, b) => a[key]! - b[key]! || Number(a.book) - Number(b.book));
  const n = values.length,
    k = Math.floor(n / 2);
  return {
    count: n,
    excluded: group.length - n,
    median: n ? (n % 2 ? values[k][key]! : (values[k - 1][key]! + values[k][key]!) / 2) : null,
    up: values.filter((r) => r[key]! > 0).length,
    down: values.filter((r) => r[key]! < 0).length,
  };
}
export function relatives(board: Board, stock: Security) {
  const same = board.rows.filter((r) => r.venue === stock.venue && r.currency === stock.currency);
  const { stamp, fresh } = alignedDay(same);
  const group = same.filter(fresh);
  const rest = group.filter((r) => r.book !== stock.book);
  const rows = fields.map((key) => {
    const metric = stats(rest, key);
    const value = fresh(stock) && Number.isFinite(stock[key]) ? stock[key] : null;
    const edge = value !== null && metric.median !== null ? value - metric.median : null;
    return { key, ...metric, value, edge };
  });
  return {
    stamp,
    total: same.length,
    omitted: same.length - group.length,
    peers: rest.length,
    included: fresh(stock),
    rows,
  };
}
export function initial(rows: Security[]) {
  return rows
    .filter(
      (r) => current(r) && r.currency === "SEK" && Number.isFinite(r.turnover) && r.turnover! > 0,
    )
    .sort((a, b) => b.turnover! - a.turnover! || Number(a.book) - Number(b.book));
}
export function listView(ids: string[], rows: Security[]) {
  const byId = new Map(rows.map((r) => [r.book, r]));
  const saved = ids.map((id) => ({ id, row: byId.get(id) }));
  const visible = saved.flatMap((r) => (r.row ? [r.row] : []));
  const { stamp, fresh } = alignedDay(rows);
  const aligned = visible.filter(fresh);
  const d = stats(aligned, "day");
  return {
    saved,
    fresh,
    stamp,
    visible,
    missing: ids.length - d.count,
    up: d.up,
    down: d.down,
    unchanged: d.count - d.up - d.down,
  };
}
// Integer hundredths of an öre for the entry price. Round the gross proceeds once per side.
export function readNumber(raw: string, decimals: number) {
  const value = raw.trim().replace(",", ".");
  if (!/^\d{1,8}(?:\.\d+)?$/.test(value) || (value.split(".")[1]?.length ?? 0) > decimals)
    return null;
  return Math.round(Number(value) * 10 ** decimals);
}
export function estimate(input: { capital: string; entry: string; fee: string; move: number }) {
  const capital = readNumber(input.capital, 2),
    entry = readNumber(input.entry, 4),
    fee = readNumber(input.fee, 2);
  if (capital === null || capital <= 0)
    return { error: "Ange ett belopp i kronor med högst två decimaler." } as const;
  if (entry === null || entry <= 0)
    return { error: "Ange en positiv köpkurs i kronor med högst fyra decimaler." } as const;
  if (fee === null)
    return { error: "Ange courtage per affär i kronor. Skriv 0 om det saknas." } as const;
  if (!Number.isInteger(input.move) || input.move < -100 || input.move > 100)
    return { error: "Kontrollera kursförändringen." } as const;
  const qty = Math.floor(((capital - fee) * 100) / entry);
  if (qty < 1)
    return { error: "Beloppet räcker inte till en hel aktie med valt courtage." } as const;
  const gross = Math.round((qty * entry) / 100);
  const cash = capital - gross - fee;
  const outcome = (move: number) => {
    const sale = Math.round((qty * entry * (100 + move)) / 10000);
    const profit = sale - gross - 2 * fee;
    return {
      move,
      price: ((entry / 10000) * (100 + move)) / 100,
      profit: profit / 100,
      balance: (capital + profit) / 100,
    };
  };
  return {
    qty,
    gross: gross / 100,
    cash: cash / 100,
    fees: (fee * 2) / 100,
    breakEven: (gross + 2 * fee) / 100 / qty,
    result: outcome(input.move),
    examples: [-10, -5, 0, 5, 10].map(outcome),
  };
}
const quoteNumber = new Intl.NumberFormat("sv-SE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
export const price = (v: number | null) => (v == null ? "–" : quoteNumber.format(v));
export function alignedDay(rows: Security[]) {
  const recent = rows.reduce((at, r) => (current(r) ? Math.max(at, r.time!) : at), 0);
  const stamp = recent ? day.format(recent) : null;
  return { stamp, fresh: (r: Security) => current(r) && day.format(r.time!) === stamp };
}
export function comparisonIds(ids: string[], id: string, index = ids.length) {
  if (
    !bookId(id) ||
    ids.includes(id) ||
    index < 0 ||
    !Number.isInteger(index) ||
    index > ids.length ||
    index >= 4
  )
    return ids;
  const next = [...ids];
  next[index] = id;
  return next;
}
export const rowHeight = 48;
export function marketWindow(count: number, top: number, viewport: number) {
  const rows = Math.max(1, Math.ceil(viewport / rowHeight));
  const start = Math.min(
    Math.max(0, count - rows - 12),
    Math.max(0, Math.floor(top / (12 * rowHeight)) * 12 - 12),
  );
  return { start, end: Math.min(count, start + rows + 36) };
}

// datetime-local has no offset. Require one unambiguous Stockholm minute,
// including on the two days the clocks change.
export function stockholmMinute(raw: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(raw)) return null;
  const asUtc = Date.parse(raw + ":00Z");
  if (!Number.isFinite(asUtc)) return null;
  const check = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm",
    dateStyle: "short",
    timeStyle: "short",
    hourCycle: "h23",
  });
  const matches = [1, 2]
    .map((n) => asUtc - n * 3600000)
    .filter((t) => check.format(t).replace(" ", "T") === raw);
  return matches.length === 1 ? matches[0] : null;
}
