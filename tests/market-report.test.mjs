import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync, readdirSync, copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setup, start, minute } from "./insights-fixture.mjs";
import { collectReport, renderReport, saveReport } from "../experiments/market-report.mjs";

const key = { run: 1, day: "2026-12-30" };
function fixture(t, n = 50) {
  const dir = mkdtempSync(join(tmpdir(), "st-report-"));
  const app = setup(dir);
  t.after(() => {
    app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  app.begin();
  app.news("Syntetisk känslig rubrik om storaffär");
  for (let i = 0; i <= n; i++) assert.equal(app.frame(i), true);
  const options = { ...key, archive: app.archive, file: app.file, clock: app.clock };
  return { dir, app, options };
}
test("Dagsrapporten stämmer med skrivskyddad kontroll och visar inga rådata", async (t) => {
  const { app, options } = fixture(t);
  const snapshot = () => [app.archive, app.file].map((f) => readFileSync(f));
  const before = snapshot();
  const report = await collectReport(options);
  assert.deepEqual(snapshot(), before);
  assert.equal(report.quality.measured, 19);
  assert.equal(report.audit.afterLock.measured, report.row.all.n);
  assert.equal(report.audit.votes.total, 450000);
  assert.equal(report.row.all.pending, 26);
  assert.equal(report.sample.all.n, 0);
  assert.equal(report.motion, null);
  assert.equal(report.panel, null);
  await assert.rejects(
    collectReport({ ...options, panelReceipt: { panel: { ...key, run: 2 } } }),
    /Regelgruppen/,
  );
  const html = renderReport(report);
  assert.ok(html.startsWith("<!DOCTYPE html>") && html.endsWith("</html>"));
  assert.match(html, /default-src 'none'/);
  assert.match(html, /19 av 19/);
  assert.match(html, /26 beslut väntade/);
  assert.doesNotMatch(
    html,
    /Syntetisk|TEST 1|30002|<script|<iframe|href=| src=|https?:|@import|<form|\.sqlite/i,
  );
  assert.equal(app.calls, 0);
  assert.ok(!JSON.stringify(report).includes("känslig rubrik"));
  assert.ok(!("rows" in report.quality));
});
test("Sparar endast till ett nytt html-namn och lämnar befintlig fil orörd", async (t) => {
  const { options, dir } = fixture(t, 8);
  const target = join(dir, "rapport.html");
  await assert.rejects(saveReport(options, join(dir, "rapport.js")), /html/);
  await saveReport(options, target);
  const original = readFileSync(target);
  await assert.rejects(saveReport(options, target), { code: "EEXIST" });
  assert.deepEqual(readFileSync(target), original);
  assert.equal(existsSync(join(dir, "rapport.js")), false);
});
test("Skrivbordsanropet tar enbart prov och dag, blockerar samtidiga exporter och skriver ingen fil", async (t) => {
  const { app, dir } = fixture(t);
  const before = readdirSync(dir);
  for (const args of [
    { ...key, path: "annat.html" },
    { ...key, html: "x" },
    { ...key, folder: dir },
    { ...key, day: "../" },
    { ...key, run: 0 },
  ]) {
    await assert.rejects(app.run("export", args), /urvalet/);
  }
  const task = app.run("export", key);
  await assert.rejects(app.run("export", key), /redan/);
  const stamp = await task;
  assert.equal(stamp.now, app.clock());
  assert.equal(stamp.day, key.day);
  assert.equal(stamp.run, key.run);
  assert.match(stamp.stamp, /^20261230102000$/);
  assert.equal(stamp.done, 19);
  assert.equal(stamp.pending, 26);
  assert.deepEqual(readdirSync(dir), before);
  assert.ok(stamp.html.includes("S05000"));
  assert.doesNotMatch(stamp.html, /känslig|\.sqlite|<script|TEST 1/i);
  assert.equal(app.calls, 0);
  await assert.rejects(app.run("export", { ...key, run: 2 }), /inte verifieras/);
  assert.deepEqual(await app.run("export", key), stamp);
});
test("Bruten poängtabell hindrar rapport utan att lämna en halv fil", async (t) => {
  const { dir, app, options } = fixture(t, 40);
  const db = new DatabaseSync(app.archive);
  try {
    db.exec("DELETE FROM scores");
  } finally {
    db.close();
  }
  const out = join(dir, "fel.html");
  await assert.rejects(saveReport(options, out), /Dagspoäng/);
  assert.equal(existsSync(out), false);
  await assert.rejects(app.run("export", key), /inte verifieras/);
});
test("Rapporten klarar verkligt kommando och en ny läsning efter sista tidsgräns", async (t) => {
  const { app, dir, options } = fixture(t, 46);
  app.set(start + 540 * minute);
  await app.run("rounds");
  app.lab.handle("view", {});
  const summary = await collectReport(options);
  assert.equal(summary.row.ended, true);
  assert.ok(summary.row.partial);
  assert.equal(summary.row.all.pending, 0);
  assert.doesNotMatch(renderReport(summary), /Håll terminalen öppen/);
  copyFileSync(app.archive, join(dir, "strategies.sqlite"));
  copyFileSync(app.file, join(dir, "insights.sqlite"));
  const path = join(dir, "lokalt.html");
  // Use the fixture clock in the CLI subprocess, independent of the wall clock.
  const cli = () =>
    execFileSync(
      process.execPath,
      [
        "--import",
        "data:text/javascript,Date.now%3D()%3D%3E" + app.clock(),
        "experiments/market-report.mjs",
        key.day,
        "1",
        path,
        dir,
      ],
      { encoding: "utf8", stdio: "pipe" },
    );
  assert.match(cli(), /Skrev lokal rapport/);
  assert.equal(readFileSync(path, "utf8"), renderReport(summary));
  assert.throws(cli, (e) => String(e.stderr).includes("redan"));
});
test("Avstängning stänger rapportläsaren utan att påverka laboratoriets sparade beslut", async (t) => {
  const { app } = fixture(t, 6);
  const p = app.run("export", key);
  app.restart();
  await assert.rejects(p, /inte verifieras/);
  assert.equal((await app.run("quality", key)).total, 1);
});
