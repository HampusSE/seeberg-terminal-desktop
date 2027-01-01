import { parentPort, workerData } from "node:worker_threads";
import { collectReport, renderReport } from "./market-report.mjs";
import { forwardPanel } from "./panel-review.mjs";

if (parentPort) {
  const { action, archive, file, day, run, at } = workerData;
  try {
    if (action === "panel") {
      parentPort.postMessage(forwardPanel(archive, run, at ?? Date.now()));
    } else {
      const report = await collectReport({
        archive,
        file,
        day,
        run,
        clock: at == null ? Date.now : () => at,
      });
      const { now, done, pending } = report.quality;
      const stamp = new Date(now)
        .toLocaleString("sv-SE", { timeZone: "Europe/Stockholm", hourCycle: "h23" })
        .replace(/\D/g, "");
      parentPort.postMessage({ day, run, stamp, now, done, pending, html: renderReport(report) });
    }
  } catch {
    // No database error, private path or raw data crosses the worker boundary.
    parentPort.postMessage(null);
  }
}
