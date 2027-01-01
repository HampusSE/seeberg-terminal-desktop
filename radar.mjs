import { filings } from "./filings.mjs";
import { momentum } from "./momentum.mjs";
import { forward, design } from "./forward.mjs";
import { DatabaseSync } from "node:sqlite";
import { check, Problem } from "./simulation.mjs";
import { cleanText } from "./sources.mjs";
import { stockholm } from "./public/decision.mjs";
import { candles, fingerprint, panel, trial, rule, trialCheck } from "./trial.mjs";

const topics = [
  ["Kassaflöde", /kassaflö|cash flow|rörelsekapital|working capital/i],
  ["Marginal", /marginal|margin|rörelseresultat|operating profit|operating income|ebit/i],
  [
    "Efterfrågan",
    /orderingång|orderbok|orderstock|leveranser|order intake|efterfrågan|avbokning|deliveries/i,
  ],
  ["Försäljning", /omsättning|försälj|net sales|revenue|tillväxt/i],
  [
    "Kapital",
    /balansräkning|skuld|kapital|nettoställning|net debt|likviditet|soliditet|utdelning|återköp/i,
  ],
  [
    "Risk",
    /tull|valuta|regelverk|myndighet|risk|nedskrivning|förlust|varning|patent|avyttring|omstrukturering|utspädning/i,
  ],
  ["Prognos", /prognos|outlook|utsikt|guidance|förvänt|helårsbedömning/i],
];
const tags = (text) => topics.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
const theme = (t) =>
  /rapport|delår|kvartal|bokslut|vinstvarn/i.test(t)
    ? "Rapport"
    : /riktkurs|rekommendation|köpråd|säljråd|höjer till|sänker till/i.test(t)
      ? "Analyshus"
      : /förvärv|fusion|bud på|avyttr/i.test(t)
        ? "Affär"
        : /order|kontrakt|beställ|avtal/i.test(t)
          ? "Order"
          : /insyn|storäg|flagg|återköp|utdelni|emission/i.test(t)
            ? "Ägare"
            : "Övrigt";

export function reports(raw, at) {
  const valid =
    raw.availability?.reports === true && Array.isArray(raw.reports) && raw.reports.length <= 4;
  if (!valid) return { rows: [], rejected: null, available: false };
  const rows = [],
    unique = new Set();
  for (const item of raw.reports) {
    if (
      !/^Q[1-4]$/.test(item?.reportPeriod) ||
      !Number.isInteger(item.financialYear) ||
      item.financialYear < 1990 ||
      item.financialYear > Number(stockholm(at).slice(0, 4)) + 1
    )
      continue;
    const period = item.financialYear + " " + item.reportPeriod;
    if (unique.has(period)) continue;
    const notes = (Array.isArray(item.highlights) ? item.highlights.slice(0, 5) : [])
      .map((t) => cleanText(t, 1200))
      .filter(Boolean);
    if (!notes.length) {
      const summary = cleanText(item.summary, 2500);
      if (summary) notes.push(summary);
    }
    if (!notes.length) continue;
    unique.add(period);
    const pub = Date.parse(item.publishedAt);
    if (Number.isFinite(pub) && pub > at) continue;
    const items = [...new Set(notes)].map((text) => ({ text, topics: tags(text) }));
    rows.push({
      period,
      items,
      published: Number.isFinite(pub) ? pub : null,
      topics: [...new Set(items.flatMap((x) => x.topics))],
    });
  }
  rows.sort((a, b) => b.period.localeCompare(a.period));
  const recent = rows[0],
    before = rows[1];
  if (recent && before) {
    recent.added = recent.topics.filter((k) => !before.topics.includes(k));
    recent.dropped = before.topics.filter((k) => !recent.topics.includes(k));
    recent.shared = recent.topics.filter((k) => before.topics.includes(k));
  }
  return {
    rows,
    available: true,
    rejected: raw.reports.length - rows.length + (raw.availability.rejectedReports ?? 0),
  };
}
const storyKey = (t) =>
  fingerprint([t.publisher.toLowerCase(), t.at, t.title.toLowerCase().replace(/\s+/g, " ")]);
