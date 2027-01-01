// Import a verified, public run once. No user-supplied path can enter the desktop IPC.
import { readFrames, frame, evaluateGrid } from "./signal-grid.mjs";
import { byEventTime } from "./signal-time.mjs";
import { strategyLab, choose, score } from "../strategy-lab.mjs";
import { dayBounds } from "../day-run.mjs";
import { join } from "node:path";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";

export function prepare(dir) {
  const snapshots = readFrames(join(dir, "xsto.jsonl"));
  const later = join(dir, "later.jsonl");
  const extra = existsSync(later) ? readFrames(later) : [];
  const report = byEventTime(snapshots, join(dir, "locks"), extra, { detail: true });
  const grid = evaluateGrid(snapshots, { detail: true });
  const { close } = dayBounds(report.day);
  const frames = snapshots.map(frame);
  const all = frames.concat(
    extra.map((s) => ({
      fetched: s.fetched,
      byBook: new Map(s.rows.map((row) => [row.book, row])),
    })),
  );
  const items = report.rows.map((r) => {
    const point = choose(frames.slice(r.index - 6, r.index + 1));
    const { at } = r;
    const outcome = score(
      point.ids,
      all.filter((f) => f.fetched > at),
      at,
      close,
    );
    assert.equal(outcome.control, r.controlBps);
    for (const [index, rule] of grid.byRule.entries()) {
      assert.equal(
        point.ids[point.picks.readUInt16LE(index * 2)][0],
        rule.path.split(",")[r.index - 6],
      );
    }
    return { ...point, ...outcome, at };
  });
  assert.ok(report.frozen.id && items.length);
  return {
    day: report.day,
    rule: report.frozen.id,
    frames: snapshots.concat(extra),
    items,
    report,
  };
}
export function importDay(file, archive) {
  const lab = strategyLab({ file, auto: false });
  try {
    lab.archive(archive);
    const { run } = lab.handle("view");
    assert.equal(run.steps, archive.items.length);
    assert.equal(run.matched, archive.report.variants.any);
    const ref = archive.report.byRule.find((r) => r.id === archive.rule);
    assert.equal(run.selected.n, ref.n);
    assert.ok(Math.abs((run.selected.edge ?? 0) - (ref.excessBps ?? 0)) < 1e-8);
    return {
      day: archive.day,
      rule: archive.rule,
      verified: archive.report.eventLabels,
      chosen: run.selected,
    };
  } finally {
    lab.close();
  }
}
if (import.meta.main) {
  const [dir, destination] = process.argv.slice(2);
  assert.ok(
    dir && destination && destination.endsWith(".sqlite") && !existsSync(destination),
    "Ange provmapp och ny databas.",
  );
  const archive = prepare(dir);
  importDay(":memory:", archive);
  console.log(importDay(destination, archive));
}
