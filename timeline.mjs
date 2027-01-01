// Append-only public observations. Long-term notes, bank data, prompts and
// account identifiers have no input channel here. Updates get their own ID.
import { z } from "zod";
import { idFor, day, newsEvent } from "./pulse.mjs";
import { cleanText } from "./sources.mjs";
import { stocks } from "./public/market.mjs";
import { sessionEnd, stockholm, windowFor } from "./public/decision.mjs";
import { dayBounds } from "./day-run.mjs";
import { check } from "./engine.mjs";
import { bookId } from "./investments.mjs";
import { horizons, extract, reference, summarize } from "./event-study.mjs";

const minute = 60000;
const stamp = (n, cut) => Number.isSafeInteger(n) && n > 0 && n <= cut;
const kinds = [
  "rapport",
  "besked",
  "riktkurs",
  "analys",
  "ägare",
  "insyn",
  "blankning",
  "makro",
  "bolag",
];
const streams = ["rb", "ecb", "scb", "main", "first", "company"];
const norm = (t) =>
  " " +
  t
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim() +
  " ";
const search = z.strictObject({
  id: z
    .string()
    .regex(/^[0-9a-f]{20}$/)
    .optional(),
  books: z.array(bookId).max(1000).default([]),
  kind: z.enum(kinds).optional(),
  period: z.enum(horizons).optional(),
  query: z.string().trim().max(80).default(""),
  cut: z.int().positive().optional(),
  since: z.int().nonnegative().default(0),
  page: z.int().min(0).max(5000).default(0),
  limit: z.int().min(1).max(60).default(35),
});
export function category(title, stream) {
  if (["rb", "ecb", "scb"].includes(stream)) return "makro";
  if (/riktkurs|target price|price target/i.test(title)) return "riktkurs";
  if (
    /rekommendation|köpråd|säljråd|höjer till|sänker till|upgrades?|downgrades?|coverage|upprepar köp/i.test(
      title,
    )
  )
    return "analys";
  if (
    /vinstvarning|profit warning|handelsstopp|avnotering|budplikt|uppköpserbjudande|bankruptcy|konkurs|sänker prognos|höjer prognos/i.test(
      title,
    )
  )
    return "besked";
  if (
    /rapport|bokslut|interim report|quarterly results|earnings release|year.end report/i.test(title)
  )
    return "rapport";
  if (/insyns|insider/i.test(title)) return "insyn";
  if (/blankning|short selling/i.test(title)) return "blankning";
  if (/återköp|utdelning|största ägare|flaggning|nyemission/i.test(title)) return "ägare";
  return ["first", "main"].includes(stream) ? "besked" : "bolag";
}

function link(raw) {
  if (typeof raw !== "string" || raw.length > 720 || !URL.canParse(raw)) return null;
  const u = new URL(raw);
  if (u.protocol !== "https:" || u.username || u.password || u.port || u.hash) return null;
  if (
    u.hostname === "view.news.eu.nasdaq.com" &&
    u.pathname === "/view" &&
    /^\?id=[a-zA-Z0-9._-]{1,250}(&lang=[a-z]{2})?(&src=rss)?$/.test(u.search)
  )
    return u.href;
  return !u.search &&
    [
      "www.placera.se",
      "www.avanza.se",
      "www.mfn.se",
      "mfn.se",
      "www.scb.se",
      "www.riksbank.se",
      "www.ecb.europa.eu",
    ].includes(u.hostname)
    ? u.href
    : null;
}