function headlines(q, previous) {
  const archived = previous?.news ?? [],
    seen = new Map(archived.map((t) => [t.key, t]));
  const unread = new Set();
  for (const t of q.news?.stories ?? []) {
    const key = storyKey(t);
    if (!seen.has(key)) unread.add(key);
    seen.set(key, {
      ...t,
      key,
      theme: theme(t.title),
      firstSeen: seen.get(key)?.firstSeen ?? q.observed,
    });
  }
  return {
    stories: [...seen.values()]
      .sort((a, b) => b.at - a.at || a.key.localeCompare(b.key))
      .slice(0, 60),
    newCount: previous?.newsAt ? unread.size : null,
  };
}
export function inbox(cards) {
  const all = cards.flatMap((c) => c.news.map((n) => ({ ...n, book: c.book })));
  const items = new Map();
  for (const t of all) {
    const row = items.get(t.key);
    if (row) {
      row.books.push(t.book);
      row.firstSeen = Math.min(row.firstSeen, t.firstSeen);
      if (!row.url && t.url) row.url = t.url;
    } else items.set(t.key, { ...t, books: [t.book] });
  }
  const stories = [...items.values()]
    .map(({ book, ...row }) => row)
    .sort((a, b) => b.at - a.at || a.key.localeCompare(b.key));
  return { input: all.length, duplicates: all.length - stories.length, stories };
}

export function record(s, q, raw, previous) {
  check(
    q.id === s.id &&
      q.book === s.book &&
      raw.mic === "XSTO" &&
      raw.ticker === s.id &&
      (!previous || q.observed > previous.at),
    "Fel instrument eller gammal hämtning.",
  );
  const news = headlines(q, previous),
    r = reports(raw, q.observed);
  const event =
    (Array.isArray(raw.events) ? raw.events : [])
      .filter(
        (t) =>
          t?.isConfirmed === true &&
          ["INTERIM_REPORT", "ANNUAL_REPORT"].includes(t.type) &&
          /^\d{4}-\d\d-\d\d$/.test(t.date) &&
          t.date >= stockholm(q.observed) &&
          Number.isFinite(Date.parse(t.date)) &&
          new Date(t.date).toISOString().slice(0, 10) === t.date,
      )
      .map((t) => t.date)
      .sort()[0] ?? null;
  return {
    id: s.id,
    book: s.book,
    at: q.observed,
    quoteAt: q.at,
    last: q.last,
    ratios: q.ratios,
    nav: q.nav,
    event,
    report: r,
    news: news.stories,
    newCount: q.news ? news.newCount : null,
    newsOk: !!q.news,
    newsAt: q.news ? q.observed : (previous?.newsAt ?? null),
    rejectedNews: q.rejectedNews,
    status: q.status,
    through: q.history?.through ?? null,
  };
}

