import { createHash } from "node:crypto";
import { check } from "./simulation.mjs";
import { stocks } from "./public/market.mjs";
import { stockholm } from "./public/decision.mjs";

export const rule = "541fa8f3ba2eaf24d3fd57ec818036c92fbe1b62";
const universe = ["5247", "5269", "5234", "5255", "5240", "5401", "5364", "549768", "5471", "5431"];
export const panel = universe.map((book) => stocks.find((s) => s.book === book));
const periods = [
  { id: "development", from: "2023-02-01", to: "2024-12-30" },
  { id: "check", from: "2025-01-02", to: "2026-12-23" },
];
const capital = 1000000; // Öre per aktiebolag.
const costs = [
  { fee: 100, bps: 5 },
  { fee: 200, bps: 10 },
];
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const previousYear = (ym) => String(Number(ym.slice(0, 4)) - 1) + ym.slice(4);
export const fingerprint = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Låst datumlista för prov 01. Äldre vardagsluckor är kontrollerade mot referensserien,
// ingen oberoende garanti mot fel som förekommer i samtliga serier.
const omitted = new Set(
  (
    "2022-04-15 2022-04-18 2022-05-26 2022-06-06 2022-06-24 2022-12-26 " +
    "2023-01-06 2023-04-07 2023-04-10 2023-05-01 2023-05-18 2023-06-06 2023-06-23 2023-12-25 2023-12-26 " +
    "2024-01-01 2024-03-29 2024-04-01 2024-05-01 2024-05-09 2024-06-06 2024-06-21 2024-12-24 2024-12-25 2024-12-26 2024-12-31 " +
    "2025-01-01 2025-01-06 2025-04-18 2025-04-21 2025-05-01 2025-05-29 2025-06-06 2025-06-20 2025-12-24 2025-12-25 2025-12-26 2025-12-31 " +
    "2026-01-01 2026-01-06 2026-04-03 2026-04-06 2026-05-01 2026-05-14 2026-06-19"
  ).split(" "),
);
export const calendar = [];
for (
  let at = Date.parse("2022-01-31T12:00Z");
  at <= Date.parse("2026-12-23T12:00Z");
  at += 86400000
) {
  const date = new Date(at),
    iso = date.toISOString().slice(0, 10);
  if (![0, 6].includes(date.getUTCDay()) && !omitted.has(iso)) calendar.push(iso);
}

export const ore = (p) =>
  Number.isFinite(p) && p >= 0.005 && p <= 1e8 ? Math.round(Number(p + "e2")) : 0;
export function candles(daily, cut) {
  check(
    Array.isArray(daily) && daily.length <= 2000 && Number.isSafeInteger(cut),
    "Dagsserie saknas.",
  );
  let last = "";
  const result = [];
  const today = stockholm(cut);
  for (const d of daily) {
    check(
      Number.isSafeInteger(d?.timestamp) && d.timestamp > 0 && d.timestamp <= cut,
      "Fel tidsstämpel.",
    );
    const date = stockholm(d.timestamp);
    check(date > last, "Dubblett eller fel datumordning.");
    last = date;
    if (date >= today || date < calendar[0] || date > calendar.at(-1)) continue;
    const open = ore(d.open),
      close = ore(d.close);
    check(open && close, "Ingång eller stängning saknas för " + date + ".");
    result.push({ date, open, close });
  }
  return result;
}
function validate(s, bars, dates) {
  check(Array.isArray(bars) && bars.length >= dates.length, "För kort historik för " + s.id + ".");
  for (let i = 0; i < dates.length; i++) {
    const d = bars[i];
    check(
      d?.date === dates[i] &&
        [d.open, d.close].every((p) => Number.isSafeInteger(p) && p >= 1 && p <= 1e10),
      "Kontrollera kurs och datum för " + s.id + " den " + dates[i] + ".",
    );
    const previous = bars[i - 1]?.close ?? d.open;
    for (const ratio of [d.open / previous, d.close / d.open, d.close / previous])
      check(
        ratio > 0.65 && ratio < 1.35,
        "Kurssteg på minst 35 % i " + s.id + " den " + d.date + ". Granska bolagshändelser.",
      );
  }
  check(
    !bars[dates.length] || bars[dates.length].date > dates.at(-1),
    "Extra datum i " + s.id + ".",
  );
}
export function trialCheck(row) {
  const s = panel.find((x) => x.id === row.id && x.book === row.book);
  check(s, "Fel instrument i provet.");
  validate(s, row.bars, calendar);
}
function account() {
  return { cash: capital, qty: 0, turnover: 0, cost: 0, count: 0, days: 0 };
}
function execute(a, own, p, c) {
  if (own === !!a.qty) return;
  const slip = Math.ceil((p * c.bps) / 10000);
  const qty = own ? Math.floor((a.cash - c.fee) / (p + slip)) : a.qty;
  if (qty <= 0) return;
  const amount = qty * p,
    charge = qty * slip + c.fee;
  a.cash += (own ? -amount : amount) - charge;
  check(Number.isSafeInteger(a.cash) && a.cash >= 0, "Beräkningen gick utanför kassan.");
  a.qty = own ? qty : 0;
  a.turnover += amount;
  a.cost += charge;
  a.count++;
}
function mark(a, close) {
  if (a.qty) a.days++;
  const v = a.cash + a.qty * close;
  check(Number.isSafeInteger(v) && v >= 0, "Ogiltigt portföljvärde.");
  return v;
}
function measure(series, accounts, n) {
  const start = capital * accounts.length;
  let peak = start,
    drawdown = 0;
  for (const v of series) {
    check(Number.isSafeInteger(v), "Portföljvärde utanför giltigt område.");
    peak = Math.max(peak, v);
    drawdown = Math.max(drawdown, 100 * (1 - v / peak));
  }
  const net = series.at(-1) - start;
  return {
    net,
    pct: (100 * net) / start,
    drawdown,
    orders: sum(accounts.map((a) => a.count)),
    cost: sum(accounts.map((a) => a.cost)),
    turnover: sum(accounts.map((a) => a.turnover)) / start,
    exposure: (100 * sum(accounts.map((a) => a.days))) / (n * accounts.length),
  };
}

