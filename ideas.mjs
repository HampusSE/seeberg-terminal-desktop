import { DatabaseSync } from "node:sqlite";
import { randomUUID, randomInt } from "node:crypto";
import { z } from "zod";
import { check } from "./simulation.mjs";
import { getStock, stocks } from "./public/market.mjs";
import { scenarios, trade, stockholm, windowFor, cohort } from "./public/decision.mjs";

const instrument = z.string().refine((id) => !!getStock(id)?.book);
const percent = z.number().int().min(0).max(100);
const answer = { prob: percent, buy: z.boolean() };
const note = z.string().trim().min(3).max(800);
const level = z.number().int().min(1).max(100000000);
const plan = z.strictObject({
  request: z.string().uuid(),
  id: instrument,
  horizon: z.union([z.literal(5), z.literal(20), z.literal(60)]),
  start: z.string(),
  end: z.string(),
  ...answer,
  ai: percent.nullable(),
  levels: z.strictObject({ entry: level, high: level, low: level }).optional(),
  thesis: note,
  against: note,
  source: z.string().trim().min(3).max(3500),
  budget: z.number().int().min(10000).max(100000000),
  fee: z.number().int().min(0).max(1000000),
  bps: z.number().int().min(0).max(1000),
});
const challenge = z.strictObject({ real: z.boolean() });
const confirm = z.strictObject({ token: z.string().uuid(), ...answer });
const example = { budget: 1000000, fee: 100, bps: 5 };
const price = (x) => (x.close < 0.005 ? 0 : Math.round(Number(x.close + "e2")));
const point = (x) => ({ date: x.date, ore: price(x) });

function exercise() {
  let close = 200;
  return Array.from({ length: 66 }, (_, i) => {
    close = Math.round(close * (1 + randomInt(-280, 281) / 10000) * 100) / 100;
    return { date: "Steg " + (i + 1), close };
  });
}
function frequency(trades) {
  const valid = trades.filter(Boolean);
  return valid.length
    ? { n: valid.length, prob: (100 * valid.filter((t) => t.net > 0).length) / valid.length }
    : null;
}
function sample(stock, bars, used) {
  // 60 kända observationer, sedan ingång och fem steg till utgång.
  const possible = [];
  for (let i = 59; i + 6 < bars.length; i++) {
    if (!used.has(bars[i].date)) possible.push(i);
  }
  check(possible.length, "Inget nytt historiskt fall i den här serien.");
  const cut = possible[randomInt(possible.length)],
    window = bars.slice(cut - 59, cut + 7);
  const line = window.map((b) => Number(((100 * b.close) / window[0].close).toFixed(3)));
  // Referensen får aldrig se kurser efter det dolda beslutstillfället.
  const prior = [];
  for (let j = cut; j >= 5; j -= 6) prior.push(trade(price(bars[j - 5]), price(bars[j]), example));
  const entry = window[60],
    exit = window[65];
  return {
    id: stock?.id ?? null,
    prior: stock ? frequency(prior) : null,
    book: stock?.book ?? null,
    through: window[59].date,
    first: window[0].date,
    line,
    start: entry.date,
    end: exit.date,
    trade: trade(price(entry), price(exit), example),
  };
}

