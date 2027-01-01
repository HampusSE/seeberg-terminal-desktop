import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setup, start, minute } from "./insights-fixture.mjs";
import { compareDays, forwardPanel, checkPanel } from "../experiments/panel-review.mjs";
import { selectPanel, decodePanel, panelSpec } from "../experiments/rule-panel.mjs";
import { dayBounds } from "../day-run.mjs";
const day = "2026-12-30";
function create(t) {
  const dir = mkdtempSync(join(tmpdir(), "st-panel-"));
  const x = setup(dir);
  t.after(() => {
    x.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const p = x.lab.handle("preview", { days: 5, rule: "S05000" });
  x.lab.handle("start", { token: p.token });
  x.lab.handle("feed", { running: true });
  function add(d, count = 16) {
    const shift = dayBounds(d).open - dayBounds(day).open;
    for (let i = 0; i < count; i++) {
      assert.ok(
        x.frame(i, (b) => {
          b.fetched += shift;
          for (const row of b.rows) row.time += shift;
        }),
      );
    }
  }
  return { x, add, dates: p.dates };
}
test("Dagsgruppen väntar på första dagen och använder bara senare dagar i utvärderingen", async (t) => {
  const { x, add, dates } = create(t);
  add(day, 24);
  const first = await x.run("panel", { run: 1 });
  assert.equal(first.state, "learning");
  assert.equal(first.group, undefined);
  x.set(dayBounds(day).close + 25 * minute);
  const ready = await x.run("panel", { run: 1 });
  assert.equal(ready.training, 18);
  assert.equal(ready.days, 0);
  assert.equal(ready.actual, null);
  assert.equal(ready.group.length, 12);
  assert.equal(ready.group[0].rule, "S05000");
  add(dates[1], 20);
  const early = await x.run("panel", { run: 1 });
  assert.deepEqual(early.group, ready.group);
  assert.equal(early.rows[0].n, 14);
  assert.equal(early.days, 0);
  x.restart();
  add(dates[2], 13);
  x.set(dayBounds(dates[2]).close + 25 * minute);
  const before = readFileSync(x.archive);
  const scored = await x.run("panel", { run: 1 });
  assert.deepEqual(readFileSync(x.archive), before);
  assert.deepEqual(scored.group, ready.group);
  assert.equal(scored.n, 21);
  assert.equal(scored.days, 2);
  assert.equal(scored.actual, (scored.rows[0].actual + scored.rows[1].actual) / 2);
  assert.equal(scored.expected, (scored.rows[0].expected + scored.rows[1].expected) / 2);
  for (const d of scored.rows) assert.equal(d.n, d.over + d.under + d.equal);
  assert.equal(x.calls, 0);
  const db = new DatabaseSync(x.archive);
  try {
    db.exec("DELETE FROM scores;UPDATE decisions SET labels=NULL, control=NULL");
  } finally {
    db.close();
  }
  assert.deepEqual(await x.run("panel", { run: 1 }), scored);
  await assert.rejects(x.run("panel", { run: 1, day }), /urval/);
  await assert.rejects(x.run("panel", { run: 1, size: 9 }), /urval/);
});
test("Utebliven första dag ersätts aldrig av en senare handelsdag", async (t) => {
  const { x, add, dates } = create(t);
  add(dates[1]);
  assert.equal(forwardPanel(x.archive, 1, x.clock()).state, "empty");
  assert.equal((await x.run("panel", { run: 1 })).group, undefined);
});
test("Avvikande antal val och ordning stoppar läsningen", async (t) => {
  const { x, add } = create(t);
  add(day);
  x.set(dayBounds(day).close + 25 * minute);
  const db = new DatabaseSync(x.archive);
  try {
    db.exec("UPDATE decisions SET distinct_n=1+distinct_n");
  } finally {
    db.close();
  }
  await assert.rejects(x.run("panel", { run: 1 }), /inte verifieras/);
  assert.throws(() =>
    compareDays(
      [
        { at: 2, row: [0, 1] },
        { at: 1, row: [0, 1] },
      ],
      [{ rule: "S00001" }],
    ),
  );
});
test("Dagens avgränsade urval kontrolleras mot exakt samma tidigare val och tidsgränser", (t) => {
  const { x, add } = create(t);
  add(day, 14);
  const { trainingEnd, version: spec } = panelSpec;
  const db = new DatabaseSync(x.archive, { readOnly: true });
  const rows = db.prepare("SELECT at,picks FROM decisions ORDER BY at").all();
  db.close();
  const anchor = "S05000",
    group = selectPanel(
      rows.map((x) => decodePanel(x.picks)),
      anchor,
      12,
    );
  const recorded = Date.parse(trainingEnd) + 2000;
  const receipt = {
    recorded,
    panel: {
      spec,
      day,
      trainingEnd,
      run: 1,
      training: rows.length,
      first: rows[0].at,
      last: rows.at(-1).at,
      anchor,
      group,
    },
  };
  assert.equal(checkPanel(x.archive, receipt, recorded + 1).n, 0);
  const offset = Date.parse(panelSpec.start) - start - 6 * minute;
  for (let i = 0; i < 16; i++) {
    assert.ok(
      x.frame(i, (b) => {
        b.fetched += offset;
        for (const row of b.rows) row.time += offset;
      }),
    );
  }
  const result = checkPanel(x.archive, receipt, Date.parse(panelSpec.last) + 1);
  assert.equal(result.closed, true);
  assert.equal(result.n, 9);
  assert.equal(result.n, result.over + result.equal + result.under);
  assert.equal(checkPanel(x.archive, receipt, Date.parse(panelSpec.start) + 1).n, 0);
  assert.throws(() =>
    checkPanel(x.archive, { ...receipt, recorded: Date.parse(panelSpec.start) }, x.clock()),
  );
  receipt.panel.group.reverse();
  assert.throws(() => checkPanel(x.archive, receipt, x.clock()));
});