// Enbart gårdagens och tidigare stängningar får ingå i beslutet vid dagens öppning.
export function simulate(rows, period, c) {
  const first = rows[0].bars.findIndex((b) => b.date === period.from),
    last = rows[0].bars.findIndex((b) => b.date === period.to);
  check(first > 0 && last > first, "Periodens gränskurser saknas.");
  const trend = [],
    hold = [],
    signals = [],
    n = last - first + 1;
  const parts = rows.map(({ id, bars }) => {
    const a = account(),
      b = account(),
      ends = new Map();
    const log = [];
    for (let i = 0; i <= last; i++) {
      const d = bars[i],
        ym = d.date.slice(0, 7);
      if (i >= first) {
        if (i === first) execute(b, true, d.open, c);
        const prev = bars[i - 1],
          prevMonth = prev.date.slice(0, 7);
        if (ym !== prevMonth) {
          const ref = ends.get(previousYear(prevMonth));
          check(ref, "Saknar jämförelsemånad för " + id + ".");
          const own = prev.close > ref.close,
            before = a.qty;
          execute(a, own, d.open, c);
          log.push({
            id,
            date: d.date,
            from: ref.date,
            through: prev.date,
            own,
            delta: a.qty - before,
            price: d.open,
          });
        }
        trend[i - first] = (trend[i - first] ?? 0) + mark(a, d.close);
        hold[i - first] = (hold[i - first] ?? 0) + mark(b, d.close);
        if (i === last) {
          const a0 = a.cost,
            b0 = b.cost;
          execute(a, false, d.close, c);
          execute(b, false, d.close, c);
          trend[i - first] -= a.cost - a0;
          hold[i - first] -= b.cost - b0;
        }
      }
      ends.set(ym, d);
    }
    signals.push(log);
    return { id, a, b, edge: a.cash - b.cash, net: a.cash - capital, hold: b.cash - capital };
  });
  const result = measure(
    trend,
    parts.map((p) => p.a),
    n,
  );
  const benchmark = measure(
    hold,
    parts.map((p) => p.b),
    n,
  );
  const gap = result.net - benchmark.net;
  check(gap === sum(parts.map((p) => p.edge)), "Delresultaten stämmer inte.");
  const without = parts.map((p) => gap - p.edge);
  const worst = Math.min(...without);
  const gates = {
    positive: result.net > 0,
    beats: gap > 0,
    drawdown: result.drawdown <= benchmark.drawdown,
    robust: worst > 0,
  };
  const curve = trend.flatMap((v, i) =>
    i === 0 ||
    i === n - 1 ||
    rows[0].bars[first + i + 1].date.slice(0, 7) !== rows[0].bars[first + i].date.slice(0, 7)
      ? [{ date: rows[0].bars[first + i].date, trend: v, hold: hold[i] }]
      : [],
  );
  return {
    period,
    c,
    n,
    result,
    benchmark,
    gap,
    worst,
    gates,
    passed: Object.values(gates).every(Boolean),
    components: parts.map(({ id, edge, net, hold }, i) => ({
      id,
      edge,
      net,
      hold,
      without: without[i],
    })),
    curve,
    signals,
  };
}
export function trial(data, includeCheck = false) {
  const blocks = periods.slice(0, includeCheck ? 2 : 1),
    to = blocks.at(-1).to;
  const dates = calendar.filter((d) => d <= to);
  check(Array.isArray(data) && data.length === panel.length, "Alla tio bolag krävs.");
  const rows = panel.map((s) => {
    const match = data.find((d) => d?.book === s.book && d.id === s.id);
    check(match, "Serien för " + s.id + " saknas.");
    validate(s, match.bars, dates);
    return { id: s.id, book: s.book, bars: match.bars.slice(0, dates.length) };
  });
  const runs = blocks.flatMap((p) => costs.map((c) => simulate(rows, p, c)));
  return {
    rule,
    digest: fingerprint({ rule, rows }),
    dates: dates.length,
    runs,
    complete: includeCheck,
    passed: includeCheck && runs.every((r) => r.passed),
  };
}
