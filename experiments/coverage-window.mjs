// Recompute the fixed window from the lab's own frozen public snapshots.
// Disk receipts are optional secondary evidence, never the source of the choices.
import { join } from "node:path";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { isDeepStrictEqual as equal } from "node:util";
import { tapeStore } from "../replay.mjs";
import { coverageComparison, coverageVersion } from "../coverage-rule.mjs";
import { verifySession } from "./verify-session.mjs";
import preset from "./coverage-window.json" with { type: "json" };
const start = Date.parse(preset.from),
  end = Date.parse(preset.until);
class ReviewError extends Error {}
function verify(ok, note) {
  if (!ok) throw new ReviewError(note);
}

function corroborate(folder, rows, run, now) {
  const paths = new Set(readdirSync(folder).filter((n) => /^s\d+\.json$/.test(n)));
  let maxLag = 0;
  for (const r of rows) {
    const file = "s" + r.at + ".json";
    verify(paths.delete(file), "Kvitto saknas för ett beslut.");
    const path = join(folder, file),
      entry = lstatSync(path);
    verify(entry.isFile() && !entry.isSymbolicLink() && entry.size < 2048, "Okänt kvittoformat.");
    const { recorded, choice } = JSON.parse(readFileSync(path, "utf8"));
    verify(
      Number.isSafeInteger(recorded) && r.at <= recorded && recorded < r.due && recorded <= now,
      "Ett kvitto är för sent eller har okänd tid.",
    );
    verify(
      equal(choice, {
        spec: coverageVersion,
        run,
        at: r.at,
        volume: r.volume.book,
        activity: r.activity.book,
      }),
      "Ett omräknat val avviker från sitt kvitto.",
    );
    maxLag = Math.max(maxLag, recorded - r.at);
  }
  verify(!paths.size, "Det finns kvitton utan motsvarande beslut.");
  return { checked: rows.length, maxLagMs: rows.length ? maxLag : null };
}
export function summarizeWindow(q, receiptDir) {
  verify(
    q.day === preset.day &&
      !q.archive &&
      preset.version === coverageVersion &&
      q.comparison.version === coverageVersion,
    "Välj rätt dag och framåttest.",
  );
  const rows = q.rows.filter((r) => r.at >= start && r.at < end);
  verify(
    rows.every(
      (r) =>
        r.at <= q.now &&
        r.due === r.at + 26 * 60000 &&
        [r.activity, r.volume].every(
          (v) => v.measured === null || (typeof v.measured === "boolean" && q.now >= r.due),
        ) &&
        (r.activity.measured === null) === (r.volume.measured === null) &&
        (r.activity.book !== r.volume.book || r.activity.measured === r.volume.measured),
    ),
    "Ett utfall har fel tid eller ett prispar saknas.",
  );
  const { all, spaced } = coverageComparison(rows);
  const receipts = receiptDir ? corroborate(receiptDir, rows, q.run, q.now) : null;
  const closed = q.now >= end;
  const complete = closed && all.n > 0 && !all.pending;
  return {
    version: preset.version,
    run: q.run,
    day: q.day,
    start,
    end,
    asOf: q.now,
    closed,
    complete,
    first: rows[0]?.at ?? null,
    last: rows.at(-1)?.at ?? null,
    latestDue: rows.at(-1)?.due ?? null,
    listGaps: q.gaps.filter((g) => g.before < end && g.after > start).length,
    receipts,
    all,
    spaced,
  };
}
export async function windowReport({ run, folder = "state", receipts, clock = Date.now }) {
  const day = preset.day,
    archive = join(folder, "strategies.sqlite"),
    file = join(folder, "insights.sqlite");
  const tape = tapeStore(archive, clock);
  try {
    // A new list or a completed result can arrive during an independent audit.
    // Retry just once, without touching or pausing the running program.
    for (let i = 0; i < 2; i++) {
      const q = await tape.quality({ run, day });
      const audit = verifySession({ archive, file, run, day, clock });
      if (q.last !== audit.last || q.done !== audit.settled) continue;
      verify(
        !audit.archive &&
          audit.rule === q.rule &&
          audit.decisions === q.total &&
          audit.afterLock?.measured === q.measured &&
          audit.afterLock.nonOverlapping === q.nonOverlapping &&
          audit.votes.paths === q.diversity.paths,
        "Kontrollräkningen skiljer sig från laboratoriet.",
      );
      return summarizeWindow(q, receipts);
    }
    throw new ReviewError("Nya uppgifter kom under kontrollen. Kör igen.");
  } finally {
    tape.close();
  }
}
if (import.meta.main) {
  const [id, folder, receipts, ...extra] = process.argv.slice(2);
  if (!/^[1-9]\d*$/.test(id) || extra.length) {
    console.error("Använd node experiments/coverage-window.mjs provnummer [datamapp] [kvittomapp]");
    process.exitCode = 2;
  } else
    try {
      console.log(
        JSON.stringify(await windowReport({ run: Number(id), folder, receipts }), null, 2),
      );
    } catch (e) {
      console.error(
        e instanceof ReviewError
          ? e.message
          : "Kontrollera provnummer, lokala filer och tidsstämplar.",
      );
      process.exitCode = 1;
    }
}
