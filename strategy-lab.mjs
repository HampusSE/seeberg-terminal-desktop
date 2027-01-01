// The only input is the shared public list. No account data or order channel.
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { z } from "zod";
import { check } from "./engine.mjs";
import { dayBounds } from "./day-run.mjs";
import { sessionEnd, stockholm } from "./public/decision.mjs";
import { grid, signalPicks, signalUniverse, version } from "./experiments/signal-grid.mjs";
import { pair, maxWindow, followThrough as followUp, collectionPhase } from "./signal-window.mjs";
import { breadthStore } from "./lab-breadth.mjs";

const rules = grid();
const minute = 60000;
const schema = z.strictObject({
  days: z.union([z.literal(1), z.literal(5), z.literal(20)]),
  rule: z
    .string()
    .regex(/^S\d{5}$/)
    .refine((s) => rules[+s.slice(1) - 1]?.id === s),
});
const screen = z.strictObject({
  id: z.int().positive().optional(),
  day: z
    .string()
    .regex(/^\d{4}-\d\d-\d\d$/)
    .optional(),
  rule: schema.shape.rule.optional(),
  page: z.int().min(0).max(999).optional(),
  breadth: z.boolean().optional(),
  grouped: z.boolean().optional(),
});
const argsFor = (schema, input) => {
  const value = schema.safeParse(input);
  check(value.success, "Kontrollera valen för strategilaboratoriet.");
  return value.data;
};
const pack = (x) => deflateRawSync(JSON.stringify(x), { level: 1 });
const unpack = (x) => JSON.parse(inflateRawSync(x, { maxOutputLength: 4000000 }).toString());
const unpackFrame = (r) => ({
  fetched: r.fetched,
  byBook: new Map(unpack(r.data).map((x) => [x.book, x])),
});
const mean = (v, n) => (n ? v / n : null);
const clean = (v) => (Number.isFinite(v) ? v : null);
const formatDay = (ms) => new Date(ms).toISOString().slice(0, 10);

export function schedule(input, now) {
  const { days, rule } = argsFor(schema, input);
  const dates = [];
  const base = Date.parse(stockholm(now) + "T12:00Z");
  for (let i = 0; i < 60 && dates.length < days; i++) {
    const day = formatDay(base + i * 86400000);
    if (sessionEnd(day) && now <= dayBounds(day).close - 14 * minute) dates.push(day);
  }
  check(dates.length === days, "Börskalendern räcker inte för hela provet.");
  return {
    rule,
    dates,
    version,
    from: Math.max(now, dayBounds(dates[0]).open),
    until: dayBounds(dates.at(-1)).close + followUp,
  };
}

function project(board) {
  if (
    !board ||
    board.stale !== false ||
    !Array.isArray(board.rows) ||
    board.rows.length !== board.expected ||
    board.expected > 4000
  )
    return null;
  const rows = [],
    seen = new Set();
  for (const r of board.rows) {
    if (r?.venue !== "XSTO") continue;
    if (typeof r.book !== "string" || !/^\d{1,15}$/.test(r.book) || seen.has(r.book)) return null;
    seen.add(r.book);
    rows.push({
      book: r.book,
      ticker: typeof r.ticker === "string" ? r.ticker.slice(0, 60) : "",
      currency: r.currency === "SEK" ? "SEK" : null,
      time: Number.isSafeInteger(r.time) && r.time <= board.fetched ? r.time : null,
      price: clean(r.price),
      bid: clean(r.bid),
      ask: clean(r.ask),
      turnover: clean(r.turnover),
      day: clean(r.day),
    });
  }
  return rows.length >= 2 ? rows : null;
}

// One index per rule. Keep rule IDs stable, independent of order in Avanza's response.
function choose(frames) {
  const basket = signalUniverse(frames, frames.length - 1);
  if (basket.length < 2) return null;
  const ids = basket.map(([r]) => [r.book, r.ticker]);
  const index = new Map(ids.map(([book], i) => [book, i]));
  const choices = signalPicks(basket);
  const picks = Buffer.alloc(choices.length * 2);
  choices.forEach((book, i) => picks.writeUInt16LE(index.get(book), i * 2));
  return { ids, picks, distinct: new Set(choices).size };
}

// n, sum of moves, sum of matched controls and number above the control, by rule.
const width = 4,
  empty = new Float64Array(rules.length * width);
