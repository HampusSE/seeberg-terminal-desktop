import { evaluateGrid, readFrames } from "./signal-grid.mjs";
import { verify } from "./signal-receipt.mjs";

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
function distribution(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return {
    n: sorted.length,
    median: sorted.length ? (sorted[mid] + sorted[sorted.length - 1 - mid]) / 2 : null,
    min: sorted[0] ?? null,
    max: sorted.at(-1) ?? null,
  };
}

// A sensitivity check on the frozen choice, not another search for a winning rule.
// Preserve the original spacing even when a label is missing.
function subset(decisions) {
  const valid = decisions.filter((r) => r.outcome && r.controlBps !== null);
  const subject = valid.map((r) => r.outcome.moveBps);
  const control = valid.map((r) => r.controlBps);
  const differences = subject.map((v, i) => v - control[i]);
  return {
    n: valid.length,
    missing: decisions.length - valid.length,
    above: differences.filter((v) => v > 0).length,
    tied: differences.filter((v) => v === 0).length,
    below: differences.filter((v) => v < 0).length,
    meanBps: mean(subject),
    controlBps: mean(control),
    excessBps: mean(differences),
  };
}

export function summary(frames, locks) {
  const report = evaluateGrid(frames, { detail: true });
  const { byRule, history, ...general } = report;
  const times = history.filter((h) => h.target !== null && h.phase === "audit").length;
  const complete = byRule.filter((r) => times > 0 && r.audit.n === times);
  const estimates = complete.map((r) => r.audit.excessBps);
  const eligible = history.filter((h) => h.chosen);
  const decisions = report.audit?.decisions.filter((r) => r.target !== null) ?? [];
  const all = subset(decisions);
  const spaced = subset(decisions.filter((r, i) => i % 3 === 0));
  const trades = frames.flatMap((f) =>
    f.rows.filter((r) => r.time !== null).map((r) => (f.fetched - r.time) / 1000),
  );
  const volume = frames.map((f) => f.rows.length);
  const count = (f) => estimates.filter(f).length;
  const breadth = {
    total: byRule.length,
    complete: complete.length,
    incomplete: byRule.length - complete.length,
    above: count((v) => v > 0),
    tied: count((v) => v === 0),
    below: count((v) => v < 0),
    medianBps: distribution(estimates).median,
    uniqueAuditPaths: new Set(
      complete.map((r) =>
        r.path
          .split(",")
          .filter((_, i) => history[i].phase === "audit" && history[i].target !== null)
          .join(","),
      ),
    ).size,
  };
  if (breadth.above + breadth.tied + breadth.below + breadth.incomplete !== byRule.length)
    throw new Error("Varianterna kunde inte stämmas av.");
  return {
    ...general,
    receipts: locks ? verify(locks, frames) : null,
    perSnapshot: distribution(volume),
    ageSeconds: distribution(trades),
    choicesPerSnapshot: distribution(eligible.map((h) => h.chosen)),
    group: { settledAuditRounds: times, ...breadth },
    frozen: { all, spaced },
    timeline: history.map(({ selections, ...s }) => ({
      ...s,
      largestGroup: selections[0]?.[1] ?? 0,
    })),
  };
}

if (import.meta.main) {
  const [file, lockDirectory, ...other] = process.argv.slice(2);
  if (other.length) throw new Error("Ange en JSONL-fil och eventuellt mappen med kvitton.");
  console.log(JSON.stringify(summary(readFrames(file), lockDirectory)));
}
