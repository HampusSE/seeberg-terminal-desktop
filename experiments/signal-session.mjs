// A bounded, opt-in public observation session. Default CLI mode never contacts Avanza.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { dayBounds } from "../day-run.mjs";
import { stockholm } from "../public/decision.mjs";
import { stockList } from "../stockholm.mjs";
import { evaluateGrid, frame, version } from "./signal-grid.mjs";
import { record, verify } from "./signal-receipt.mjs";

const interval = 60200;
export function plan(start) {
  const { open, close } = dayBounds(stockholm(start));
  const until = Math.min(start + 1800000, close + 300000);
  if (start < open || until - start < 19 * interval)
    throw new Error("Välj ett öppet pass med minst 20 minuter kvar för en separat kontroll.");
  return {
    version,
    start,
    until,
    interval,
    publicOnly: true,
    orders: false,
    researchOnly: true,
    scope: "XSTO",
    maximumSnapshots: Math.ceil((until - start) / interval),
    actions: [
      "Läs den publika Sverigelistan högst en gång per minut.",
      "Spara Stockholm, beslutsunderlag och resultat i en ny lokal mapp.",
    ],
  };
}

function snapshot(board) {
  if (board.stale !== false || board.rows.length !== board.expected)
    throw new Error("Ofullständig hämtning.");
  const rows = board.rows
    .filter((r) => r.venue === "XSTO")
    .map((r) => {
      const { book, ticker, venue, currency, price, time, bid, ask, volume, turnover, day } = r;
      return { book, ticker, venue, currency, price, time, bid, ask, volume, turnover, day };
    });
  const result = {
    fetched: board.fetched,
    source: "avanza-public",
    freshness: "unverified",
    expected: rows.length,
    rows,
  };
  frame(result);
  return result;
}

export async function collect(dir, { clock = Date.now, pause = sleep, list = stockList() } = {}) {
  const session = plan(clock());
  mkdirSync(dir);
  const write = (name, value) =>
    writeFileSync(join(dir, name), JSON.stringify(value) + "\n", { flag: "wx" });
  write("plan.json", session);
  const archive = join(dir, "xsto.jsonl");
  const locks = join(dir, "locks");
  const frames = [];
  let failed = 0,
    consecutive = 0;
  for (let i = 0; i < session.maximumSnapshots; i++) {
    if (i) {
      if (clock() + interval >= session.until) break;
      await pause(interval);
    }
    const before = clock();
    if (before < session.start || before >= session.until) break;
    let data;
    try {
      data = snapshot(await list());
      if (data.fetched < before || data.fetched > clock()) throw new Error("Fel tid.");
    } catch {
      failed++;
      if (++consecutive === 3) break;
      continue;
    }
    if (data.fetched >= session.until || clock() >= session.until) break;
    consecutive = 0;
    appendFileSync(archive, JSON.stringify(data) + "\n", { flag: frames.length ? "a" : "wx" });
    frames.push(data);
    if (frames.length >= 7) record(locks, frames, clock());
  }
  if (!frames.length) throw new Error("Inga observationer kunde sparas.");
  const report = evaluateGrid(frames);
  const confirmation = verify(locks, frames);
  const summary = { ...report, failed, confirmation };
  write("report.json", summary);
  return summary;
}

if (import.meta.main) {
  const [mode, dir, ...extra] = process.argv.slice(2);
  if (!mode || (mode === "--preview" && !dir)) {
    console.log(JSON.stringify(plan(Date.now()), null, 2));
  } else if (mode === "--public-read" && dir && extra.length === 0) {
    const { observations, signals, missing, pending, confirmation } = await collect(dir);
    console.log(JSON.stringify({ observations, signals, missing, pending, confirmation }));
  } else {
    throw new Error("Välj --preview eller --public-read och en ny lokal mapp.");
  }
}
