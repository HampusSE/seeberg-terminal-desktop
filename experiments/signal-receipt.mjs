// Receipt for a single decision time. No data fetching and no change to the terminal.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { evaluateGrid, readFrames } from "./signal-grid.mjs";

const digest = (data) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const receiptName = (dir, i) => join(dir, "snapshot-" + String(i).padStart(3, "0") + ".json");

export function receipt(frames, observed = Date.now()) {
  const latest = frames.at(-1)?.fetched;
  if (!Number.isSafeInteger(observed) || !Number.isSafeInteger(latest) ||
      observed < latest || observed - latest >= 45000 || frames.length < 7)
    throw new Error("Vänta på en ny bild eller sex intervall med historik.");
  const report = evaluateGrid(frames, { detail: true });
  const last = report.history.at(-1);
  const picks = report.byRule.map((r) => [r.id, r.path.split(",").at(-1)]);
  return {
    version: report.version, source: report.source, day: report.day, researchOnly: true,
    index: last.index, fetched: latest, observed, phase: last.phase, universe: last.eligible,
    latestHash: digest(frames.at(-1)), decisionsHash: digest(picks),
    choice: report.fit.choice?.id ?? null,
    counts: last.selections,
  };
}

export function record(dir, frames, time) {
  const r = receipt(frames, time);
  mkdirSync(dir, { recursive: true });
  const file = receiptName(dir, r.index);
  try {
    writeFileSync(file, JSON.stringify(r) + "\n", { flag: "wx" });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const existing = JSON.parse(readFileSync(file, "utf8"));
    if (digest(existing) !== digest({ ...r, observed: existing.observed }))
      throw new Error("En annan observation finns redan för tidpunkten.");
    return existing;
  }
  return r;
}

export function verify(dir, frames) {
  const full = evaluateGrid(frames, { detail: true });
  const absent = [];
  let checked = 0;
  for (const row of full.history) {
    const i = row.index;
    let r;
    try {
      r = JSON.parse(readFileSync(receiptName(dir, i), "utf8"));
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      absent.push(i);
      continue;
    }
    const before = frames.slice(0, i + 1);
    const picks = full.byRule.map((rule) => [rule.id, rule.path.split(",")[i - 6]]);
    if (digest(r) !== digest(receipt(before, r.observed)) ||
        (frames[i + 1] && r.observed >= frames[i + 1].fetched) ||
        digest(picks) !== r.decisionsHash ||
        (full.fit.lockedAt !== null && r.fetched >= full.fit.lockedAt &&
          r.choice !== (full.fit.choice?.id ?? null)))
      throw new Error("Sparat beslut stämmer inte för bild " + i);
    checked++;
  }
  return { checked, absent, total: full.history.length };
}

if (import.meta.main) {
  const [mode, file, dir, ...extra] = process.argv.slice(2);
  if (!["record", "verify"].includes(mode) || !dir || extra.length)
    throw new Error("Ange record eller verify, en JSONL-fil och en separat kvittomapp.");
  const frames = readFrames(file);
  console.log(JSON.stringify(mode === "record" ? record(dir, frames) : verify(dir, frames)));
}