function nextOpen(seen) {
  const d = stockholm(seen);
  if (sessionEnd(d)) {
    const { open, close } = dayBounds(d);
    if (seen < close) return Math.max(open, seen);
  }
  const next = windowFor(d, 5)?.[0];
  return next ? dayBounds(next).open : null;
}
const targets = new Map();
function laterDays(start) {
  const date = stockholm(start);
  if (!targets.has(date)) {
    const days = windowFor(date, 5);
    const base = dayBounds(date).open;
    targets.set(date, days ? [0, 4].map((i) => dayBounds(days[i]).open - base) : []);
  }
  return targets.get(date);
}
// A list cannot carry an eligible trade before its own time window.
// Keep checking for late delivery until the full allowance has elapsed.
function nextCheck(rx, seen, now) {
  if (!rx.start) {
    const open = nextOpen(seen);
    return open && now <= open + 25 * minute ? open : null;
  }
  const t = rx.start.time;
  if (
    (!rx.onePct && now <= t + 50 * minute) ||
    (!rx.m5 && now <= t + 28 * minute) ||
    (!rx.m30 && now <= t + 53 * minute)
  )
    return 0;
  for (const [i, delta] of laterDays(t).entries()) {
    const at = t + delta;
    if (!rx[i === 0 ? "d1" : "d5"] && now <= at + 25 * minute) return at;
  }
  return null;
}
function reaction(state, r, seen, received, fetched, compare) {
  const t = r?.time;
  if (
    !stamp(t, fetched) ||
    t <= seen ||
    received - t > 20 * minute ||
    !(r.price > 0) ||
    !Number.isFinite(r.price) ||
    r.currency !== "SEK" ||
    !sessionEnd(stockholm(t))
  )
    return false;
  const { open, close } = dayBounds(stockholm(t));
  if (t < open || t >= close) return false;
  if (!state.start) {
    const anchor = nextOpen(seen);
    if (!anchor || t < anchor || t - anchor > 5 * minute) return false;
    state.start = {
      time: t,
      price: r.price,
      received,
      fetched,
      companyId: r.companyId,
      ticker: r.ticker,
      venue: r.venue,
    };
    return true;
  }
  const { start } = state;
  if (
    t <= start.time ||
    start.companyId !== r.companyId ||
    start.ticker !== r.ticker ||
    start.venue !== r.venue
  )
    return false;
  const delta = t - start.time;
  const move = 100 * (r.price / start.price - 1);
  if (!Number.isFinite(move)) return false;
  const mark = { time: t, price: r.price, received, move };
  let changed = false;
  function set(key) {
    if (!state[key]) {
      state[key] = key === "onePct" ? mark : { ...mark, market: compare(start, mark, seen) };
      changed = true;
    }
  }
  if (delta <= 30 * minute && Math.abs(move) >= 1) set("onePct");
  for (const [k, v] of [
    ["m5", 5],
    ["m30", 30],
  ])
    if (delta >= v * minute && delta <= (v + 3) * minute) set(k);
  if (delta > 12 * 60 * minute) {
    for (const [i, shift] of laterDays(start.time).entries()) {
      const target = start.time + shift;
      if (t >= target && t <= target + 5 * minute) set(i === 0 ? "d1" : "d5");
    }
  }
  return changed;
}

