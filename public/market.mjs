// Endast den syntetiska marknaden. Alla belopp anges i öre.
export const stocks = [
  ["INVE B", "Investor B", 32780, "Investmentbolag", "IN", "5247"],
  ["VOLV B", "Volvo B", 29170, "Industri", "VO", "5269"],
  ["ATCO A", "Atlas Copco A", 17660, "Industri", "AC", "5234"],
  ["SEB A", "SEB A", 16340, "Bank", "SE", "5255"],
  ["ERIC B", "Ericsson B", 8230, "Telekom", "ER", "5240"],
  ["SAAB B", "Saab B", 58460, "Försvar", "SA", "5401"],
  ["HM B", "H&M B", 15720, "Konsument", "HM", "5364"],
  ["EVO", "Evolution", 64150, "Spel", "EV", "549768"],
  ["SAND", "Sandvik", 23580, "Industri", "SV", "5471"],
  ["AZN", "AstraZeneca", 149100, "Hälsa", "AZ", "5431"],
].map(([id, name, price, sector, abbr, book], i) => ({ id, name, price, sector, abbr, book, i }));
export const brokers = ["Avanza", "Nordnet", "Montrose"];
export const step = 15000;
export const getStock = (id) => stocks.find((s) => s.id === id);
export const tick = (t) => Math.floor(t / step);
function rand(n) {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}
function wave(t, k) {
  const v = Math.floor(t / k),
    p = t / k - v;
  return (rand(v + 37 * k) - 0.5) * (1 - p) + (rand(v + 37 * k + 1) - 0.5) * p;
}
export function mid(s, t) {
  let x = t + s.i * 24151;
  return Math.round(
    s.price *
      (1 +
        0.061 * wave(x, 260) +
        0.023 * wave(x, 57) +
        0.011 * wave(x, 15) +
        0.006 * wave(x, 5) +
        0.003 * wave(x, 1)),
  );
}
export function market(s, t) {
  const last = mid(s, t),
    before = mid(s, t - 480),
    inc = Math.max(1, Math.round(last * 0.00036));
  const book = (sign) =>
    Array.from({ length: 5 }, (_, i) => ({
      p: last + sign * (i + 1) * inc,
      q: 4 + Math.floor(rand(t + 17 * i + sign + s.i) * 31),
    }));
  return { id: s.id, t, last, before, pct: (last / before - 1) * 100, asks: book(1), bids: book(-1) };
}
export function series(s, t, span = 480) {
  const width = span / 96;
  return Array.from({ length: 96 }, (_, i) => {
    const end = t - width * (95 - i),
      start = end - width,
      o = mid(s, start),
      c = mid(s, end);
    let h = Math.max(o, c),
      l = Math.min(o, c),
      v = 0;
    for (let j = start + 1; j <= end; j++) {
      const p = mid(s, j);
      h = Math.max(h, p);
      l = Math.min(l, p);
      v += Math.floor(310 + rand(j + s.i) * 4200);
    }
    return { end, o, c, l, h, v };
  });
}
export function positions(accounts, t) {
  return accounts.flatMap((a) =>
    Object.entries(a.lots).map(([id, lot]) => {
      const s = getStock(id),
        q = market(s, t),
        value = lot.qty * q.last;
      return {
        broker: a.broker,
        id,
        ...lot,
        value,
        price: q.last,
        gain: value - lot.cost,
        sector: s.sector,
        move: (q.last - q.before) * lot.qty,
      };
    }),
  );
}
export function overview(accounts, t) {
  const rows = positions(accounts, t),
    cash = accounts.reduce((v, a) => v + a.cash, 0);
  const total = rows.reduce((v, p) => v + p.value, cash),
    gain = rows.reduce((v, p) => v + p.gain, 0);
  const weights = {};
  for (const r of rows) weights[r.id] = (weights[r.id] || 0) + r.value;
  const allocation = Object.entries(weights)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "sv"))
    .map(([id, value]) => ({ id, value, pct: total ? (100 * value) / total : 0 }));
  return { rows, cash, total, gain, allocation };
}
export function estimate(q, side, qty, limit, fees) {
  const buy = side === "buy",
    levels = buy ? q.asks : q.bids;
  let rest = qty,
    gross = 0,
    legs = [];
  for (const { p, q: n } of levels) {
    if (!rest || (limit !== null && (buy ? p > limit : p < limit))) break;
    const count = Math.min(rest, n);
    gross += count * p;
    rest -= count;
    legs.push({ price: p, qty: count });
  }
  const filled = qty - rest,
    fee = filled ? Math.max(fees.min, Math.ceil((gross * fees.bps) / 10000)) : 0;
  const slip = filled ? Math.abs(gross - filled * levels[0].p) : 0;
  return {
    filled,
    rest,
    legs,
    gross,
    avg: filled ? Math.round(gross / filled) : null,
    fee,
    net: buy ? gross + fee : gross - fee,
    slip,
    spread: Math.abs(gross - filled * q.last) - slip,
  };
}
