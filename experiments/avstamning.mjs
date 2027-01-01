// A read-only audit. No new forecast, settlement or model update.
import { DatabaseSync } from "node:sqlite";
import { check, Problem } from "../engine.mjs";
import { stockholm, sessionEnd } from "../public/decision.mjs";
import { timing, minuteAt, scoreMoves, hash, predict, sessionNear, version } from "../outlook.mjs";
import { stockList } from "../stockholm.mjs";

function readLock(file, day) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("BEGIN");
    const lock = db.prepare("SELECT * FROM locked WHERE d=?").get(day);
    check(lock, "Det finns ingen låst prognos för dagens handel.");
    const p = JSON.parse(lock.body),
      cutoff = timing(p.at);
    check(
      hash(p) === lock.digest &&
        p.target === day &&
        lock.at === p.at &&
        p.version === version &&
        cutoff.next === day &&
        cutoff.settled === p.base &&
        cutoff.canLock &&
        p.fetched <= p.at,
      "Låsningens tid, innehåll eller modellversion stämmer inte.",
    );
    const frame = db.prepare("SELECT body FROM daily WHERE d=?");
    const hist = [];
    for (let i = 0, d = p.base; i < 21; i++, d = sessionNear(d, -1))
      hist.unshift(JSON.parse(frame.get(d)?.body ?? "[]"));
    const prior = hist.at(-1);
    check(
      hash(hist) === p.inputs && hash(prior) === p.snapshot,
      "De sparade dagskurserna har ändrats.",
    );
    const frozen = new Map(p.items.map((item) => [item.book, item]));
    const last = prior.map((row) => ({
      ...row,
      report: frozen.get(row.book)?.report ?? null,
      event: frozen.get(row.book)?.event ?? null,
    }));
    const test = predict([...hist.slice(0, 20), last], p.learner);
    check(
      hash(test.lists) === hash(p.lists) &&
        hash(test.items) === hash(p.items) &&
        test.eligible === p.eligible,
      "Prognosen kunde inte återskapas.",
    );
    return { p, prior };
  } finally {
    db.close();
  }
}

export function preview(file, board, now = Date.now()) {
  const target = stockholm(now);
  check(
    sessionEnd(target) && minuteAt(now) >= 540 && minuteAt(now) < sessionEnd(target),
    "Kör kontrollen under börsdagen.",
  );
  check(
    board?.stale === false &&
      Number.isSafeInteger(board.fetched) &&
      board.fetched <= now &&
      now - board.fetched < 90000 &&
      stockholm(board.fetched) === target &&
      Array.isArray(board.rows) &&
      board.rows.length === board.expected,
    "För gammal eller ofullständig lista.",
  );
  const { p, prior } = readLock(file, target);
  const xsto = board.rows.filter((x) => x.venue === "XSTO");
  check(
    new Set(xsto.map((x) => x.book)).size === xsto.length && xsto.length >= 100,
    "Avvikande antal orderböcker.",
  );
  const valid = xsto
    .filter(
      (r) =>
        Number.isSafeInteger(r.time) &&
        r.time > 0 &&
        r.time <= board.fetched &&
        stockholm(r.time) === target &&
        Number.isFinite(r.volume) &&
        r.volume > 0 &&
        Number.isFinite(r.price) &&
        r.price > 0,
    )
    .map((r) => ({ ...r, close: r.price }));
  check(valid.length >= xsto.length * 0.9, "För få avslut i dagens lista.");
  const scored = scoreMoves(p, prior, valid);
  check(scored, "För få jämförbara kurser för att rangordna upp- och nedgångar.");
  const proposed = p.lists.move.map((book) => {
    const row = valid.find((x) => x.book === book);
    const locked = p.items.find((x) => x.book === book);
    return {
      book,
      name: locked.name,
      direction: locked.fixed,
      changePct: scored.prices[book],
      top: scored.up.indexOf(book) + 1 || null,
      bottom: scored.down.indexOf(book) + 1 || null,
      ageSec: row ? Math.floor((board.fetched - row.time) / 1000) : null,
    };
  });
  const comparable = scored.measured;
  return {
    preliminary: true,
    source: "Avanza · publik lista",
    retrieved: board.fetched,
    target,
    lockedAt: p.at,
    xsto: xsto.length,
    valid: valid.length,
    comparable,
    excluded: xsto.length - comparable,
    prior: prior.length,
    unmatchedPrior: prior.length - comparable,
    proposed,
    top: scored.up,
    bottom: scored.down,
    movement: scored.picks.move,
    baseline: scored.picks.frequent,
    direction: scored.side.fixed,
  };
}

if (import.meta.main) {
  if (process.argv.length !== 3 || process.argv[2] !== "--public-read") {
    console.error("Avstämningen kräver en publik kursläsning. Kör med --public-read.");
    process.exitCode = 1;
  } else {
    try {
      const row = preview(new URL("../state/outlook.sqlite", import.meta.url), await stockList()());
      console.log("Preliminär avstämning med fördröjda uppgifter. Ingen avräkning eller träning.");
      console.log(JSON.stringify(row, null, 2));
    } catch (e) {
      console.error(
        "Ingen avstämning.",
        e instanceof Problem
          ? e.message
          : "Kontrollera dagens låsning, datamapp och marknadskälla.",
      );
      process.exitCode = 1;
    }
  }
}