const zero = () => new Float64Array(rules.length * width);
function combine(sums, point) {
  const values = point.labels,
    benchmark = point.control;
  if (benchmark === null) return;
  const indices = Buffer.from(point.picks);
  for (let k = 0; k < rules.length; k++) {
    const move = values[indices.readUInt16LE(k * 2)]?.moveBps;
    if (!Number.isFinite(move)) continue;
    const i = k * width;
    sums[i]++;
    sums[i + 1] += move;
    sums[i + 2] += benchmark;
    sums[i + 3] += Number(move > benchmark);
  }
}
function metrics(sums, i) {
  const pos = i * width,
    n = sums[pos];
  return {
    id: rules[i].id,
    n,
    won: sums[pos + 3],
    move: mean(sums[pos + 1], n),
    control: mean(sums[pos + 2], n),
    edge: mean(sums[pos + 1] - sums[pos + 2], n),
  };
}
function table(sums) {
  const rows = rules.map((_, i) => metrics(sums, i));
  rows.sort(
    (a, b) => b.n - a.n || b.edge - a.edge || Number(a.id.slice(1)) - Number(b.id.slice(1)),
  );
  return rows;
}
function classify(run, now) {
  if (run.end) return "stopped";
  if (now >= run.until) return "finished";
  if (run.paused) return "paused";
  if (now < run.from || !run.dates.includes(stockholm(now))) return "scheduled";
  return collectionPhase(dayBounds(stockholm(now)), now);
}
function score(ids, frames, at, close) {
  const labels = ids.map(([book]) => pair(frames, book, at, close));
  const measured = labels.filter(Boolean);
  return {
    labels,
    control:
      measured.length >= 2
        ? mean(
            measured.reduce((sum, l) => sum + l.moveBps, 0),
            measured.length,
          )
        : null,
  };
}

