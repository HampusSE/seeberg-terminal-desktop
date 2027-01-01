// Privat engångsplan för en egen server. Inget konto, ingen AI och inga bankorder.
import { stockholm } from "./public/decision.mjs";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { modules, withPublic } from "./bank-link.mjs";
import { paperPlan, evaluate, replayLedger } from "./day-run.mjs";
import { check, Problem } from "./engine.mjs";

export function service(dir, clock = Date.now) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(resolve(dir, "paper-days.sqlite"));
  db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS jobs (day TEXT PRIMARY KEY,id TEXT UNIQUE,plan TEXT,status TEXT,expires INTEGER,limitAt INTEGER,reason TEXT);
 CREATE TABLE IF NOT EXISTS polls (day TEXT,slot INTEGER,status TEXT,body TEXT,PRIMARY KEY(day,slot));`);
  const get = (day) => db.prepare("SELECT * FROM jobs WHERE day=?").get(day);
  const samples = (day) =>
    db
      .prepare("SELECT body FROM polls WHERE day=? AND status='ok' ORDER BY slot")
      .all(day)
      .map((r) => JSON.parse(r.body));
  const finish = (day, reason) =>
    db
      .prepare("UPDATE jobs SET status='done',reason=? WHERE day=? AND status='active'")
      .run(reason, day);
  function current(day) {
    const row = get(day);
    if (!row) return null;
    const p = JSON.parse(row.plan);
    if (row.status === "active" && clock() >= p.end) finish(day, "time");
    const j = get(day);
    return {
      plan: p,
      status: j.status,
      reason: j.reason,
      polls: db
        .prepare(
          "SELECT status,count(*) AS count FROM polls WHERE day=? GROUP BY status ORDER BY status",
        )
        .all(day),
    };
  }
  function preview(input) {
    const now = clock(),
      plan = paperPlan(input, now);
    const id = randomUUID();
    const changed = db
      .prepare(
        `INSERT INTO jobs(day,id,plan,status,expires,limitAt) VALUES(?,?,?,'preview',?,?)
   ON CONFLICT(day) DO UPDATE SET id=excluded.id,plan=excluded.plan,expires=excluded.expires,limitAt=excluded.limitAt WHERE jobs.status='preview'`,
      )
      .run(plan.day, id, JSON.stringify(plan), now + 120000, plan.end);
    check(changed.changes === 1, "Dagen har redan aktiverats eller stoppats.");
    return { plan, approval: id };
  }
  function arm(id) {
    const now = clock();
    const ok = db
      .prepare(
        "UPDATE jobs SET status='active' WHERE id=? AND status='preview' AND expires>? AND limitAt>?",
      )
      .run(id, now, now);
    check(ok.changes === 1, "Granska ett nytt pass. Tidigare kvitto är förbrukat eller utgånget.");
  }
  function stop(day) {
    check(
      db
        .prepare("UPDATE jobs SET status='stopped' WHERE day=? AND status IN ('preview','active')")
        .run(day).changes === 1,
      "Ingen aktiv plan.",
    );
  }
  async function tick(day, load) {
    const j = current(day),
      now = clock();
    if (j?.status !== "active" || now < j.plan.start || now >= j.plan.end) return "idle";
    const slot = Math.floor((now - j.plan.start) / j.plan.interval);
    // Lås minuten före uppslag. Ett avbrott ger en lucka, aldrig en andra körning i samma minut.
    const key = db
      .prepare("INSERT OR IGNORE INTO polls(day,slot,status) VALUES(?,?,'started')")
      .run(day, slot);
    if (!key.changes) return "duplicate";
    const save = (status, body = null) => {
      db.prepare("UPDATE polls SET status=?,body=? WHERE day=? AND slot=?").run(
        status,
        body,
        day,
        slot,
      );
      return status;
    };
    try {
      const { s, m } = await load(j.plan);
      db.exec("BEGIN IMMEDIATE");
      try {
        if (
          current(day)?.status !== "active" ||
          clock() >= j.plan.start + (slot + 1) * j.plan.interval
        ) {
          save("late");
          db.exec("COMMIT");
          return "late";
        }
        const seen = samples(day),
          x = evaluate(m, j.plan, s, clock(), seen);
        const result = x.skip ? save(x.skip) : save("ok", JSON.stringify(x));
        if (!x.skip && replayLedger(m, j.plan, [...seen, x]).stopped) finish(day, "risk");
        db.exec("COMMIT");
        return result;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    } catch {
      finish(day, "read_failed");
      return save("error");
    }
  }
  return { preview, arm, stop, tick, current, samples, close: () => db.close() };
}

async function main() {
  const [cmd, arg, book, capital] = process.argv.slice(2);
  const day = cmd === "tick" && !arg ? stockholm(Date.now()) : arg;
  check(day, "Ange en handelsdag eller ett aktiveringskvitto.");
  const app = service(process.env.SEEBERG_PAPER_DIR ?? resolve("state", "paper"));
  try {
    if (cmd === "preview") return app.preview({ day, book, capital: Number(capital), duration: 0 });
    if (cmd === "activate") {
      app.arm(day);
      return "Aktiverat. Starta minutkontrollen för dagen.";
    }
    if (cmd === "stop") app.stop(day);
    else if (cmd === "tick")
      return await app.tick(day, async (p) => {
        const m = await modules(process.env.AVANZA_MCP_DIR);
        const s = await withPublic(m, (page) => m.stock.loadOpeningStock(page, p.book));
        return { m, s };
      });
    else check(cmd === "status", "Välj preview, activate, tick, status eller stop.");
    const status = app.current(day);
    check(status, "Ingen dag hittades.");
    const rows = app.samples(day);
    return {
      ...status,
      simulation: rows.length
        ? replayLedger(await modules(process.env.AVANZA_MCP_DIR), status.plan, rows)
        : null,
    };
  } finally {
    app.close();
  }
}
if (import.meta.main)
  main()
    .then((data) => console.log(JSON.stringify(data, null, 2)))
    .catch((e) => {
      console.error(
        e instanceof Problem ? e.message : "Fel i serverprovet. Kontrollera planen och lagringen.",
      );
      process.exitCode = 1;
    });