export function timeline({ db, clock, board }) {
  db.exec(`CREATE TABLE IF NOT EXISTS events_v1(
    id TEXT PRIMARY KEY, book TEXT, kind TEXT, stream TEXT, seen INTEGER, published INTEGER,
    changed INTEGER, title TEXT, search TEXT, detail TEXT, until INTEGER, rx TEXT, ready INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS seen_v1 ON events_v1(seen DESC,id);
    CREATE INDEX IF NOT EXISTS corporate_v1 ON events_v1(book,seen DESC,id);
    CREATE TABLE IF NOT EXISTS basis_v1(fetched INTEGER PRIMARY KEY, prices TEXT);
    CREATE TABLE IF NOT EXISTS exposure_v1(book TEXT PRIMARY KEY, value REAL, at INTEGER);`);
  if (
    !db
      .prepare("PRAGMA table_info(events_v1)")
      .all()
      .some((r) => r.name === "ready")
  )
    db.exec("ALTER TABLE events_v1 ADD COLUMN ready INTEGER DEFAULT 0");
  db.exec("CREATE INDEX IF NOT EXISTS waiting_v1 ON events_v1(ready,until) WHERE until>0");
  const query = (sql, ...p) => db.prepare(sql).all(...p);
  const insert = db.prepare("INSERT OR IGNORE INTO events_v1 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0)");
  const rowFor = (id) => stocks.find((s) => s.id === id);
  function put(item) {
    const {
      id,
      book = null,
      seen,
      published = null,
      changed = null,
      kind,
      stream,
      title,
      source,
      url = null,
      revision = false,
      nameHit = false,
      text = "",
      ticker = null,
    } = item;
    if (
      !stamp(seen, clock()) ||
      clock() - seen > 365 * day ||
      !cleanText(title, 380) ||
      !cleanText(source, 120) ||
      (book !== null && !bookId.safeParse(book).success) ||
      (published !== null && !stamp(published, seen)) ||
      (changed !== null && (!stamp(changed, seen) || changed < published))
    )
      return;
    const detail = { source, url, revision, nameHit, text, ticker };
    insert.run(
      id,
      book,
      kind,
      stream,
      seen,
      published,
      changed,
      title,
      norm([title, ticker, source, text].join(" ")),
      JSON.stringify(detail),
      book && !nameHit ? seen + 14 * day : 0,
      "{}",
    );
  }
  function story(e) {
    if (
      e?.kind !== "news" ||
      !streams.includes(e.stream) ||
      !(e.score > 0) ||
      !e.refs?.[0] ||
      !stamp(e.published, e.at) ||
      !stamp(e.at, e.first) ||
      !stamp(e.first, clock()) ||
      !cleanText(e.title, 380) ||
      !/^[0-9a-f]{20}$/.test(e.id)
    )
      return;
    let book = e.stream === "company" ? e.book : null;
    const tickers = board()?.rows ?? [];
    let nameHit = false;
    if (["main", "first"].includes(e.stream)) {
      const t = norm(e.title);
      const hits = tickers.filter((r) => {
        if (r.venue !== (e.stream === "main" ? "XSTO" : "FNSE")) return false;
        const name = norm(r.name.replace(/ [ABCD]$/, ""));
        return name.trim().length >= 5 && t.includes(name);
      });
      if (hits.length === 1) {
        book = hits[0].book;
        nameHit = true;
      }
    }
    const r = tickers.find((s) => s.book === book);
    put({
      id: e.id,
      book,
      ticker: r?.ticker ?? null,
      kind: category(e.title, e.stream),
      stream: e.stream,
      source: e.refs[0].source,
      url: link(e.refs[0].url),
      seen: e.first,
      published: e.published,
      changed: e.at,
      title: e.title,
      revision: e.revision === true,
      nameHit,
    });
  }
  function evidence(row, headlines, reports) {
    const seen = clock();
    for (const s of headlines ?? []) story(newsEvent(s, "company", row.book, seen));
    for (const r of reports ?? []) {
      const topics = r.topics.join(" · ");
      const id = idFor(
        "report",
        row.book,
        r.period,
        r.published,
        r.items.map((x) => x.text),
      );
      put({
        id,
        book: row.book,
        ticker: row.ticker,
        kind: "rapport",
        stream: "report",
        seen,
        published: r.published,
        title: row.name + " · " + r.period + " · rapportutdrag",
        source: "Avanza",
        text: topics,
        url: "https://www.avanza.se/aktier/om-aktien.html/" + row.book,
      });
    }
  }
  function official(action, info) {
    const seen = clock();
    if (!stamp(info?.at, seen)) return;
    if (action === "studies/shorts")
      for (const v of info.rows) {
        const row = rowFor(v.id);
        if (!row || !Number.isFinite(v.pct)) continue;
        const change = Number.isFinite(v.change)
          ? " · förändring " +
            Number(v.change.toFixed(3)).toLocaleString("sv-SE") +
            " procentenheter"
          : "";
        put({
          id: idFor("FI", info.stamp, row.book),
          book: row.book,
          ticker: row.id,
          stream: "fi",
          kind: "blankning",
          seen,
          title: row.name + " · rapporterad blankning " + v.pct.toLocaleString("sv-SE") + " %",
          source: "Finansinspektionen",
          text: "Registeruppdatering " + info.stamp + change,
        });
      }
    if (action === "studies/insider") {
      const row = rowFor(info.id);
      if (!row) return;
      for (const g of info.groups) {
        if (g.isin !== info.isin || !g.n) continue;
        put({
          id: idFor("FI-insider", row.book, g.first, g.last, g.buy, g.sell, g.n),
          book: row.book,
          ticker: row.id,
          stream: "fi",
          kind: "insyn",
          seen,
          title: row.name + " · " + g.n + " insynstransaktioner på första sidan",
          source: "Finansinspektionen",
          text:
            "Publicerade " +
            g.first +
            "–" +
            g.last +
            " · förvärv " +
            g.buy +
            " st · avyttring " +
            g.sell +
            " st · avgränsat registerutdrag, kan överlappa tidigare läsningar",
        });
      }
    }
  }
  const shortRead = db.prepare("SELECT value,at FROM exposure_v1 WHERE book=?");
  const shortSave = db.prepare("INSERT OR REPLACE INTO exposure_v1 VALUES(?,?,?)");
  const update = db.prepare("UPDATE events_v1 SET rx=?, until=?, ready=? WHERE id=?");
  const due = db.prepare(
    "SELECT id,book,seen,rx,until,ready FROM events_v1 WHERE until>0 AND until>=? AND seen<? AND ready<=?",
  );
  const saveBasis = db.prepare("INSERT OR IGNORE INTO basis_v1(fetched,prices) VALUES(?,?)");
  const readBasis = db.prepare("SELECT prices FROM basis_v1 WHERE fetched=?");
  let cleaned = 0;
  function observe(list) {
    const seen = clock();
    const rows = new Map(list.rows.map((r) => [r.book, r]));
    let started = false;
    const basis = new Map();
    const compare = (start, mark, since) => {
      if (!basis.has(start.fetched)) {
        const data = readBasis.get(start.fetched);
        basis.set(start.fetched, data ? JSON.parse(data.prices) : null);
      }
      return reference(rows, start, mark, basis.get(start.fetched), since);
    };
    const items = due.all(seen, list.fetched, list.fetched);
    for (const ev of items) {
      const rx = JSON.parse(ev.rx);
      const changed = reaction(rx, rows.get(ev.book), ev.seen, seen, list.fetched, compare);
      if (
        changed &&
        rx.start?.fetched === list.fetched &&
        rx.start.companyId &&
        rx.start.venue === "XSTO"
      )
        started = true;
      const next = nextCheck(rx, ev.seen, seen);
      if (changed || next !== ev.ready)
        update.run(JSON.stringify(rx), next === null ? 0 : ev.until, next ?? 0, ev.id);
    }
    if (started) saveBasis.run(list.fetched, JSON.stringify(extract(list)));
    for (const r of list.rows) {
      const value = r.fund?.shorts;
      if (r.venue !== "XSTO" || !Number.isFinite(value) || value < 0 || value > 100) continue;
      const prior = shortRead.get(r.book);
      if (prior && (prior.at >= list.fetched || prior.value === value)) continue;
      shortSave.run(r.book, value, list.fetched);
      if (!prior) continue;
      put({
        id: idFor("shorts", r.book, list.fetched, value),
        book: r.book,
        ticker: r.ticker,
        kind: "blankning",
        stream: "list",
        seen,
        source: "Avanza · listjämförelse",
        title:
          r.name +
          " · blankning från " +
          prior.value.toLocaleString("sv-SE") +
          " till " +
          value.toLocaleString("sv-SE") +
          " %",
        text: "Förändring mellan observationer. Publiceringstiden saknas.",
      });
    }
    if (!cleaned || seen - cleaned > day) {
      db.prepare("DELETE FROM basis_v1 WHERE fetched<?").run(seen - 15 * day);
      db.prepare("DELETE FROM events_v1 WHERE seen<?").run(seen - 365 * day);
      db.exec(
        "DELETE FROM events_v1 WHERE id IN (SELECT id FROM events_v1 ORDER BY seen DESC,id LIMIT -1 OFFSET 100000)",
      );
      cleaned = seen;
    }
  }
  function view(input = {}) {
    const parsed = search.safeParse(input);
    check(parsed.success, "Kontrollera sökningen och tidsgränsen.");
    const { books, cut = clock(), since, kind, query: term, page, limit, period } = parsed.data;
    check(cut <= clock() && cut >= since, "Välj en tid som redan har passerat.");
    const terms = ["seen<=?", "seen>=?"],
      args = [cut, since];
    if (books.length) {
      terms.push("book IN (SELECT value FROM json_each(?))");
      args.push(JSON.stringify(books));
    }
    if (parsed.data.id) {
      terms.push("id=?");
      args.push(parsed.data.id);
    }
    if (kind) {
      terms.push("kind=?");
      args.push(kind);
    }
    if (term) {
      terms.push("instr(search,?)>0");
      args.push(norm(term).trim());
    }
    const from = " FROM events_v1 WHERE " + terms.join(" AND ");
    const count = db.prepare("SELECT count(*) AS n" + from).get(...args).n;
    const rows = query(
      "SELECT id,book,kind,stream,seen,published,changed,title,detail,rx" +
        from +
        " ORDER BY seen DESC, id LIMIT ? OFFSET ?",
      ...args,
      limit,
      page * limit,
    ).map(({ detail, rx, ...e }) => ({
      ...e,
      ...JSON.parse(detail),
      rx: Object.fromEntries(Object.entries(JSON.parse(rx)).filter(([, v]) => v.received <= cut)),
    }));
    if (!period) return { rows, count, cut, page, limit };
    // period is restricted to the four supported paths. Aggregate ALL pages,
    // dropping observations that had not reached the terminal by the cutoff.
    const counts = query("SELECT kind, count(*) AS n" + from + " GROUP BY kind", ...args);
    const measured = query(
      `SELECT id,kind,book,json_extract(rx,'$.start.companyId') AS company,
        json_extract(rx,'$.start.time') AS start,json_extract(rx,'$.${period}.time') AS end,
        json_extract(rx,'$.${period}.move') AS move,
        json_extract(rx,'$.${period}.market.relative') AS relative` +
        from +
        ` AND rx<>'{}' AND json_extract(rx,'$.${period}.received')<=? ORDER BY start,seen,id`,
      ...args,
      cut,
    );
    return {
      rows,
      count,
      cut,
      page,
      limit,
      study: summarize(
        measured,
        counts,
        rows.map((r) => r.id),
      ),
    };
  }
  function signals(at) {
    return query(
      `SELECT book,id,kind,title,seen,published,stream FROM events_v1
        WHERE seen<=? AND seen>? AND published>? AND book IS NOT NULL AND stream IN ('company','report')
        ORDER BY seen DESC,id LIMIT 2000`,
      at,
      at - 2 * day,
      at - 2 * day,
    );
  }
  return { story, observe, official, view, evidence, signals };
}
