import { DatabaseSync } from "node:sqlite";
import { stockholm, sessionEnd } from "./public/decision.mjs";
import {
  emptyLearner,
  minuteAt,
  hash,
  version,
  predict,
  scoreMoves,
  evaluate,
  timing,
  sequence,
  sessionNear,
} from "./outlook.mjs";
import { check } from "./simulation.mjs";
import { z } from "zod";

const DAY = 86400000;
const cleanDate = (d) =>
  typeof d === "string" &&
  /^20\d\d-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().slice(0, 10) === d;
const tick = (r) =>
  /^\d{1,15}$/.test(r.book) &&
  typeof r.ticker === "string" &&
  !!r.ticker &&
  typeof r.name === "string" &&
  r.name.length <= 200;
const valid = (r) =>
  tick(r) &&
  Number.isFinite(r.close) &&
  r.close > 0 &&
  Number.isFinite(r.volume) &&
  r.volume > 0 &&
  /^[A-Z]{3}$/.test(r.currency);
const dateSort = (a, b) =>
  a.date.localeCompare(b.date) ||
  a.name.localeCompare(b.name, "sv") ||
  Number(a.book) - Number(b.book);
const reportKey = (date, book) => date + "-" + book;
const issuer = {
  5246: ["2027-01-22", "Investor AB"],
  5247: ["2027-01-22", "Investor AB"],
  5268: ["2027-01-27", "Volvo Group"],
  5269: ["2027-01-27", "Volvo Group"],
};
function readBoard(board, now) {
  if (
    !board ||
    board.stale ||
    !Number.isSafeInteger(board.fetched) ||
    board.fetched > now ||
    now - board.fetched > 90000 ||
    board.rows?.length !== board.expected
  )
    return;
  const x = board.rows.filter((r) => r.venue === "XSTO");
  if (x.length < 100 || new Set(x.map((r) => r.book)).size !== x.length || !x.every(tick)) return;
  return x;
}
function datesBack(d) {
  const a = [];
  for (let i = 0; i < 21 && d; i++) {
    a.unshift(d);
    d = sessionNear(d, -1);
  }
  return a;
}
function totals(block) {
  const moves = {},
    sides = {},
    paired = { total: 0, fixed: 0, adaptive: 0 },
    byEvent = { yes: [0, 0], no: [0, 0] };
  let missing = 0,
    done = 0,
    firsts = 0;
  for (const { result, plan } of block) {
    if (!result) continue;
    done++;
    firsts += result.picks.move.first;
    for (const [k, v] of Object.entries(result.picks)) {
      const a = (moves[k] ??= { n: 0, up: 0, down: 0, missing: 0, hits: 0 });
      a.n += plan.lists[k].length;
      a.up += v.up;
      a.down += v.down;
      a.missing += v.missing;
      a.hits += k === "up" ? v.up : k === "down" ? v.down : v.up + v.down;
    }
    for (const [k, v] of Object.entries(result.side)) {
      const a = (sides[k] ??= { correct: 0, wrong: 0, flat: 0, skip: 0, missing: 0 });
      for (const name of Object.keys(a)) a[name] += v[name];
    }
    for (const b of plan.lists.move) {
      const c = plan.items.find((c) => c.book === b),
        event = c.event ? "yes" : "no";
      if (result.prices[b] === null) {
        missing++;
        continue;
      }
      const sign = Math.sign(result.prices[b]);
      if (sign && c.fixed && c.adaptive) {
        paired.total++;
        paired.fixed += Number(c.fixed === sign);
        paired.adaptive += Number(c.adaptive === sign);
      }
      byEvent[event][0]++;
      if (result.up.includes(b) || result.down.includes(b)) byEvent[event][1]++;
    }
  }
  return { done, missing, moves, sides, firsts, byEvent, paired };
}
const newEvent = z.strictObject({
  book: z.string().regex(/^[1-9]\d{0,14}$/),
  date: z.string().refine(cleanDate),
  kind: z.enum([
    "Rapport",
    "Stämma",
    "X-dag",
    "Emissionsvillkor",
    "Kapitalmarknadsdag",
    "Annat besked",
  ]),
  source: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[^\x00-\x1f\x7f]+$/u),
});
export function lab({ file, clock = Date.now }) {
  const db = new DatabaseSync(file);
  db.exec(`
 PRAGMA busy_timeout=2000;
 CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS daily(d TEXT PRIMARY KEY, at INTEGER, body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS locked(d TEXT PRIMARY KEY, at INTEGER, digest TEXT, body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS settled(d TEXT PRIMARY KEY, at INTEGER, body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS calendar(book TEXT, at INTEGER, d TEXT, previous TEXT, PRIMARY KEY(book,at));
 CREATE TABLE IF NOT EXISTS local_event(id TEXT PRIMARY KEY, at INTEGER, body TEXT NOT NULL, removed INTEGER);
 `);
  const meta = db.prepare("SELECT body FROM meta WHERE k=?"),
    save = db.prepare("INSERT OR REPLACE INTO meta VALUES(?,?)");
  const get = (k, def) => JSON.parse(meta.get(k)?.body ?? "null") ?? def;
  const put = (k, v) => save.run(k, JSON.stringify(v));
  const day = db.prepare("SELECT body FROM daily WHERE d=?");
  const frame = (d) => JSON.parse(day.get(d)?.body ?? "[]");
  const known = (d) => !!db.prepare("SELECT 1 FROM daily WHERE d=?").get(d);
  const lock = db.prepare("SELECT * FROM locked WHERE d=?");
  const score = db.prepare("SELECT * FROM settled WHERE d=?");
  const parseLock = (row) => {
    if (!row) return null;
    const plan = JSON.parse(row.body);
    check(
      row.digest === hash(plan) && row.d === plan.target && row.at === plan.at,
      "En låst prognos har ändrats. Pausar provet.",
    );
    return plan;
  };
  const local = () =>
    db
      .prepare("SELECT * FROM local_event WHERE removed IS NULL ORDER BY at,id")
      .all()
      .map((r) => ({ ...JSON.parse(r.body), id: r.id, at: r.at }));
  function atomic(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      db.exec("COMMIT");
      return r;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  let warning = false,
    latest = null;
  const readControl = () => get("control", { active: false, started: null, schedule: [], version });
  function commitDay(key, rows, now) {
    db.prepare("INSERT INTO daily VALUES(?,?,?)").run(key, now, JSON.stringify(rows));
  }
  // Lokalt startunderlag importeras en gång. Det kan inte skapa prognoser eller poäng i efterhand.
  function prime(history) {
    const now = clock(),
      { settled } = timing(now);
    const dates = Object.keys(history).sort();
    check(
      !readControl().started &&
        !db.prepare("SELECT 1 FROM daily LIMIT 1").get() &&
        dates.length <= 21 &&
        dates.length > 0,
      "Historik finns redan.",
    );
    atomic(() => {
      for (const d of dates) {
        const rows = history[d];
        check(
          cleanDate(d) &&
            d < settled &&
            sessionEnd(d) &&
            rows.length >= 100 &&
            rows.every(valid) &&
            new Set(rows.map((r) => r.book)).size === rows.length,
          "Ogiltig historik.",
        );
        commitDay(
          d,
          rows.map(({ book, name, ticker, currency, close, volume }) => ({
            book,
            name,
            ticker,
            currency,
            close,
            volume,
          })),
          now,
        );
      }
      put("history", { at: now, from: dates[0], to: dates.at(-1), count: dates.length });
    });
  }
  function calendar(rows, at) {
    const before = get("reports", {});
    const after = {};
    const add = db.prepare("INSERT INTO calendar VALUES(?,?,?,?)");
    for (const r of rows) {
      const d = cleanDate(r.report) ? r.report : null;
      const old = before[r.book];
      if (old?.date !== d) add.run(r.book, at, d, old?.date ?? null);
      after[r.book] = {
        book: r.book,
        name: r.name,
        ticker: r.ticker,
        date: d,
        at: old?.date === d ? old.at : at,
      };
    }
    if (hash(before) !== hash(after)) put("reports", after);
  }
  function replay(plan) {
    const dates = datesBack(plan.base);
    const hist = dates.map(frame);
    const prior = hist.at(-1);
    const learner = get("learner", emptyLearner());
    const cutoff = timing(plan.at);
    check(
      cutoff.canLock &&
        cutoff.next === plan.target &&
        cutoff.settled === plan.base &&
        plan.fetched <= plan.at,
      "Fel tidsgräns för prognosen.",
    );
    check(
      plan.snapshot === hash(prior) &&
        plan.inputs === hash(hist) &&
        hash(plan.learner) === hash(learner),
      "Dagsunderlaget har ändrats.",
    );
    // Återskapa även när dagens kalender har reviderats. Händelser kan påverka riktningen men aldrig urvalet.
    const items = new Map(plan.items.map((r) => [r.book, r]));
    const end = prior.map((r) => ({
      ...r,
      report: items.get(r.book)?.report ?? null,
      event: items.get(r.book)?.event ?? null,
    }));
    const test = predict([...hist.slice(0, 20), end], learner);
    check(
      hash(test.lists) === hash(plan.lists) &&
        hash(test.items) === hash(plan.items) &&
        test.eligible === plan.eligible,
      "Prognosen kunde inte återskapas.",
    );
    return prior;
  }
  function processClose(x, at, now, c) {
    const t = timing(at),
      current = timing(now);
    if (!t.canClose || t.settled !== current.settled || !current.canClose) return;
    const d = t.settled,
      target = t.next;
    if (!known(d)) {
      const r = x
        .map(({ book, name, ticker, currency, price, time, volume, report }) => ({
          book,
          name,
          ticker,
          currency,
          close: price,
          volume,
          time,
          report: cleanDate(report) ? report : null,
        }))
        .filter(
          (r) =>
            valid(r) && Number.isSafeInteger(r.time) && r.time <= at && stockholm(r.time) === d,
        )
        .sort((a, b) => Number(a.book) - Number(b.book));
      if (r.length < x.length * 0.9) return;
      commitDay(d, r, at);
    }
    // Ett utfall får bara bedömas mot den bevarade föregående handelsdagen.
    if (c.schedule.includes(d) && !score.get(d)) {
      const plan = parseLock(lock.get(d));
      if (plan && plan.version === version) {
        const prior = replay(plan);
        const result = evaluate(plan, prior, frame(d));
        if (result) {
          result.replayed = true;
          db.prepare("INSERT INTO settled VALUES(?,?,?)").run(d, now, JSON.stringify(result));
          put("learner", result.next);
        }
      }
    }
    if (
      !t.canLock ||
      !current.canLock ||
      lock.get(target) ||
      (c.schedule.length && !c.schedule.includes(target))
    )
      return;
    const dates = datesBack(d);
    if (
      dates.length !== 21 ||
      !known(dates[0]) ||
      !known(dates[15]) ||
      !known(dates[19]) ||
      dates.filter(known).length < 18
    )
      return;
    const hist = dates.map(frame);
    const last = hist[20];
    const manual = local().filter((e) => e.at <= now && e.date > d && e.date <= target);
    const reports = get("reports", {});
    const end = last.map((r) => {
      const report = reports[r.book]?.date;
      return {
        ...r,
        report: report || null,
        event:
          manual.find((e) => e.book === r.book)?.kind ??
          (report > d && report <= target ? "Rapport" : null),
      };
    });
    const result = predict([...hist.slice(0, 20), end], get("learner", emptyLearner()));
    if (result.eligible < Math.ceil(0.8 * x.length)) return;
    if (!c.schedule.length) {
      c.schedule = sequence(target, 60);
      check(c.schedule.length === 60, "Börskalendern behöver uppdateras innan nästa prov.");
      put("control", c);
    }
    const plan = {
      target,
      base: d,
      at: now,
      fetched: at,
      version,
      eligible: result.eligible,
      universe: x.length,
      snapshot: hash(last),
      inputs: hash(hist),
      dates: dates.filter(known),
      ...result,
    };
    db.prepare("INSERT INTO locked VALUES(?,?,?,?)").run(
      target,
      now,
      hash(plan),
      JSON.stringify(plan),
    );
  }
  function accept(board) {
    const now = clock(),
      x = readBoard(board, now);
    if (!x) return false;
    const at = board.fetched;
    const c = readControl();
    if (at <= get("last", 0)) return false;
    atomic(() => {
      calendar(x, at);
      if (
        c.active &&
        c.version === version &&
        (!c.schedule.length || timing(now).settled <= c.schedule.at(-1))
      )
        processClose(x, at, now, c);
      put("last", at);
      db.prepare(
        "DELETE FROM daily WHERE d NOT IN (SELECT d FROM daily ORDER BY d DESC LIMIT 100)",
      ).run();
    });
    latest = board;
    warning = false;
    return true;
  }
  function intraday(last, now, fetched, active) {
    const day = stockholm(now),
      end = sessionEnd(day),
      minute = minuteAt(now);
    if (
      !active ||
      !last ||
      last.target !== day ||
      last.result ||
      !end ||
      minute < 540 ||
      minute >= end
    )
      return null;
    const x = readBoard(latest, now);
    if (
      !x ||
      latest.stale !== false ||
      fetched !== latest.fetched ||
      now - fetched >= 90000 ||
      stockholm(fetched) !== day ||
      minuteAt(fetched) < 540
    )
      return null;
    const prior = replay(last.plan);
    const valid = x
      .filter(
        (r) =>
          Number.isSafeInteger(r.time) &&
          r.time > 0 &&
          r.time <= fetched &&
          stockholm(r.time) === day &&
          Number.isFinite(r.price) &&
          r.price > 0 &&
          Number.isFinite(r.volume) &&
          r.volume > 0,
      )
      .map((r) => ({ ...r, close: r.price }));
    if (valid.length < Math.ceil(0.9 * x.length)) return null;
    const data = scoreMoves(last.plan, prior, valid);
    if (!data) return null;
    const times = new Map(valid.map((r) => [r.book, r.time]));
    const quotes = Object.fromEntries(
      last.plan.items.map(({ book }) => [
        book,
        data.prices[book] === null ? null : times.get(book),
      ]),
    );
    const close = now + (end - minute) * 60000 - (now % 60000);
    return {
      target: day,
      fetched,
      expires: Math.min(fetched + 90000, close),
      universe: x.length,
      measured: data.measured,
      up: data.up,
      down: data.down,
      prices: data.prices,
      quotes,
      picks: data.picks,
    };
  }
  function view(options = {}) {
    const now = clock(),
      t = timing(now),
      c = readControl();
    const reports = Object.values(get("reports", {}));
    const changes = db
      .prepare(
        "SELECT book,d,at,previous FROM calendar WHERE previous IS NOT NULL ORDER BY at DESC,book LIMIT 80",
      )
      .all()
      .filter((e) => e.previous >= stockholm(e.at))
      .map((e) => ({ ...e, name: reports.find((r) => r.book === e.book)?.name ?? e.book }));
    const manual = local();
    const events = reports
      .filter((r) => r.date && r.date >= t.today)
      .map((r) => {
        const verified = issuer[r.book];
        return {
          ...r,
          kind: "Rapport",
          source: "Avanza",
          checked: verified?.[0] === r.date ? verified[1] : null,
          id: reportKey(r.date, r.book),
        };
      })
      .concat(manual.filter((r) => r.date >= t.today).map((r) => ({ ...r, local: true })))
      .sort(dateSort);
    const blocks = c.schedule.map((target) => {
      const row = lock.get(target),
        plan = parseLock(row);
      const scored = score.get(target);
      const result = scored ? JSON.parse(scored.body) : null;
      const expired =
        t.settled > target || (target === t.settled && (!t.canClose || known(target)));
      const missed = t.today > target || (t.today === target && minuteAt(now) >= 535);
      const state = result
        ? "done"
        : plan
          ? expired
            ? "unmeasured"
            : "pending"
          : missed
            ? "missed"
            : "future";
      return { target, state, plan, result, digest: row?.digest, measured: scored?.at };
    });
    const last = blocks.filter((x) => x.plan).at(-1);
    const summary = totals(blocks);
    const lost = blocks.filter((x) => ["missed", "unmeasured"].includes(x.state)).length;
    const complete = summary.done + lost === 60;
    const dates = t.settled ? datesBack(t.settled) : [];
    const have = dates.filter(known);
    const active = c.active && c.version === version && !complete;
    let preliminary = null;
    if (options?.preview === true) {
      try {
        preliminary = intraday(last, now, options.fetched, active);
      } catch {
        // A missing or inconsistent prior must not expose an unchecked result.
        preliminary = null;
      }
    }
    return {
      version,
      active,
      ...(options?.preview === true ? { preliminary } : {}),
      complete,
      changed: c.version !== version,
      started: c.started,
      last: get("last", 0),
      warn: warning,
      calendar: {
        events,
        changes,
        books: reports,
        notDated: reports.filter((r) => !r.date || r.date < t.today).length,
      },
      today: t.today,
      next: t.next,
      settled: t.settled,
      have: have.length,
      seed: get("history", null),
      canLock: t.canLock,
      period: c.schedule.length ? { first: c.schedule[0], end: c.schedule.at(-1) } : null,
      learner: get("learner", emptyLearner()).n,
      current: last ?? null,
      lost,
      summary,
      history: blocks
        .filter((b) => b.state !== "future")
        .reverse()
        .map(({ target, state, plan, result, measured, digest }) => ({
          target,
          state,
          at: plan?.at,
          hits: result ? result.picks.move.up + result.picks.move.down : null,
          measured,
          digest,
        })),
      progress: blocks.filter((b) => b.plan).length,
    };
  }
  function handle(action, args = {}) {
    const now = clock();
    if (action === "view") return view(args);
    if (action === "day") {
      check(cleanDate(args.date), "Okänd börsdag.");
      const row = lock.get(args.date),
        plan = parseLock(row),
        s = score.get(args.date);
      check(plan, "Prognos saknas.");
      return {
        target: args.date,
        digest: row.digest,
        plan,
        result: s ? JSON.parse(s.body) : null,
        measured: s?.at,
      };
    }
    if (action === "toggle") {
      const c = readControl();
      check(
        c.version === version && typeof args.active === "boolean" && !view().complete,
        "Detta prov kan inte ändras.",
      );
      if (c.active === args.active) return view();
      c.active = args.active;
      if (c.active && !c.started) c.started = now;
      atomic(() => {
        put("control", c);
        const x = readBoard(latest, now);
        if (c.active && x) processClose(x, latest.fetched, now, c);
      });
      return view();
    }
    if (action === "add") {
      const v = newEvent.safeParse(args);
      check(v.success, "Kontrollera händelse, källa och datum.");
      const { book, date, kind, source } = v.data,
        stock = get("reports", {})[book];
      check(
        stock && date >= stockholm(now) && date <= stockholm(now + 730 * DAY),
        "Välj ett känt aktieslag och ett datum inom två år.",
      );
      const rows = local();
      const same = rows.find((e) => e.book === book && e.date === date && e.kind === kind);
      if (same) {
        check(same.source === source, "Datumet finns redan. Ta bort posten för att byta källa.");
        return view();
      }
      check(
        rows.filter((e) => e.date >= stockholm(now)).length < 200,
        "För många kommande poster.",
      );
      const body = { book, date, kind, source, name: stock.name, ticker: stock.ticker };
      db.prepare("INSERT OR IGNORE INTO local_event VALUES(?,?,?,NULL)").run(
        hash([body, now]),
        now,
        JSON.stringify(body),
      );
      return view();
    }
    if (action === "remove") {
      check(typeof args.id === "string" && /^[a-f0-9]{64}$/.test(args.id), "Okänt id.");
      db.prepare("UPDATE local_event SET removed=? WHERE id=? AND removed IS NULL").run(
        now,
        args.id,
      );
      return view();
    }
    check(false, "Okänd åtgärd i provet.");
  }
  return {
    handle,
    prime,
    accept,
    record(board) {
      try {
        return accept(board);
      } catch {
        warning = true;
        return false;
      }
    },
    close() {
      db.close();
    },
  };
}