// Marknadsbilden är rullande. Provets historik fryses separat och kan inte skrivas över.
export function radar(path) {
  const db = new DatabaseSync(path);
  const future = forward(db);
  const register = filings(db);
  db.exec(
    "CREATE TABLE IF NOT EXISTS board (book TEXT PRIMARY KEY,body TEXT NOT NULL);" +
      "CREATE TABLE IF NOT EXISTS candles (book TEXT PRIMARY KEY,body TEXT NOT NULL,digest TEXT NOT NULL);" +
      "CREATE TABLE IF NOT EXISTS trials (id TEXT PRIMARY KEY,body TEXT NOT NULL)",
  );
  const read = (table, book) => {
    const data = db.prepare("SELECT body FROM " + table + " WHERE book=?").get(book);
    return data ? JSON.parse(data.body) : null;
  };
  function save(s, q, raw) {
    const card = record(s, q, raw, read("board", s.book));
    db.prepare("INSERT OR REPLACE INTO board VALUES(?,?)").run(s.book, JSON.stringify(card));
    future.capture(s, q, raw);
    if (!db.prepare("SELECT 1 FROM candles WHERE book=?").get(s.book)) {
      try {
        const bars = candles(raw.daily, q.observed);
        const row = { id: s.id, book: s.book, bars };
        trialCheck(row);
        db.prepare("INSERT OR IGNORE INTO candles VALUES(?,?,?)").run(
          s.book,
          JSON.stringify(row),
          fingerprint(row),
        );
      } catch (err) {
        if (!(err instanceof Problem)) throw err;
        return { card, warning: err.message };
      }
    }
    return { card, warning: null };
  }
  function histories() {
    return db
      .prepare("SELECT * FROM candles")
      .all()
      .map((row) => {
        const item = JSON.parse(row.body);
        check(
          item.book === row.book && fingerprint(item) === row.digest,
          "Historiken har ändrats.",
        );
        return item;
      });
  }
  const combined = momentum(db, future.load, histories);
  function run(complete) {
    const id = rule + (complete ? "-check" : "-dev");
    if (complete)
      check(
        db.prepare("SELECT 1 FROM trials WHERE id=?").get(rule + "-dev"),
        "Kör utvecklingsperioden först.",
      );
    const saved = db.prepare("SELECT body FROM trials WHERE id=?").get(id);
    if (saved) return JSON.parse(saved.body);
    const data = histories();
    const output = trial(data, complete);
    db.prepare("INSERT INTO trials VALUES(?,?)").run(id, JSON.stringify(output));
    return output;
  }
  function view() {
    const cards = panel.map((s) => read("board", s.book)).filter(Boolean);
    const ready = db
      .prepare("SELECT book FROM candles ORDER BY book")
      .all()
      .map((r) => r.book);
    const saved = db
      .prepare("SELECT body FROM trials WHERE id IN (?,?) ORDER BY id ASC LIMIT 1")
      .get(rule + "-check", rule + "-dev");
    return {
      ready,
      cards: cards.map(({ news, ...rest }) => rest),
      inbox: inbox(cards),
      forward: future.view(),
      combined: combined.get(),
      test: saved ? JSON.parse(saved.body) : null,
    };
  }
  db.exec("CREATE TABLE IF NOT EXISTS monitor (rowid INTEGER PRIMARY KEY,body TEXT NOT NULL)");
  db.exec(
    "CREATE TABLE IF NOT EXISTS intraday (ticket TEXT PRIMARY KEY,finished INTEGER,body TEXT NOT NULL)",
  );
  function recordings() {
    return db
      .prepare("SELECT body FROM intraday ORDER BY finished DESC,ticket LIMIT 30")
      .all()
      .map((row) => JSON.parse(row.body));
  }
  function note(job) {
    if (job.test && job.finished) {
      db.prepare("INSERT OR IGNORE INTO intraday VALUES(?,?,?)").run(
        job.ticket,
        job.finished,
        JSON.stringify({ ticket: job.ticket, finished: job.finished, test: job.test }),
      );
      db.exec(
        "DELETE FROM intraday WHERE ticket NOT IN (SELECT ticket FROM intraday ORDER BY finished DESC,ticket LIMIT 30)",
      );
    }
    db.prepare("INSERT OR REPLACE INTO monitor VALUES(1,?)").run(JSON.stringify(job));
  }
  function last() {
    const row = db.prepare("SELECT body FROM monitor WHERE rowid=1").get();
    return row ? JSON.parse(row.body) : null;
  }
  const interrupted = last();
  if (interrupted && !interrupted.finished) {
    interrupted.finished = Date.now();
    interrupted.reason = "Avbrutet vid omstart";
    if (interrupted.test) {
      interrupted.test.closed = true;
      interrupted.test.reason = interrupted.reason;
    }
    note(interrupted);
  }
  const preview = (at) => design(view().cards, at);
  const lock = (digest, at) => future.lock(view().cards, digest, at);
  return {
    save,
    run,
    view,
    note,
    last,
    preview,
    lock,
    combined,
    histories,
    register,
    recordings,
    close: () => db.close(),
  };
}