export function ideas(path, now = Date.now) {
  const db = new DatabaseSync(path);
  db.exec(
    "CREATE TABLE IF NOT EXISTS ideas (request TEXT PRIMARY KEY, book TEXT, start TEXT, end TEXT, plan TEXT, registered INTEGER, UNIQUE(book,start,end));" +
      "CREATE TABLE IF NOT EXISTS outcomes (request TEXT PRIMARY KEY REFERENCES ideas(request), result TEXT);" +
      "CREATE TABLE IF NOT EXISTS practice (token TEXT PRIMARY KEY,book TEXT,through TEXT,answer TEXT,UNIQUE(book,through))",
  );
  const rows = () =>
    db
      .prepare(
        "SELECT i.*,o.result FROM ideas i LEFT JOIN outcomes o USING(request) ORDER BY registered DESC,request",
      )
      .all()
      .map((row) => ({
        ...JSON.parse(row.plan),
        book: row.book,
        registered: row.registered,
        result: JSON.parse(row.result),
      }));
  function register(raw) {
    const p = plan.parse(raw),
      at = now(),
      book = getStock(p.id).book;
    const saved = db.prepare("SELECT plan FROM ideas WHERE request=?").get(p.request);
    if (saved) {
      const { prior, ...original } = JSON.parse(saved.plan);
      check(
        JSON.stringify(original) === JSON.stringify(p),
        "Det här kvittot hör till en annan idé.",
      );
      return;
    }
    const dates = windowFor(stockholm(at), p.horizon);
    check(
      dates && dates[0] === p.start && dates.at(-1) === p.end,
      "Datum har ändrats. Uppdatera tidsplanen.",
    );
    check(p.fee < p.budget, "Courtaget måste vara lägre än kassan.");
    const prior = frequency(
      rows()
        .filter((r) => r.horizon === p.horizon && r.registered < at && r.result?.observed < at)
        .map((r) => r.result.trade),
    );
    check(
      !p.levels || scenarios(p.levels, p, p.prob),
      "Kontrollera priserna och att uppsidan täcker kostnaderna.",
    );
    const write = db
      .prepare("INSERT OR IGNORE INTO ideas VALUES(?,?,?,?,?,?)")
      .run(p.request, book, p.start, p.end, JSON.stringify({ ...p, prior }), at);
    check(write.changes, "Bolaget har redan en låst idé för samma period.");
  }
  const due = (r, date) => !r.result && r.end < date;
  function settle(s, history) {
    if (!history || history.book !== s.book || !history.bars?.length) return 0;
    const { bars, observed } = history;
    if (!Number.isSafeInteger(observed) || observed > now()) return 0;
    let count = 0;
    for (const row of rows()) {
      if (s.book !== row.book || !due(row, stockholm(observed)) || row.registered >= observed)
        continue;
      const dates = windowFor(stockholm(row.registered), row.horizon);
      if (!dates || dates[0] !== row.start || dates.at(-1) !== row.end) continue;
      const span = bars.filter((x) => x.date >= row.start && x.date <= row.end);
      if (
        span.length !== dates.length ||
        span.some(
          (x, i) =>
            x.date !== dates[i] ||
            !Number.isSafeInteger(price(x)) ||
            price(x) < 1 ||
            price(x) > 1e10,
        )
      )
        continue;
      const from = point(span[0]),
        to = point(span.at(-1));
      const result = { from, to, observed, trade: trade(from.ore, to.ore, row) };
      if (
        !result.trade &&
        from.ore + Math.ceil((from.ore * row.bps) / 10000) + row.fee <= row.budget
      )
        continue;
      count += db
        .prepare("INSERT OR IGNORE INTO outcomes VALUES(?,?)")
        .run(row.request, JSON.stringify(result)).changes;
    }
    return count;
  }

  let pending = null,
    active = null,
    last = null;
  async function begin(raw, fetchBars) {
    const { real } = challenge.parse(raw);
    if (active && active.preview.expires > now() && real === active.preview.real)
      return active.preview;
    check(!pending, "Ett fall hämtas redan.");
    pending = true;
    try {
      let details;
      if (real) {
        const book = cohort[randomInt(cohort.length)],
          s = stocks.find((s) => s.book === book);
        const history = await fetchBars(s);
        check(
          history?.book === book && history.bars?.length && history.bars.every((b) => price(b) > 0),
          "Kunde inte kontrollera dagsserien.",
        );
        const used = new Set(
          db
            .prepare("SELECT through FROM practice WHERE book=?")
            .all(book)
            .map((r) => r.through),
        );
        details = { ...sample(s, history.bars, used), observed: history.observed };
      } else details = sample(null, exercise(), new Set());
      const preview = {
        token: randomUUID(),
        real,
        expires: now() + 1200000,
        line: details.line.slice(0, 60),
        ...example,
      };
      active = { preview, details };
      return preview;
    } finally {
      pending = null;
    }
  }
  function finish(raw) {
    const a = confirm.parse(raw);
    if (last?.token === a.token) {
      check(a.prob === last.prob && a.buy === last.buy, "Svaret är redan låst.");
      return last;
    }
    check(
      active?.preview.token === a.token && now() < active.preview.expires,
      "Fallet har gått ut eller besvarats. Öppna ett nytt.",
    );
    const result = { ...a, real: active.preview.real, result: active.details };
    if (result.real)
      db.prepare("INSERT INTO practice VALUES(?,?,?,?)").run(
        a.token,
        result.result.book,
        result.result.through,
        JSON.stringify({
          ...a,
          prior: result.result.prior,
          result: { trade: result.result.trade },
        }),
      );
    active = null;
    last = result;
    return result;
  }
  const view = () => ({
    today: stockholm(now()),
    rows: rows(),
    practice: db
      .prepare("SELECT answer FROM practice ORDER BY rowid")
      .all()
      .map((r) => JSON.parse(r.answer)),
  });
  return {
    register,
    settle,
    begin,
    finish,
    view,
    lookup(raw) {
      const { id } = z.strictObject({ id: instrument }).parse(raw);
      check(
        rows().some((row) => row.id === id && due(row, stockholm(now()))),
        "Inget utfall att hämta för bolaget ännu.",
      );
      return getStock(id);
    },
    close: () => db.close(),
  };
}