export function strategyLab({
  file,
  clock = Date.now,
  marketList,
  auto = true,
  onDecision,
  onObservation,
}) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=1000;
    CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS frames(run INTEGER,day TEXT,fetched INTEGER,data BLOB,PRIMARY KEY(run,day,fetched));
    CREATE TABLE IF NOT EXISTS decisions(run INTEGER,day TEXT,at INTEGER,deadline INTEGER,distinct_n INTEGER,
      ids BLOB,picks BLOB,labels BLOB,control REAL,PRIMARY KEY(run,day,at));
    CREATE INDEX IF NOT EXISTS outstanding ON decisions(deadline) WHERE labels IS NULL;
    CREATE TABLE IF NOT EXISTS scores(run INTEGER,day TEXT,totals BLOB,PRIMARY KEY(run,day));`);
  const statements = new Map();
  function statement(sql) {
    if (!statements.has(sql)) statements.set(sql, db.prepare(sql));
    return statements.get(sql);
  }
  const query = (sql, ...params) => statement(sql).all(...params);
  const get = (sql, ...params) => statement(sql).get(...params);
  const exec = (sql, ...params) => statement(sql).run(...params);
  // Adjacent decisions reuse six observations and most of the follow-up
  // window. Always check the database bytes, even for an identical timestamp.
  const recentFrames = new Map();
  function readFrame(row) {
    const hit = recentFrames.get(row.fetched);
    if (hit && Buffer.compare(hit.data, row.data) === 0) return hit.value;
    const value = unpackFrame(row);
    // At 45 s spacing 36 entries cover the entire 26 minute window.
    recentFrames.set(row.fetched, { data: row.data, value });
    if (recentFrames.size > 36) recentFrames.delete(recentFrames.keys().next().value);
    return value;
  }
  const tx = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const x = fn();
      db.exec("COMMIT");
      return x;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  let breadth;
  try {
    breadth = breadthStore({ db, pack, unpack, unpackFrame, tx });
  } catch {
    // Older data or an unavailable side table must not block the original run.
  }
  function companion(fn) {
    if (!breadth) return;
    db.exec("SAVEPOINT side");
    try {
      fn(breadth);
    } catch {
      db.exec("ROLLBACK TO side");
    } finally {
      db.exec("RELEASE side");
    }
  }
  const decode = (r) => (r ? { ...JSON.parse(r.body), id: r.id } : null);
  const current = () => decode(get("SELECT * FROM runs ORDER BY id DESC LIMIT 1"));
  const save = (r) => exec("UPDATE runs SET body=? WHERE id=?", JSON.stringify(r), r.id);
  const create = (r) =>
    Number(exec("INSERT INTO runs(body) VALUES(?)", JSON.stringify(r)).lastInsertRowid);
  const sums = (id, day) => {
    const data = get("SELECT totals FROM scores WHERE run=? AND day=?", id, day)?.totals;
    return data
      ? new Float64Array(
          inflateRawSync(data, { maxOutputLength: width * rules.length * 8 }).buffer.slice(
            0,
            width * rules.length * 8,
          ),
        )
      : zero();
  };
  let cache,
    preview,
    closed = false,
    feed = false,
    busy = false,
    next = 0,
    warning = false;
  function flush(id, day, items) {
    const vector = sums(id, day);
    for (const p of items) {
      combine(vector, p);
      exec(
        "UPDATE decisions SET labels=?,control=? WHERE run=? AND day=? AND at=?",
        pack(p.labels),
        p.control,
        id,
        day,
        p.at,
      );
    }
    exec(
      "INSERT OR REPLACE INTO scores VALUES(?,?,?)",
      id,
      day,
      deflateRawSync(Buffer.from(vector.buffer), { level: 1 }),
    );
    cache = null;
  }
  function finish(now, force = null) {
    const pending = query(
      "SELECT * FROM decisions WHERE labels IS NULL AND (deadline<=? OR run=?) ORDER BY run,day,at",
      now,
      force,
    );
    if (!pending.length) return;
    const groups = new Map();
    for (const row of pending) {
      const key = row.run + ":" + row.day;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    for (const group of groups.values()) {
      const { run, day } = group[0],
        close = dayBounds(day).close;
      const data = query(
        "SELECT * FROM frames WHERE run=? AND day=? AND fetched>? AND fetched<=? ORDER BY fetched",
        run,
        day,
        group[0].at,
        group.at(-1).deadline,
      ).map(readFrame);
      const scored = group.map((p) => ({
        ...p,
        ...score(
          unpack(p.ids),
          data.filter((f) => f.fetched > p.at && f.fetched <= p.deadline),
          p.at,
          close,
        ),
      }));
      tx(() => {
        flush(run, day, scored);
        for (const p of group)
          companion((b) =>
            b.settle(
              run,
              day,
              p.at,
              data.filter((f) => f.fetched > p.at && f.fetched <= p.deadline),
              close,
            ),
          );
      });
    }
  }
  function record(board) {
    if (closed || !feed) return false;
    const run = current(),
      now = clock();
    if (!run || run.archive || !["collecting", "settling"].includes(classify(run, now)))
      return false;
    const day = stockholm(now),
      { open, close } = dayBounds(day);
    const fetched = board?.fetched;
    if (
      !Number.isSafeInteger(fetched) ||
      fetched > now ||
      fetched < Math.max(open, run.from, run.since) ||
      now - fetched >= 45000
    ) {
      return false;
    }
    const last = get("SELECT MAX(fetched) AS t FROM frames WHERE run=? AND day=?", run.id, day)?.t;
    if (last && fetched - last < 45000) return false;
    const rows = project(board);
    if (!rows) {
      warning = true;
      return false;
    }
    const prior = query(
      "SELECT fetched,data FROM frames WHERE run=? AND day=? AND fetched>=? ORDER BY fetched DESC LIMIT 6",
      run.id,
      day,
      run.since,
    );
    let point, frames;
    if (prior.length === 6 && now + maxWindow <= close) {
      frames = prior.reverse().map(readFrame);
      frames.push({ fetched, byBook: new Map(rows.map((r) => [r.book, r])) });
      point = choose(frames);
    }
    const at = clock();
    let committed = false;
    tx(() => {
      exec("INSERT INTO frames VALUES (?,?,?,?)", run.id, day, fetched, pack(rows));
      if (point && at >= now && at - fetched < 45000 && at + maxWindow <= close) {
        exec(
          "INSERT INTO decisions(run,day,at,deadline,distinct_n,ids,picks) VALUES(?,?,?,?,?,?,?)",
          run.id,
          day,
          at,
          at + maxWindow + 20 * minute,
          point.distinct,
          pack(point.ids),
          point.picks,
        );
        companion((b) => b.record(run.id, day, at, frames, point));
        committed = true;
      }
    });
    next = at + 61000;
    warning = false;
    finish(at);
    if (committed && onDecision) {
      // The separate comparison can fail without changing a locked result.
      try {
        const first = frames[0];
        onDecision({
          run: run.id,
          rule: run.rule,
          at,
          day,
          board,
          point,
          first: new Map(point.ids.map(([book]) => [book, { ...first.byBook.get(book) }])),
        });
      } catch {}
    }
    return true;
  }
  async function tick() {
    if (closed || busy) return;
    busy = true;
    try {
      const now = clock();
      finish(now);
      const run = current();
      if (
        !feed ||
        !run ||
        run.archive ||
        !marketList ||
        now < next ||
        !["collecting", "settling"].includes(classify(run, now))
      )
        return;
      next = now + 61000;
      const list = await marketList();
      if (!closed && feed && current()?.id === run.id) {
        record(list);
        // The extra archive must not delay the decision or hold its transaction.
        try {
          onObservation?.(list);
        } catch {}
      }
    } catch {
      warning = true;
    } finally {
      busy = false;
    }
  }
  const timer = auto ? setInterval(tick, 5000) : null;
  timer?.unref();
  function view(args) {
    const req = argsFor(screen, args);
    const now = clock();
    finish(now);
    const runs = query("SELECT * FROM runs ORDER BY id DESC").map(decode);
    const live = runs.find(
      (r) => !r.archive && !["stopped", "finished"].includes(classify(r, now)),
    );
    const list = runs.map((r) => ({
      id: r.id,
      rule: r.rule,
      dates: r.dates,
      state: r.archive ? "archive" : classify(r, now),
    }));
    const base = { runs: list, active: live?.id ?? null, warning, feed, now };
    if (!runs.length) return base;
    const run = req.id ? runs.find((r) => r.id === req.id) : runs[0];
    check(run && (!req.day || run.dates.includes(req.day)), "Provet eller dagen saknas.");
    const id = run.id,
      day = req.day ?? "",
      rid = req.rule ?? run.rule,
      idx = Number(rid.slice(1)) - 1;
    const totals = query(
      "SELECT day,count(*) n,max(fetched) latest FROM frames WHERE run=? GROUP BY day",
      id,
    );
    const steps = query(
      "SELECT day,count(*) n,count(labels) done,sum(distinct_n) choices FROM decisions WHERE run=? GROUP BY day",
      id,
    );
    const key = id + ":" + day;
    if (cache?.key !== key) {
      const combined = zero(),
        daily = new Map();
      for (const row of steps) {
        const vector = sums(id, row.day);
        daily.set(row.day, vector);
        if (!day || row.day === day)
          for (let i = 0; i < vector.length; i++) combined[i] += vector[i];
      }
      const ranking = table(combined);
      cache = { key, daily, combined, ranking };
    }
    const dates = run.dates.map((d) => {
      const f = totals.find((t) => t.day === d),
        p = steps.find((t) => t.day === d);
      const { open, close } = dayBounds(d);
      return {
        day: d,
        open,
        until: close + followUp,
        frames: f?.n ?? 0,
        latest: f?.latest ?? null,
        steps: p?.n ?? 0,
        done: p?.done ?? 0,
        choices: p?.choices ?? 0,
        stats: metrics(cache.daily.get(d) ?? empty, idx),
      };
    });
    const filtered = dates.filter((d) => !day || day === d.day);
    const sum = (k) => filtered.reduce((s, d) => s + d[k], 0);
    const done = sum("done"),
      selected = metrics(cache.combined, idx);
    let comparison;
    if (req.breadth || req.grouped) {
      try {
        comparison = breadth?.report(run, day, idx, sum("steps"), done) ?? null;
      } catch {
        comparison = null;
      }
    }
    const classes = req.grouped && comparison?.classes;
    let ranking = cache.ranking,
      representative = rid;
    if (classes) {
      representative = rules[classes[idx]].id;
      const counts = new Uint16Array(rules.length);
      for (const rep of classes) counts[rep]++;
      const locked = classes[Number(run.rule.slice(1)) - 1];
      ranking = ranking.flatMap((row) => {
        const k = Number(row.id.slice(1)) - 1;
        return counts[k] ? [{ ...row, count: counts[k], locked: locked === k }] : [];
      });
    }
    const place = ranking.findIndex((r) => r.id === representative) + 1;
    const pages = Math.ceil(ranking.length / 10);
    const page = Math.min(
      pages - 1,
      req.page ?? (selected.n || classes ? Math.floor((place - 1) / 10) : 0),
    );
    const recent = query(
      `SELECT at,day,distinct_n,ids,substr(picks,?,2) AS pos,labels,control
      FROM decisions WHERE run=? AND (?='' OR day=?) ORDER BY day DESC,at DESC LIMIT 100`,
      idx * 2 + 1,
      id,
      day,
      day,
    ).map((row) => {
      const i = Buffer.from(row.pos).readUInt16LE(),
        [book, ticker] = unpack(row.ids)[i];
      const move = row.labels ? unpack(row.labels)[i] : null;
      return {
        day: row.day,
        at: row.at,
        book,
        ticker,
        distinct: row.distinct_n,
        pending: !row.labels,
        from: move?.from ?? null,
        to: move?.to ?? null,
        move: move?.moveBps ?? null,
        control: row.control,
        edge: move && row.control != null ? move.moveBps - row.control : null,
      };
    });
    const latest = totals.at(-1)?.latest;
    return {
      ...base,
      run: {
        ...run,
        state: run.archive ? "archive" : classify(run, now),
        dates,
        day,
        latest: latest ?? null,
        frames: sum("frames"),
        steps: sum("steps"),
        done,
        choices: sum("choices"),
        selected,
        breadth: req.breadth ? (comparison?.stats ?? null) : undefined,
        grouped: !!classes,
        representative,
        pages,
        entries: ranking.length,
        ruleInfo: rules[idx],
        rank: selected.n ? place : null,
        matched: ranking.filter((r) => r.n > 0).length,
        covered: ranking.filter((r) => r.n > 0 && r.n === done).length,
        page,
        ranking: ranking.slice(page * 10, page * 10 + 10),
        recent,
      },
    };
  }
  function handle(cmd, args = {}) {
    const now = clock();
    if (cmd === "view") return view(args);
    if (cmd === "feed") {
      feed = argsFor(z.strictObject({ running: z.boolean() }), args).running;
      return { running: feed };
    }
    const last = current();
    const available =
      !last || last.archive || ["stopped", "finished"].includes(classify(last, now));
    if (cmd === "preview") {
      check(available, "Det finns redan ett pågående prov.");
      preview = { ...schedule(args, now), token: randomUUID(), expires: now + 120000 };
      return preview;
    }
    if (cmd === "start") {
      const { token } = argsFor(z.strictObject({ token: z.uuid() }), args);
      check(
        available && preview && preview.token === token && now < preview.expires,
        "Granska provet igen.",
      );
      const { token: _, expires, ...plan } = preview;
      check(
        schedule({ days: plan.dates.length, rule: plan.rule }, now).dates[0] === plan.dates[0],
        "Granska handelsdagarna igen.",
      );
      const id = create({
        ...plan,
        from: Math.max(now, plan.from),
        since: now,
        started: now,
        paused: false,
      });
      preview = null;
      warning = false;
      next = 0;
      return { id };
    }
    check(["pause", "resume", "stop"].includes(cmd), "Okänt val.");
    const { id } = argsFor(z.strictObject({ id: z.int().positive() }), args);
    check(last?.id === id && !available, "Provet är inte aktivt.");
    if (cmd === "pause") last.paused = true;
    if (cmd === "resume" && last.paused) {
      last.paused = false;
      last.since = now;
      next = 0;
    }
    if (cmd === "stop") {
      last.end = now;
      finish(now, id);
    }
    save(last);
    return { id };
  }
  // Trusted local importer only. Never exposed as an IPC or HTTP action.
  function archive({ day, rule, frames, items, report }) {
    check(
      !current() &&
        sessionEnd(day) &&
        rules[Number(rule.slice(1)) - 1]?.id === rule &&
        items.length,
      "Arkivprovet kräver en ny databas.",
    );
    const { open, close } = dayBounds(day);
    return tx(() => {
      const id = create({
        dates: [day],
        rule,
        from: open,
        until: close + followUp,
        version,
        archive: true,
        audit: report.frozen,
        cut: report.rows.find((x) => x.book)?.at ?? null,
      });
      for (const f of frames) {
        const rows = project({ ...f, stale: false });
        check(rows && stockholm(f.fetched) === day, "Fel i arkivunderlaget.");
        exec("INSERT INTO frames VALUES(?,?,?,?)", id, day, f.fetched, pack(rows));
      }
      for (const p of items)
        exec(
          "INSERT INTO decisions(run,day,at,deadline,distinct_n,ids,picks) VALUES(?,?,?,?,?,?,?)",
          id,
          day,
          p.at,
          p.at + maxWindow + 20 * minute,
          p.distinct,
          pack(p.ids),
          p.picks,
        );
      flush(id, day, items);
      return id;
    });
  }
  return {
    handle,
    record,
    tick,
    archive,
    capture(board) {
      try {
        return record(board);
      } catch {
        warning = true;
        return false;
      }
    },
    close() {
      closed = true;
      if (timer) clearInterval(timer);
      recentFrames.clear();
      statements.clear();
      db.close();
    },
  };
}
export { choose, score };
