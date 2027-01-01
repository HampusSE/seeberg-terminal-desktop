import { brokers } from "./market.mjs";
const header = "maklare;isin;namn;antal;kurs_sek;gav_sek;datum";
function isinValid(s) {
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s)) return false;
  const digits = s.replace(/[A-Z]/g, (c) => c.charCodeAt(0) - 55);
  return (
    [...digits].reverse().reduce((sum, c, i) => {
      const n = Number(c) * ((i % 2) + 1);
      return sum + (n > 9 ? n - 9 : n);
    }, 0) %
      10 ===
    0
  );
}
export function imported(text) {
  const [first, ...lines] = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const error = (n) => {
    throw Error("Kontrollera rad " + n + " i filen. Använd exempelfilens format.");
  };
  if (first !== header || !lines.length || lines.length > 500) error(1);
  const ids = new Set(),
    rows = [],
    dict = new Map();
  let total = 0,
    cost = 0,
    date;
  lines.forEach((line, i) => {
    const [broker, isin, name, num, p, g, d, ...extra] = line.split(";");
    const price = (s) =>
      /^\d{1,6}([.,]\d{1,2})?$/.test(s) ? Math.round(Number(s.replace(",", ".")) * 100) : NaN;
    const qty = Number(num),
      last = price(p),
      avg = price(g);
    if (
      extra.length ||
      !brokers.includes(broker) ||
      !isinValid(isin) ||
      ids.has(broker + isin) ||
      !/^[\p{L}\d][\p{L}\d .&-]{0,48}$/u.test(name) ||
      !/^[1-9]\d{0,5}$/.test(num) ||
      !last ||
      !avg ||
      !/^\d{4}-\d\d-\d\d$/.test(d) ||
      !(Date.parse(d) <= Date.now()) ||
      new Date(d).toISOString().slice(0, 10) !== d ||
      (date && d !== date)
    )
      error(i + 2);
    date = d;
    const value = last * qty,
      basis = avg * qty;
    const entry = dict.get(isin) ?? { isin, name, last, qty: 0, value: 0, cost: 0, brokers: [] };
    if (entry.last !== last || entry.name !== name) error(i + 2);
    entry.qty += qty;
    entry.value += value;
    entry.cost += basis;
    entry.brokers.push(broker);
    dict.set(isin, entry);
    ids.add(broker + isin);
    total += value;
    cost += basis;
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(cost)) error(i + 2);
    rows.push({ broker, isin, name, qty, last, value, cost: basis });
  });
  return {
    date,
    rows,
    total,
    cost,
    group: [...dict.values()].sort((a, b) => b.value - a.value || a.isin.localeCompare(b.isin)),
  };
}
