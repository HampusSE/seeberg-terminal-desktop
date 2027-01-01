import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { lab } from "../outlook-store.mjs";
import { predict, evaluate, sequence, timing, version } from "../outlook.mjs";
import { base, start, at, before, frame, seed, board } from "./outlook-fixture.mjs";
function fixture(t, persistent = false) {
  const dir = persistent ? mkdtempSync(join(tmpdir(), "outlook-test-")) : null;
  const file = dir ? join(dir, "test.sqlite") : ":memory:";
  let now = at(base),
    db;
  function open() {
    db = lab({ file, clock: () => now });
  }
  open();
  t.after(() => {
    db?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  const send = (day, hour = "17:10", custom = (b) => b) => {
    now = at(day, hour);
    return db.accept(custom(board(day, now)));
  };
  const h = (...args) => db.handle(...args),
    view = () => h("view");
  return {
    file,
    send,
    h,
    view,
    prime: () => db.prime(seed()),
    load: () => {
      db.prime(seed());
      send(base);
      return h("toggle", { active: true });
    },
    set: (n) => (now = n),
    accept: (b) => db.accept(b),
    restart: () => {
      db.close();
      open();
    },
  };
}
test("60 kommande handelsdagar med rätt start, halvdag, helger och sommartid", () => {
  const days = sequence(start, 60);
  assert.deepEqual(days.slice(0, 6), [
    start,
    "2026-12-30",
    "2027-01-04",
    "2027-01-05",
    "2027-01-07",
    "2027-01-08",
  ]);
  assert.equal(days.at(-1), "2027-03-25");
  assert.equal(timing(at(start, "07:54")).canLock, true);
  assert.equal(timing(at(start, "07:55")).canLock, false);
  assert.equal(timing(at(start, "08:00")).canClose, false);
  assert.equal(timing(at("2027-01-05", "12:19")).canClose, false);
  assert.equal(timing(at("2027-01-05", "12:20")).next, "2027-01-07");
  assert.equal(timing(at("2027-04-08", "15:49")).canClose, false);
  assert.equal(timing(at("2027-04-08", "15:50")).canLock, true);
});
test("Kalendern är lokal även före aktivering. Endast hela och aktuella listor får ändra den", (t) => {
  const f = fixture(t);
  const b = board(base, at(base));
  assert.equal(f.accept({ ...b, stale: true }), false);
  assert.equal(f.accept({ ...b, expected: 109 }), false);
  assert.equal(f.accept({ ...b, fetched: at(base) + 1 }), false);
  const dup = structuredClone(b);
  dup.rows[0] = dup.rows[1];
  assert.equal(f.accept(dup), false);
  assert.equal(f.view().calendar.books.length, 0);
  assert.equal(f.accept(b), true);
  assert.equal(f.accept(b), false);
  const v = f.view();
  assert.equal(v.active, false);
  assert.equal(v.current, null);
  assert.equal(v.calendar.events.length, 109);
  assert.equal(v.calendar.notDated, 1);
  f.send(base, "17:12", (b) => {
    b.rows[0].report = "2027-02-02";
    b.rows[1].report = "2027-02-30";
    return b;
  });
  assert.equal(f.view().calendar.notDated, 2);
  assert.equal(f.view().calendar.changes.length, 2);
  assert.equal(f.view().calendar.changes[0].previous, "2027-01-22");
  assert.throws(() => f.h("prime", {}));
  assert.throws(() => f.h("order", {}));
});
test("Egen kalenderpost skapas en gång och ändrar aldrig en låst prognos", (t) => {
  const f = fixture(t);
  f.prime();
  f.send(base);
  const focus = predict([...Object.values(seed()), frame(base)]).lists.move[0];
  const item = { book: focus, date: start, kind: "Stämma", source: "Exempelbolagets IR" };
  const a = f.h("add", item).calendar.events.filter((e) => e.local);
  assert.equal(a.length, 1);
  assert.equal(f.h("add", item).calendar.events.filter((e) => e.local).length, 1);
  for (const bad of [
    { book: "9999" },
    { date: "2027-13-05" },
    { kind: "Order" },
    { source: "" },
    { secret: "x" },
  ])
    assert.throws(() => f.h("add", { ...item, ...bad }));
  const v = f.h("toggle", { active: true });
  assert.equal(v.current.plan.items.find((i) => i.book === focus).event, "Stämma");
  f.h("remove", { id: a[0].id });
  f.h("remove", { id: a[0].id });
  f.send(base, "18:00", (b) => {
    b.rows.forEach((s) => (s.report = "2027-02-03"));
    return b;
  });
  assert.deepEqual(f.view().current, v.current);
  assert.equal(f.view().calendar.events.filter((e) => e.local).length, 0);
});
test("Inga prognoser bakåt i tiden. Kurs från en annan dag, intradag eller äldre hämtning stoppas", (t) => {
  const f = fixture(t);
  f.prime();
  f.h("toggle", { active: true });
  f.send(base, "16:49");
  assert.equal(f.view().progress, 0);
  f.send(base, "17:10", (b) => {
    for (const r of b.rows) r.time -= 3 * 86400000;
    return b;
  });
  assert.equal(f.view().progress, 0);
  f.set(at(start, "07:55"));
  f.accept(board(base, at(start, "07:54")));
  assert.equal(f.view().progress, 0);
  f.set(at(start, "08:01"));
  f.accept(board(base, at(start, "08:01")));
  assert.equal(f.view().progress, 0);
  f.send(start);
  assert.equal(f.view().current.target, "2026-12-30");
  assert.throws(() => f.h("day", { date: start }));
});
test("Återstart och dubbla hämtningar ger ett enda facit och ett enda inlärningssteg", (t) => {
  const f = fixture(t, true),
    first = f.load().current;
  f.restart();
  assert.deepEqual(f.view().current, first);
  f.send(start, "12:00");
  assert.equal(f.view().summary.done, 0);
  assert.equal(f.view().learner, 0);
  f.send(start);
  const v = f.view();
  assert.equal(v.learner, 5);
  assert.equal(v.summary.done, 1);
  const outcome = f.h("day", { date: start });
  assert.equal(outcome.digest, first.digest);
  assert.deepEqual(outcome.plan, first.plan);
  assert.equal(outcome.plan.learner.n, 0);
  assert.deepEqual(outcome.result.next, v.current.plan.learner);
  f.restart();
  f.send(start, "17:11", (b) => {
    b.rows[0].price *= 99;
    return b;
  });
  assert.deepEqual(f.h("day", { date: start }), outcome);
  assert.equal(f.view().learner, 5);
  assert.throws(() => f.prime());
});
test("En paus utan slutkurs ger bortfall och ingen påhittad träning", (t) => {
  const f = fixture(t);
  f.load();
  f.h("toggle", { active: false });
  f.send(start);
  f.send("2026-12-30");
  const v = f.h("toggle", { active: true });
  assert.equal(v.lost, 2);
  assert.equal(v.learner, 0);
  assert.equal(v.history.find((x) => x.target === start).state, "unmeasured");
  assert.equal(v.history.find((x) => x.target === "2026-12-30").state, "missed");
  assert.equal(v.summary.done, 0);
});
test("Ändrad morgondag påverkar facit men inte gårdagens frysta val", () => {
  const h = [...Object.values(seed()), frame(base)];
  const p = predict(h),
    future = frame(start),
    key = p.lists.move[0];
  const a = evaluate(p, h.at(-1), future);
  future.find((x) => x.book === key).close *= 20;
  const b = evaluate(p, h.at(-1), future);
  assert.equal(b.up[0], key);
  assert.notEqual(a.prices[key], b.prices[key]);
  assert.deepEqual(p, predict(h));
  assert.ok(p.items.every((x) => x.adaptive === 0));
  const lost = evaluate(
    p,
    h.at(-1),
    future.filter((x) => x.book !== key),
  );
  assert.equal(lost.picks.move.missing, 1);
  assert.equal(lost.prices[key], null);
  assert.equal(lost.next.n, 4);
  assert.equal(evaluate(p, h.at(-1), future.slice(10, 40)), null);
});
test("Lika rang avgörs med lägst orderboks-id och luckor fylls aldrig med framtida pris", () => {
  const hist = [...Object.values(seed()), frame(base)].map((day) =>
    day.map((row) => ({ ...row, close: 10, volume: 200 })).reverse(),
  );
  assert.deepEqual(predict(hist).lists.move, ["1", "2", "3", "4", "5"]);
  hist[19] = [];
  assert.equal(predict(hist).eligible, 0);
  assert.throws(() => predict(hist.slice(1)));
});
test("Hela provet slutar efter dag 60 med oförändrade val och avstämda resultat", (t) => {
  const f = fixture(t),
    a = f.load();
  assert.equal(a.progress, 1);
  assert.equal(a.current.plan.version, version);
  const days = sequence(start, 61);
  for (const d of days.slice(0, 60)) {
    assert.equal(f.send(d), true);
    assert.equal(f.send(d), false);
  }
  const v = f.view();
  assert.equal(v.active, false);
  assert.equal(v.complete, true);
  assert.equal(v.progress, 60);
  assert.equal(v.lost, 0);
  assert.equal(v.summary.done, 60);
  assert.equal(v.learner, 300);
  assert.equal(v.history.length, 60);
  assert.equal(v.summary.moves.move.n, 300);
  assert.ok(v.summary.sides.adaptive.skip >= 20);
  for (const r of Object.values(v.summary.sides))
    assert.equal(
      Object.values(r).reduce((a, b) => a + b),
      300,
    );
  assert.equal(v.summary.byEvent.yes[0] + v.summary.byEvent.no[0] + v.summary.missing, 300);
  assert.ok(v.summary.paired.total <= 300 - v.summary.sides.adaptive.skip);
  assert.deepEqual(f.h("day", { date: start }).plan, a.current.plan);
  assert.throws(() => f.h("toggle", { active: true }));
  f.send(days[60]);
  assert.deepEqual(f.view().summary, v.summary);
});
test("Trasig prognos får inte användas som facit", (t) => {
  const f = fixture(t, true);
  f.load();
  const db = new DatabaseSync(f.file);
  db.exec("UPDATE locked SET body='{}'");
  db.close();
  assert.throws(() => f.send(start), /låst prognos/);
  assert.throws(() => f.view(), /låst prognos/);
});
test("Förändrat underlag eller efterhandsrättelse får inte mata den lärande modellen", (t) => {
  const f = fixture(t, true);
  f.load();
  const db = new DatabaseSync(f.file);
  db.prepare("UPDATE daily SET body='[]' WHERE d=?").run(before()[3]);
  db.close();
  assert.throws(() => f.send(start), /Dagsunderlaget/);
  assert.equal(f.view().learner, 0);
  assert.equal(f.view().summary.done, 0);
});
test("Kalendern kan revideras mellan låsning och facit medan samma modellval kan återskapas", (t) => {
  const f = fixture(t);
  const locked = f.load().current;
  f.send(base, "18:10", (b) => {
    b.rows.forEach((r) => (r.report = "2026-12-29"));
    return b;
  });
  f.send(start);
  const old = f.h("day", { date: start });
  assert.equal(old.result.replayed, true);
  assert.equal(old.digest, locked.digest);
  assert.deepEqual(old.plan, locked.plan);
  assert.equal(f.view().summary.byEvent.yes[0], 0);
});

test("Avstämningen under börsdagen lämnar låsning, utfall och modellvikter orörda", async (t) => {
  const { preview } = await import("../experiments/avstamning.mjs");
  const f = fixture(t, true);
  f.load();
  const now = at(start, "12:00");
  f.set(now);
  const b = board(start, now);
  const before = f.view();
  const view = preview(f.file, b, now);
  assert.deepEqual(f.view(), before);
  assert.equal(view.preliminary, true);
  assert.equal(view.comparable + view.excluded, view.xsto);
  assert.equal(view.comparable + view.unmatchedPrior, view.prior);
  assert.equal(view.comparable, 110);
  assert.deepEqual(
    view.proposed.map((x) => x.book),
    before.current.plan.lists.move,
  );
  assert.equal(
    Object.values(view.direction).reduce((a, b) => a + b),
    5,
  );
  assert.equal(view.top.length, 5);
  assert.equal(view.bottom.length, 5);
  assert.equal("next" in view, false);
  const missing = structuredClone(b);
  missing.rows.find((r) => r.book === view.proposed[0].book).time = now + 1000;
  const partial = preview(f.file, missing, now);
  assert.equal(partial.movement.missing, 1);
  assert.equal(partial.proposed[0].changePct, null);
  assert.equal(partial.proposed[0].ageSec, null);
  assert.equal(partial.excluded, 1);
  assert.equal(partial.unmatchedPrior, 1);
  assert.deepEqual(f.view(), before);
});
test("Avstämningen avvisar otillräcklig täckning, trasig låsning och tid utanför börsdagen", async (t) => {
  const { preview } = await import("../experiments/avstamning.mjs");
  const f = fixture(t, true);
  f.load();
  const now = at(start, "12:00"),
    b = board(start, now);
  const thin = structuredClone(b);
  for (const r of thin.rows.slice(0, 20)) r.volume = 0;
  const dup = structuredClone(b);
  dup.rows[3] = dup.rows[1];
  for (const bad of [
    { ...b, fetched: now - 91000 },
    { ...b, fetched: now + 1 },
    { ...b, stale: true },
    { ...b, expected: 12 },
    thin,
    dup,
  ])
    assert.throws(() => preview(f.file, bad, now));
  assert.throws(() => preview(f.file, b, at(start, "17:31")), /börsdagen/);
  const copy = new DatabaseSync(f.file);
  try {
    copy.prepare("UPDATE locked SET at=at+1 WHERE d=?").run(start);
  } finally {
    copy.close();
  }
  assert.throws(() => preview(f.file, b, now), /Låsningens/);
  assert.throws(() => f.h("view", { preview: true, fetched: now }), /ändrats/);
});

test("Terminalen jämför alla sex urvalen med samma lista helt utan att skriva resultat", async (t) => {
  const { preview } = await import("../experiments/avstamning.mjs");
  const f = fixture(t, true);
  f.load();
  const now = at(start, "12:00");
  f.set(now);
  const b = board(start, now);
  assert.ok(f.accept(b));
  const before = f.view();
  const db = new DatabaseSync(f.file, { readOnly: true });
  const changes = () => db.prepare("PRAGMA data_version").get().data_version;
  try {
    const first = changes();
    const reference = preview(f.file, b, now);
    const result = f.h("view", { preview: true, fetched: now }).preliminary;
    assert.equal(result.fetched, now);
    assert.equal(result.expires, now + 90000);
    assert.equal(result.target, start);
    assert.equal(result.measured, reference.comparable);
    assert.equal(result.universe, reference.xsto);
    assert.deepEqual(result.picks.move, reference.movement);
    assert.deepEqual(result.picks.frequent, reference.baseline);
    assert.deepEqual(result.up, reference.top);
    assert.deepEqual(result.down, reference.bottom);
    assert.equal(Object.keys(result.picks).length, 6);
    assert.deepEqual(Object.keys(result.picks), Object.keys(before.current.plan.lists));
    for (const r of reference.proposed) {
      assert.equal(result.prices[r.book], r.changePct);
      assert.equal(result.quotes[r.book], now - r.ageSec * 1000);
    }
    assert.equal("next" in result, false);
    assert.equal("preliminary" in before, false);
    assert.deepEqual(f.view(), before);
    assert.equal(changes(), first);
    assert.equal(db.prepare("SELECT count(*) AS n FROM settled").get().n, 0);
  } finally {
    db.close();
  }
  f.send(start);
  const scored = f.h("day", { date: start }).result;
  assert.deepEqual(scored.picks.move, preview(f.file, b, now).movement);
  assert.equal(f.view().summary.done, 1);
});

test("Endast rätt lista visas och bara under handeln, högst 90 sekunder", (t) => {
  const f = fixture(t);
  f.load();
  const now = at(start, "12:00");
  const see = (fetched = now) => f.h("view", { preview: true, fetched }).preliminary;
  f.set(now);
  assert.equal(see(), null);
  f.accept(board(start, now));
  assert.equal(see(now + 1), null);
  assert.equal(see(now - 1), null);
  assert.equal(f.h("view", { preview: true }).preliminary, null);
  f.set(now + 89999);
  assert.ok(see());
  f.set(now + 90000);
  assert.equal(see(), null);
  const auction = at(start, "16:29");
  f.set(auction);
  assert.ok(f.accept(board(start, auction)));
  assert.equal(see(auction).expires, at(start, "16:30"));
  f.set(auction + 60000);
  assert.equal(see(auction), null);
});

test("Paus, omstart eller reviderad historik kan inte återanvända en gammal avstämning", (t) => {
  const f = fixture(t, true);
  f.load();
  let now = at(start, "12:00");
  const see = () => f.h("view", { preview: true, fetched: now }).preliminary;
  f.set(now);
  f.accept(board(start, now));
  assert.ok(see());
  f.h("toggle", { active: false });
  assert.equal(see(), null);
  f.h("toggle", { active: true });
  f.restart();
  assert.equal(see(), null);
  now += 1;
  f.set(now);
  f.accept(board(start, now));
  assert.ok(see());
  const db = new DatabaseSync(f.file);
  try {
    db.prepare("UPDATE daily SET body='[]' WHERE d=?").run(before()[3]);
  } finally {
    db.close();
  }
  assert.equal(see(), null);
  assert.equal(f.view().summary.done, 0);
});

test("En saknad jämförelse visas som saknad, en för tunn dag döljs helt", (t) => {
  const f = fixture(t);
  const books = f.load().current.plan.lists.move;
  const now = at(start, "12:00");
  f.set(now);
  const b = board(start, now);
  b.rows.find((r) => r.book === books[0]).time = now + 1;
  b.rows.find((r) => r.book === books[1]).currency = "USD";
  b.rows.find((r) => r.book === books[2]).volume = 0;
  f.accept(b);
  const x = f.h("view", { preview: true, fetched: now }).preliminary;
  assert.equal(x.measured, 107);
  assert.equal(x.picks.move.missing, 3);
  for (const book of books.slice(0, 3)) {
    assert.equal(x.quotes[book], null);
    assert.equal(x.prices[book], null);
  }
  const sparse = board(start, now + 60000);
  f.set(sparse.fetched);
  for (const r of sparse.rows.slice(0, 12)) r.time = at(base);
  f.accept(sparse);
  assert.equal(f.h("view", { preview: true, fetched: sparse.fetched }).preliminary, null);
});

test("Halvdagen slutar klockan 13 även när listan fortfarande är ny", (t) => {
  const f = fixture(t);
  f.load();
  for (const d of [start, "2026-12-30", "2027-01-04"]) f.send(d);
  const d = "2027-01-05",
    fetched = at(d, "11:59");
  f.set(fetched);
  f.accept(board(d, fetched));
  const see = () => f.h("view", { preview: true, fetched }).preliminary;
  assert.equal(see().expires, at(d, "12:00"));
  f.set(fetched + 60000);
  assert.equal(see(), null);
});
