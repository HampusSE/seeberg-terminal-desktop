// Local desktop service. No hosted/HTTP route and no access to the bank link.
import { DatabaseSync } from "node:sqlite";
import { Worker } from "node:worker_threads";
import { z } from "zod";
import { check } from "./engine.mjs";
import { timeline } from "./timeline.mjs";
import { contest } from "./contest.mjs";
import { tapeStore } from "./replay.mjs";
import { investments, bookId } from "./investments.mjs";
import { day } from "./pulse.mjs";

const view = z.strictObject({ books: z.array(bookId).max(500).default([]) });
const read = z.strictObject({ book: bookId });
const exportDay = z.strictObject({ run: z.int().positive(), day: z.iso.date() });
const panelRun = z.strictObject({ run: z.int().positive() });
function validate(schema, args) {
  const x = schema.safeParse(args);
  check(x.success, "Kontrollera urvalet.");
  return x.data;
}
export function insights({ file, archive, clock = Date.now, models, session, recap, readSector }) {
  const db = new DatabaseSync(file);
  let board,
    tape,
    reportWorker,
    closed = false,
    warning = false;
  try {
    db.exec(`PRAGMA busy_timeout=1000;
      CREATE TABLE IF NOT EXISTS visit_v1 (id INTEGER PRIMARY KEY CHECK(id=1),last INTEGER, body TEXT);`);
    if (archive) {
      try {
        tape = tapeStore(archive, clock);
      } catch {
        warning = true;
      }
    }
    const started = clock();
    const previous = db.prepare("SELECT * FROM visit_v1 WHERE id=1").get();
    const since = previous && previous.last <= started ? previous.last : null;
    const before = since ? JSON.parse(previous.body) : null;
    const events = timeline({ db, clock, board: () => board });
    const arena = contest({ db, clock, tape, events, models, session });
    const cases = investments({ db, clock, board: () => board, readSector });
    function safe(run) {
      if (closed) return;
      try {
        run();
      } catch {
        warning = true;
      }
    }
    function batch(fn) {
      db.exec("BEGIN IMMEDIATE");
      try {
        fn();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
    function observe(list) {
      if (
        !list ||
        list.stale !== false ||
        !Number.isSafeInteger(list.fetched) ||
        list.fetched > clock() ||
        clock() - list.fetched > 90000 ||
        list.fetched <= (board?.fetched ?? 0) ||
        !Array.isArray(list.rows) ||
        !list.expected ||
        list.rows.length !== list.expected ||
        list.expected > 4000
      )
        return;
      board = list;
      safe(() =>
        batch(() => {
          events.observe(list);
          const snapshot = {
            at: list.fetched,
            rows: list.rows.map(({ book, ticker, price, time, report, companyId }) => ({
              book,
              ticker,
              price,
              time,
              report,
              companyId,
            })),
          };
          db.prepare("INSERT OR REPLACE INTO visit_v1 VALUES(1,?,?)").run(
            clock(),
            JSON.stringify(snapshot),
          );
        }),
      );
      safe(() => arena.settle());
    }
    function overview(args) {
      const { books } = validate(view, args);
      const now = clock(),
        brief = recap?.();
      const last = since ?? brief?.since ?? null;
      const after = last ?? Math.max(0, now - day);
      const mine = books.length ? events.view({ books, since: after, limit: 8 }) : null;
      const global = events.view({ since: after, limit: 10 });
      const selected = new Set(books);
      const prior = before?.rows.filter((r) => selected.has(r.book)) ?? [];
      const study = tape?.status() ?? null;
      const current = db
        .prepare(
          "SELECT count(*) n,count(CASE WHEN due<=? THEN labels END) done FROM rounds_v1 WHERE locked<=? AND run=coalesce(?,(SELECT max(run) FROM rounds_v1))",
        )
        .get(now, now, study?.state === "Arkiv" ? null : (study?.id ?? null));
      const lastModel = db
        .prepare(
          "SELECT day,state,sent,received FROM tries_v1 WHERE sent<=? ORDER BY sent DESC LIMIT 1",
        )
        .get(now);
      return {
        now,
        last,
        started,
        brief,
        warning,
        current,
        lastModel,
        lastPrices: before?.at ?? null,
        prior,
        mine,
        global,
        study,
        cases: cases.overview(),
      };
    }
    async function handle(action, args = {}) {
      check(!closed, "Lokal analys är stängd.");
      if (action === "day") return overview(args);
      if (action === "events") return events.view(args);
      if (action === "company") return cases.latest(validate(read, args).book);
      if (action === "save") return cases.save(args);
      if (action === "rounds") return arena.view(args);
      if (action === "prepare") return arena.prepare(args);
      if (action === "ask") return arena.ask(args);
      if (action === "quality") {
        check(tape, "Inspelningen är inte tillgänglig.");
        return tape.quality(args);
      }
      if (action === "report") {
        check(tape, "Inspelningen är inte tillgänglig.");
        return tape.report(args);
      }
      if (action === "export" || action === "panel") {
        check(tape && !reportWorker, "Rapporten är inte tillgänglig eller skapas redan.");
        const { run, day } = validate(action === "panel" ? panelRun : exportDay, args);
        // The heavy replay runs off the live service's event loop. Only the
        // Windows host chooses a destination or writes the returned document.
        const worker = new Worker(new URL("./experiments/report-task.mjs", import.meta.url), {
          execArgv: [],
          env: {},
          resourceLimits: { maxOldGenerationSizeMb: 256 },
          workerData: { action, archive, file, run, day, at: clock === Date.now ? null : clock() },
        });
        reportWorker = worker;
        const timeout = setTimeout(() => void worker.terminate(), 45000);
        try {
          const result = await new Promise((resolve) => {
            worker.once("error", () => resolve(null));
            worker.once("exit", () => resolve(null));
            worker.once("message", resolve);
          });
          check(
            !closed &&
              result?.run === run &&
              (action === "panel"
                ? ["learning", "empty", "ready"].includes(result.state)
                : result.day === day && result.html?.startsWith("<!DOCTYPE html>")),
            "Rapporten kunde inte verifieras. Uppdatera dagen och försök igen.",
          );
          return result;
        } finally {
          clearTimeout(timeout);
          await worker.terminate();
          reportWorker = undefined;
        }
      }
      if (action === "replay") {
        check(tape, "Inspelningen är inte tillgänglig.");
        return tape.replay(args);
      }
      validate(z.strictObject({}), args);
      if (action === "sectors") return cases.sectors();
      if (action === "map") return cases.refresh();
      if (action === "days") {
        check(tape, "Inspelningen är inte tillgänglig.");
        return tape.days();
      }
      check(false, "Okänd analysvy.");
    }
    return {
      handle,
      observe,
      decision: (item) => safe(() => arena.decide(item)),
      news: (rows) => safe(() => batch(() => rows.forEach(events.story))),
      filings: (cmd, data) => safe(() => batch(() => events.official(cmd, data))),
      evidence: (...args) => safe(() => batch(() => events.evidence(...args))),
      close() {
        if (closed) return;
        if (board) safe(() => db.prepare("UPDATE visit_v1 SET last=? WHERE id=1").run(clock()));
        closed = true;
        if (reportWorker) void reportWorker.terminate();
        arena.close();
        cases.close();
        tape?.close();
        db.close();
      },
    };
  } catch (e) {
    tape?.close();
    db.close();
    throw e;
  }
}
