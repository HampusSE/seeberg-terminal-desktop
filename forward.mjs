import { check } from "./simulation.mjs";
import { stockholm, windowFor, trade } from "./public/decision.mjs";
import { dailyBars } from "./evidence.mjs";
import { ore, fingerprint, panel } from "./trial.mjs";

const protocol = "211d32d763acccb09e686ce8da60490d46cb7bb3";
const books = ["5269", "5234", "5240", "5401", "5364", "549768", "5471", "5431"];

function midRank(rows, v, key, dir) {
  const before = rows.filter((x) => dir * (x[key] - v[key]) < 0).length;
  const tied = rows.filter((x) => x[key] === v[key]).length;
  return before + (tied + 1) / 2;
}
export function design(cards, at) {
  const day = stockholm(at),
    dates = windowFor(day, 60);
  check(dates, "Kalendern täcker inte nästa 60 handelsdagar.");
  const weights = books.map((book) => {
    const c = cards.find((x) => x.book === book);
    check(
      c &&
        panel.some((s) => s.book === book && s.id === c.id) &&
        cards.filter((x) => x.book === book).length === 1 &&
        Number.isSafeInteger(c.at) &&
        c.at <= at &&
        at - c.at <= 7200000 &&
        stockholm(c.at) === day &&
        Number.isSafeInteger(c.quoteAt) &&
        c.quoteAt <= c.at &&
        at - c.quoteAt <= 7 * 86400000,
      "Hämta aktuella uppgifter för alla åtta bolag.",
    );
    const pe = c.ratios?.priceEarningsRatio,
      roce = c.ratios?.returnOnCapitalEmployed;
    check(
      Number.isFinite(pe) && pe > 0 && Number.isFinite(roce),
      "Giltigt P/E eller ROCE saknas för " + c.id + ".",
    );
    return { book, id: c.id, at: c.at, quoteAt: c.quoteAt, pe, roce };
  });
  for (const w of weights) {
    w.priceRank = midRank(weights, w, "pe", 1);
    w.qualityRank = midRank(weights, w, "roce", -1);
    w.sum = w.priceRank + w.qualityRank;
  }
  weights.sort(
    (a, b) => a.sum - b.sum || a.pe - b.pe || b.roce - a.roce || Number(a.book) - Number(b.book),
  );
  weights.forEach((v, i) => {
    v.budget = i < 4 ? 1500000 : 500000;
  });
  const setup = { protocol, weights, dates, day };
  return { ...setup, digest: fingerprint(setup) };
}

export function closes(p, raw) {
  if (!raw?.observed || stockholm(raw.observed) <= p.dates.at(-1)) return null;
  const bars = dailyBars(raw.daily, raw.observed)?.filter(
    (b) => b.date >= p.dates[0] && b.date <= p.dates.at(-1),
  );
  if (!bars || bars.length !== p.dates.length || bars.some((b, i) => b.date !== p.dates[i]))
    return null;
  const prices = bars.map((b) => ore(b.close));
  if (prices.some((v, i) => !v || (i && Math.abs(v - prices[i - 1]) * 100 >= prices[i - 1] * 35)))
    return null;
  return { prices, at: raw.observed };
}

