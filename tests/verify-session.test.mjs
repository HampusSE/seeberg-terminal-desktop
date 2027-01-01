import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setup, minute } from "./insights-fixture.mjs";
import { verifySession } from "../experiments/verify-session.mjs";
import { idFor } from "../pulse.mjs";

function create(t, n = 7) {
  const dir = mkdtempSync(join(tmpdir(), "st-verify-"));
  const app = setup(dir);
  t.after(() => {
    app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const run = app.begin();
  app.news("En syntetisk testnyhet");
  for (let i = 0; i < n; i++) assert.ok(app.frame(i));
  const audit = (args = {}) =>
    verifySession({
      run,
      day: "2026-12-30",
      file: app.file,
      archive: app.archive,
      clock: app.clock,
      ...args,
    });
  return { app, audit, dir };
}
function change(name, run) {
  const db = new DatabaseSync(name);
  try {
    run(db);
  } finally {
    db.close();
  }
}
test("Dagskontrollen lämnar båda filerna orörda och skiljer väntande val från utfall", (t) => {
  const { audit, app, dir } = create(t);
  const bytes = () => [app.archive, app.file].map((path) => readFileSync(path));
  const before = bytes(),
    x = audit();
  assert.deepEqual(bytes(), before);
  assert.equal(x.decisions, 1);
  assert.equal(x.votes.total, 10000);
  assert.equal(x.votes.pending, 10000);
  assert.equal(x.votes.measured + x.votes.missing, 0);
  assert.equal(x.votes.paths, x.distinct.choices);
  assert.equal(x.comparison.pending, 1);
  assert.deepEqual(x.comparison.models, {});
  assert.equal(x.comparison.attempts, 0);
  assert.equal(app.calls, 0);
  assert.doesNotMatch(JSON.stringify(x), /syntetisk|TEST 1|A01/);
  const absent = join(dir, "missing.sqlite");
  assert.throws(() => audit({ archive: absent }));
  assert.equal(existsSync(absent), false);
  assert.throws(() => audit({ day: "2027-01-04" }), /utanför provet/);
  assert.throws(() => audit({ run: 5 }), /Okänt prov/);
});
test("Kontrollen räknar alla 10 000 regler, överlapp, avbrott och en provfråga utan nätverk", async (t) => {
  const { audit, app } = create(t);
  const { uid } = await app.run("prepare", { model: "test", id: 1 });
  await app.run("ask", { uid });
  for (let i = 7; i <= 42; i++) if (i !== 10) app.frame(i);
  const x = audit();
  assert.equal(x.gaps, 1);
  assert.equal(x.frames, 42);
  assert.equal(x.settled + x.pending, x.decisions);
  assert.equal(x.votes.total, 10000 * x.decisions);
  assert.equal(x.votes.total, x.votes.pending + x.votes.missing + x.votes.measured);
  assert.ok(x.votes.measured > 0 && x.votes.paths <= 10000 && x.votes.pathTable);
  assert.equal(x.afterLock.decisions, x.decisions);
  assert.equal(x.afterLock.measured, x.locked.measured);
  assert.ok(x.afterLock.nonOverlapping > 0 && x.afterLock.nonOverlapping < x.afterLock.measured);
  assert.equal(x.comparison.attempts, 1);
  assert.equal(x.comparison.settled, 1);
  assert.equal(x.comparison.pending, 1);
  assert.equal(x.comparison.measured, 6);
  assert.equal(x.comparison.models.ai.measured, 1);
  assert.equal(x.comparison.models.locked.againstLock, 0);
  assert.equal(app.calls, 1);
  change(app.file, (db) => db.exec("UPDATE tries_v1 SET received=sent+180000"));
  assert.throws(audit, /svarstid/);
});
test("Första och andra avslut kan saknas eller komma för sent. Varje aktieslag räknas en gång", (t) => {
  const { audit, app } = create(t);
  for (let i = 7; i <= 37; i++)
    app.frame(i, ({ rows, fetched }) => {
      if (i >= 25) rows[0].time = null;
      if (i === 25) rows[1].time -= minute;
      if (i >= 26) rows[2].time = fetched - (i - 10) * minute;
      if (i === 28 || i === 29) rows[3].time = fetched - (i - 12) * minute;
    });
  const c = audit().comparison;
  assert.equal(c.settled, 1);
  assert.equal(c.measured, 2);
  assert.equal(c.missing, 4);
  assert.deepEqual(c.reasons, { noFirst: 1, lateFirst: 1, noSecond: 1, lateSecond: 1 });
  assert.equal(c.models.volume.missing, 1);
  assert.equal(c.models.trend.measured, 1);
  assert.equal(Object.keys(c.models).length, 7);
  for (const item of Object.values(c.models)) {
    assert.equal(item.measured + item.missing + item.abstained, c.settled);
    assert.ok(item.againstLock <= item.measured);
  }
});
test("Ett saknat utfall räknas aldrig som oförändrad kurs", (t) => {
  const { audit, app } = create(t);
  app.frame(37);
  const x = audit();
  assert.equal(x.votes.missing, 10000);
  assert.equal(x.votes.measured, 0);
  assert.equal(x.locked.missing, 1);
  assert.equal(x.comparison.missing, 6);
  assert.equal(x.comparison.measured, 0);
});
test("En stoppad studie kan vara avgjord i förtid utan att ett pris hittades", (t) => {
  const { audit, app } = create(t);
  app.lab.handle("stop", { id: 1 });
  const x = audit();
  assert.equal(x.pending, 0);
  assert.equal(x.locked.missing, 1);
  assert.equal(x.comparison.pending, 1);
});
test("Ändrade val, dagspoäng, grupper och framtida avslut upptäcks", (t) => {
  const { audit, app } = create(t, 37);
  assert.equal(audit().settled, 5);
  const replace = (sql, write, bad, err) => {
    change(app.archive, (db) => {
      const value = db.prepare(sql).get().x;
      const update = db.prepare(write);
      update.run(bad(value));
      assert.throws(audit, err);
      update.run(value);
    });
  };
  replace(
    "SELECT picks x FROM decisions ORDER BY at LIMIT 1",
    "UPDATE decisions SET picks=? WHERE at=(SELECT min(at) FROM decisions)",
    (x) => Buffer.alloc(x.length),
    /Låsta val/,
  );
  replace(
    "SELECT classes x FROM paths_v1",
    "UPDATE paths_v1 SET classes=?",
    (x) => Buffer.alloc(x.length, 255),
    /Grupperade/,
  );
  replace(
    "SELECT totals x FROM scores",
    "UPDATE scores SET totals=?",
    (x) => deflateRawSync(Buffer.alloc(inflateRawSync(x).length)),
    /Poängtabellen/,
  );
  replace(
    "SELECT labels x FROM decisions ORDER BY at LIMIT 1",
    "UPDATE decisions SET labels=? WHERE at=(SELECT min(at) FROM decisions)",
    () => deflateRawSync("[]"),
    /utfall/,
  );
  replace(
    "SELECT data x FROM frames ORDER BY fetched LIMIT 1",
    "UPDATE frames SET data=? WHERE fetched=(SELECT min(fetched) FROM frames)",
    (x) => {
      const rows = JSON.parse(inflateRawSync(x));
      rows[0].time = app.clock() + minute;
      return deflateRawSync(JSON.stringify(rows));
    },
    /avslutstid/,
  );
});
test("Ändrat modellkvitto eller utfall kan inte redovisas som en verifierad omgång", (t) => {
  const { audit, app } = create(t, 38);
  change(app.file, (db) => {
    db.exec("UPDATE rounds_v1 SET labels='{}' WHERE id=1");
    assert.throws(audit, /Modellutfallen/);
    db.exec("UPDATE rounds_v1 SET receipt='x' WHERE id=1");
    assert.throws(audit, /Modellkvittot/);
  });
});
test("Kontrollen räknar själv om alla lokala modellval även om ett nytt kvitto har skapats", (t) => {
  const { audit, app } = create(t, 38);
  change(app.file, (db) => {
    const r = db.prepare("SELECT * FROM rounds_v1 WHERE id=1").get();
    const replace = (mutate) => {
      const x = JSON.parse(r.body);
      mutate(x);
      const body = JSON.stringify(x);
      const receipt = idFor(r.run, r.day, r.slot, r.locked, r.anchor, body);
      db.prepare("UPDATE rounds_v1 SET body=?,receipt=? WHERE id=1").run(body, receipt);
    };
    for (const key of ["volume", "trend", "fund", "event", "reverse", "risk", "locked"]) {
      replace((x) => (x.picks[key] = x.picks[key] === "A01" ? "A02" : "A01"));
      assert.throws(audit, /modellval/i);
    }
    replace((x) => (x.items[0].six += 1));
    assert.throws(audit, /kurshistorik/);
    replace((x) => (x.newsCoverage.eligible = 0));
    assert.throws(audit, /Nyhetsunderlag/);
    replace((x) => delete x.newsCoverage);
    assert.equal(audit().comparison.rounds, 2);
  });
});