export function evaluate(p, results) {
  check(
    p.protocol === protocol && p.weights.length === books.length && p.dates.length === 61,
    "Fel protokoll.",
  );
  function basket(flat, fee, bps) {
    const values = p.dates.map(() => 0);
    let net = 0,
      cost = 0;
    const parts = p.weights.map((w) => {
      const path = results[w.book]?.prices,
        budget = flat ? 1000000 : w.budget;
      check(
        path?.length === 61 && path.every((v) => Number.isSafeInteger(v) && v > 0),
        "Alla slutkurser krävs.",
      );
      const t = trade(path[0], path.at(-1), { budget, fee, bps });
      check(t, "En hel aktie ryms inte.");
      net += t.net;
      cost += t.costs;
      path.forEach((price, i) => {
        values[i] +=
          i === 60
            ? budget + t.net
            : budget - fee + t.qty * (price - t.entry - Math.ceil((t.entry * bps) / 10000));
      });
      return { id: w.id, book: w.book, qty: t.qty, net: t.net };
    });
    let peak = 8000000,
      drawdown = 0;
    for (const v of values) {
      check(Number.isSafeInteger(v), "Ogiltigt portföljvärde.");
      peak = Math.max(peak, v);
      drawdown = Math.max(drawdown, 100 * (1 - v / peak));
    }
    check(values.at(-1) === 8000000 + net, "Portföljen stämmer inte.");
    return { net, cost, drawdown, parts, pct: (100 * net) / 8000000 };
  }
  return [1, 2].map((mult) => {
    const fee = mult * 100,
      bps = mult * 5;
    const weighted = basket(false, fee, bps),
      base = basket(true, fee, bps);
    const gap = weighted.net - base.net;
    const without = gap - Math.max(...weighted.parts.map((v, i) => v.net - base.parts[i].net));
    return {
      weighted,
      base,
      fee,
      bps,
      gap,
      without,
      passed: weighted.net > 0 && gap > 0 && weighted.drawdown <= base.drawdown && without > 0,
    };
  });
}

export function forward(db) {
  db.exec("CREATE TABLE IF NOT EXISTS forward (name TEXT PRIMARY KEY,body TEXT NOT NULL)");
  const load = () => {
    const row = db.prepare("SELECT body FROM forward WHERE name=?").get(protocol);
    if (!row) return null;
    const saved = JSON.parse(row.body);
    const { protocol: version, weights, dates, day } = saved;
    check(
      version === protocol &&
        fingerprint({ protocol: version, weights, dates, day }) === saved.digest &&
        Number.isSafeInteger(saved.locked) &&
        stockholm(saved.locked) === day,
      "Underlaget i det låsta provet har ändrats.",
    );
    for (const [book, result] of Object.entries(saved.results)) {
      const { at, prices, digest } = result;
      check(
        books.includes(book) &&
          fingerprint({ book, prices, at }) === digest &&
          Number.isSafeInteger(at) &&
          stockholm(at) > dates.at(-1),
        "En sparad kursserie har ändrats.",
      );
    }
    const ready = books.every((book) => saved.results[book]);
    check(
      ready
        ? saved.outcome &&
            fingerprint(saved.outcome) === fingerprint(evaluate(saved, saved.results))
        : !saved.outcome,
      "Resultatet stämmer inte med de sparade kurserna.",
    );
    return saved;
  };
  const save = (p) =>
    db.prepare("INSERT OR REPLACE INTO forward VALUES(?,?)").run(protocol, JSON.stringify(p));
  function lock(cards, digest, at) {
    const saved = load();
    if (saved) {
      check(digest === saved.digest, "Provet är redan låst.");
      return;
    }
    const p = design(cards, at);
    check(digest === p.digest, "Underlaget har ändrats. Granska igen.");
    const result = db
      .prepare("INSERT OR IGNORE INTO forward VALUES(?,?)")
      .run(protocol, JSON.stringify({ ...p, locked: at, results: {} }));
    check(result.changes === 1 || load()?.digest === digest, "Provet är redan låst.");
  }
  function capture(s, q, raw) {
    const p = load();
    if (
      !p ||
      p.outcome ||
      p.results[s.book] ||
      !p.weights.some((v) => v.book === s.book && s.id === v.id) ||
      q.observed <= p.locked
    )
      return;
    const row = closes(p, { observed: q.observed, daily: raw.daily });
    if (!row) return;
    p.results[s.book] = {
      ...row,
      digest: fingerprint({ book: s.book, prices: row.prices, at: row.at }),
    };
    if (books.every((b) => p.results[b])) {
      p.outcome = evaluate(p, p.results);
      p.finished = q.observed;
    }
    save(p);
  }
  function view() {
    const p = load();
    if (!p) return null;
    const { results, ...summary } = p;
    return { ...summary, received: books.filter((b) => results[b]) };
  }
  return { lock, capture, view, load };
}
