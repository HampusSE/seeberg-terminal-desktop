import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { strategyLab, schedule } from "../strategy-lab.mjs";
import { refine } from "../lab-breadth.mjs";
import { dayBounds } from "../day-run.mjs";
import { frame, signalPicks, signalUniverse } from "../experiments/signal-grid.mjs";

const minute = 60000,
  open = Date.parse("2026-12-30T09:00:00+01:00");
const settings = { days: 20, rule: "S05000" };
function board(i, base = open) {
  const fetched = base + i * minute;
  return {
    stale: false,
    expected: 3,
    fetched,
    rows: ["3", "2", "1"].map((book, j) => {
      const price = 100 + ((j - 1) * i) / 100;
      return {
        book,
        ticker: "TEST " + book,
        venue: "XSTO",
        currency: "SEK",
        time: fetched - 915000,
        price,
        turnover: 3000000 + i * (j + 1) * 2000,
        day: j,
        bid: price - 0.05,
        ask: price + 0.05,
      };
    }),
  };
}
function fixture(t, opts = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "seeberg-lab-"));
  const c = { now: open, all: [] };
  const build = () =>
    strategyLab({ file: join(tmp, "test.sqlite"), clock: () => c.now, auto: false, ...opts });
  let lab = build();
  const call = (cmd, args = {}) => lab.handle(cmd, args);
  const feed = (running) => call("feed", { running });
  const start = (args = settings) => {
    const plan = call("preview", args);
    return call("start", { token: plan.token }).id;
  };
  function add(i, modify = () => {}, base = open) {
    const data = board(i, base);
    modify(data);
    c.now = data.fetched + 100;
    return lab.record(data);
  }
  t.after(() => {
    lab.close();
    rmSync(tmp, { recursive: true, force: true });
  });
  return {
    c,
    call,
    start,
    feed,
    add,
    tick: () => lab.tick(),
    restart() {
      lab.close();
      lab = build();
    },
  };
}
test("Planen tar hänsyn till årets sista handelsdag, helgdagar, halvdagar och sluttid", () => {
  const now = Date.parse("2026-12-29T22:00:00+01:00");
  const p = schedule(settings, now);
  assert.deepEqual(p.dates.slice(0, 4), ["2026-12-30", "2027-01-04", "2027-01-05", "2027-01-07"]);
  assert.equal(p.dates.length, 20);
  assert.equal(p.from, open);
  const shorter = schedule({ ...settings, days: 1 }, Date.parse("2027-01-05T07:00:00+01:00"));
  assert.equal(shorter.until, Date.parse("2027-01-05T13:20:00+01:00"));
  assert.throws(() => schedule({ ...settings, days: 2 }, now));
  assert.throws(() => schedule({ ...settings, rule: "S10001" }, now));
  assert.throws(() => schedule({ ...settings, rule: "S00000" }, now));
  assert.throws(() => schedule({ ...settings, url: "bank" }, now));
});
test("Förhandsvisning gör ingen hämtning och gamla eller återanvända godkännanden avvisas", async (t) => {
  let hits = 0;
  const { call, feed, tick, c } = fixture(t, {
    marketList: async () => {
      hits++;
      return board(0);
    },
  });
  const plan = call("preview", settings);
  feed(true);
  await tick();
  assert.equal(hits, 0);
  assert.equal(call("view").runs.length, 0);
  c.now += 120000;
  assert.throws(() => call("start", { token: plan.token }));
  const p = call("preview", settings);
  assert.throws(() => call("start", { token: p.token, rule: "S00050" }));
  call("start", { token: p.token });
  assert.throws(() => call("start", { token: p.token }));
  assert.throws(() => call("preview", settings));
  assert.throws(() => call("archive", {}));
  assert.throws(() => call("view", { book: "10" }));
  assert.throws(() => call("view", { page: -1 }));
  assert.throws(() => call("view", { day: "2026-12-29" }));
});
test("Endast godkända listbilder används, samma bild räknas en gång, luckor bryter historiken", (t) => {
  const { call, add, start, feed, c } = fixture(t);
  start();
  assert.equal(add(0), false);
  feed(true);
  assert.equal(add(0), true);
  assert.equal(add(0), false);
  assert.equal(
    add(1, (b) => {
      b.stale = true;
    }),
    false,
  );
  assert.equal(
    add(1, (b) => {
      b.expected = 10;
    }),
    false,
  );
  assert.equal(
    add(1, (b) => {
      b.rows[1].book = "3";
    }),
    false,
  );
  for (let i = 2; i <= 7; i++) add(i);
  assert.equal(call("view").run.steps, 0);
  add(8);
  const r = call("view").run;
  assert.equal(r.steps, 1);
  assert.equal(r.done, 0);
  assert.equal(r.selected.move, null);
  assert.equal(r.recent[0].pending, true);
  c.now += 30 * minute;
  const absent = call("view").run;
  assert.equal(absent.done, 1);
  assert.equal(absent.selected.n, 0);
  assert.equal(absent.recent[0].pending, false);
  assert.equal(absent.recent[0].move, null);
});
test("Beslut överlever omstart och mäts mot senare avslut, utan nya profiler eller framtidsläckage", (t) => {
  const { call, start, add, c, feed, restart } = fixture(t);
  start();
  feed(true);
  for (let i = 0; i < 7; ++i) add(i);
  const fresh = call("view").run;
  const choices = signalPicks(
    signalUniverse(
      Array.from({ length: 7 }, (_, i) =>
        frame({ ...board(i), source: "avanza-public", freshness: "unverified" }),
      ),
      6,
    ),
  );
  assert.equal(fresh.recent[0].book, choices[4999]);
  assert.equal(fresh.selected.id, settings.rule);
  assert.equal(call("view", { rule: "S10000" }).run.recent[0].book, choices[9999]);
  restart();
  feed(true);
  for (let i = 7; i <= 32; i++) add(i);
  const v = call("view").run;
  assert.equal(v.rule, settings.rule);
  assert.equal(v.steps, 27);
  assert.equal(v.done, 1);
  assert.equal(v.covered, 10000);
  assert.equal(v.selected.n, 1);
  const one = call("view", { day: "2026-12-30" }).run;
  assert.equal(one.frames, 33);
  assert.equal(one.steps, 27);
  assert.equal(one.done, 1);
  assert.equal(one.selected.n, 1);
  const empty = call("view", { day: "2027-01-04" }).run;
  assert.equal(empty.selected.n, 0);
  assert.equal(empty.done, 0);
  assert.equal(empty.frames, 0);
  const first = v.recent.at(-1);
  assert.equal(first.book, choices[4999]);
  assert.ok(first.from > first.at && first.to - first.from >= 180000);
  assert.ok(Number.isFinite(first.control));
  assert.equal(v.selected.edge, first.edge);
  const alt = call("view", { page: 0, rule: "S00001" }).run;
  assert.equal(alt.rule, settings.rule);
  assert.equal(alt.selected.id, "S00001");
  assert.equal(alt.ranking.length, 10);
  assert.ok(alt.ranking[0].edge >= alt.ranking[9].edge);
  restart();
  assert.deepEqual(call("view").run.selected, v.selected);
  c.now += 3600000;
  assert.equal(call("view").run.done, v.steps);
});
test("Paus avbryter insamlingen och återupptagning kräver ny historik. Stopp låser tidigare resultat", (t) => {
  const { call, start, feed, add, c } = fixture(t);
  const id = start();
  feed(true);
  for (let i = 0; i < 7; i++) add(i);
  call("pause", { id });
  assert.equal(add(7), false);
  call("resume", { id });
  for (let i = 8; i < 14; i++) add(i);
  assert.equal(call("view").run.steps, 1);
  add(14);
  assert.equal(call("view").run.steps, 2);
  call("stop", { id });
  assert.equal(add(15), false);
  assert.equal(call("view").run.state, "stopped");
  assert.equal(call("view").run.done, 2);
  assert.throws(() => call("resume", { id }));
  c.now += minute;
  const next = start();
  assert.notEqual(id, next);
  assert.equal(call("view").run.steps, 0);
  assert.equal(call("view", { id }).run.steps, 2);
  assert.throws(() => call("pause", { id }));
});
test("Den delade hämtningen arbetar bara med öppet flöde och aktiverat prov", async (t) => {
  let hits = 0,
    release;
  const { call, start, feed, tick, c } = fixture(t, {
    marketList: () => {
      hits++;
      return new Promise((r) => (release = r));
    },
  });
  start({ days: 1, rule: "S05000" });
  await tick();
  assert.equal(hits, 0);
  feed(true);
  const read = tick();
  await tick();
  assert.equal(hits, 1);
  feed(false);
  release(board(0));
  await read;
  assert.equal(call("view").run.frames, 0);
  feed(true);
  c.now += 61000;
  const reading = tick();
  release(board(1));
  await reading;
  assert.equal(call("view").run.frames, 1);
  await tick();
  assert.equal(hits, 2);
  c.now = dayBounds("2026-12-30").close + 25 * minute;
  await tick();
  assert.equal(hits, 2);
  assert.equal(call("view").run.state, "finished");
});
test("Välj bara aktier när en full mätperiod ryms före auktionen", (t) => {
  const { call, start, add, feed } = fixture(t);
  start();
  feed(true);
  const { close } = dayBounds("2026-12-30");
  const base = close - 13 * minute;
  for (let i = 0; i < 18; i++) add(i, () => {}, base);
  const v = call("view").run;
  assert.equal(v.steps, 1);
  assert.equal(v.state, "settling");
  assert.equal(v.frames, 18);
});
test("Breddprovet räknar varje aktie en gång och håller nya val skilda från huvudprovet", (t) => {
  const f = fixture(t),
    g = fixture(t);
  for (const x of [f, g]) {
    x.start();
    x.feed(true);
  }
  const extend = (i) => (b) => {
    for (const [book, base, slope] of [
      ["5", 300, 1],
      ["4", 300, 1],
      ["6", 300, -1],
      ["7", 350, 1],
      ["8", 350, -1],
      ["9", 290, 0],
    ]) {
      const slow = +book >= 7,
        observed = slow ? i - (i % 2 === 0 && i !== 0 ? 1 : 0) : i;
      const price = base + (observed * slope) / 10;
      b.rows.push({
        ...b.rows[0],
        book,
        ticker: "TEST " + book,
        price,
        bid: price - 0.02,
        ask: price + 0.02,
        time: b.fetched - 915000 - (i - observed) * minute,
      });
    }
    b.expected = b.rows.length;
  };
  for (let i = 0; i < 7; i++) {
    f.add(i, extend(i));
    g.add(i);
  }
  const report = (q = {}) => f.call("view", { breadth: true, ...q }).run.breadth;
  const b = report();
  assert.equal(b.complete, true);
  assert.equal(b.decisions, 1);
  assert.equal(b.distinct, b.groups[0].total);
  assert.equal(b.groups[0].total + b.groups[1].total, 3);
  assert.deepEqual(
    b.groups.slice(2).map((x) => x.total),
    [3, 3],
  );
  assert.ok(b.groups.every((x) => x.measured === 0 && x.settled === 0));
  const chosen = b.lanes.filter((l) => l.last).map((x) => x.last.book);
  assert.deepEqual(
    b.lanes.slice(2).map((x) => x.last.book),
    ["4", "6", "7", "8"],
  );
  assert.equal(new Set(chosen).size, chosen.length);
  assert.equal(report({ day: "2027-01-04" }).distinct, null);
  f.restart();
  f.feed(true);
  assert.deepEqual(report(), b);
  for (let i = 7; i <= 32; i++) {
    f.add(i, extend(i));
    g.add(i);
  }
  const v = report();
  assert.equal(v.complete, true);
  assert.equal(v.done, 1);
  assert.deepEqual(
    v.groups.map((x) => x.settled),
    b.groups.map((x) => x.total),
  );
  assert.equal(v.groups[2].measured, 3);
  assert.equal(v.lanes[2].paired, 1);
  assert.equal(v.lanes[3].paired, 1);
  assert.ok(v.lanes[2].excess > 0 && v.lanes[3].excess < 0);
  assert.ok(v.distinct >= b.distinct && v.identical <= b.identical);
  assert.deepEqual(f.call("view").run, g.call("view").run);
  assert.deepEqual(v, report());
  f.restart();
  assert.deepEqual(v, report());
});
test("Hela valserier jämförs exakt över två dagar och ett avslutat prov ändras inte", (t) => {
  const f = fixture(t);
  const id = f.start();
  f.feed(true);
  const dates = [open, Date.parse("2027-01-04T09:00:00+01:00")];
  const series = Array(10000).fill("");
  for (const [day, start] of dates.entries()) {
    const frames = [];
    for (let i = 0; i < 10; i++)
      f.add(
        i,
        (b) => {
          if (day === 1)
            b.rows.forEach((v, j) => {
              v.day = (i + j) % 3;
              v.turnover += i * (3 - j) * 3000;
            });
          frames.push({ fetched: b.fetched, byBook: new Map(b.rows.map((x) => [x.book, x])) });
          if (i >= 6)
            signalPicks(signalUniverse(frames, i)).forEach((v, k) => (series[k] += v + ","));
        },
        start,
      );
  }
  f.call("stop", { id });
  const run = f.call("view", { breadth: true }).run;
  assert.equal(run.breadth.distinct, new Set(series).size);
  const grouped = f.call("view", { grouped: true, rule: "S05000", page: 999 }).run;
  assert.equal(grouped.entries, new Set(series).size);
  assert.equal(grouped.page, grouped.pages - 1);
  assert.equal(
    grouped.representative,
    "S" + String(series.indexOf(series[4999]) + 1).padStart(5, "0"),
  );
  const rows = [];
  for (let page = 0; page < grouped.pages; page++)
    rows.push(...f.call("view", { grouped: true, page }).run.ranking);
  assert.equal(
    rows.reduce((n, r) => n + r.count, 0),
    10000,
  );
  assert.equal(rows.filter((x) => x.locked).length, 1);
  for (const row of rows) {
    const idx = +row.id.slice(1) - 1;
    assert.equal(series.indexOf(series[idx]), idx);
    assert.equal(row.count, series.filter((x) => x === series[idx]).length);
  }
  assert.equal(f.call("view", { grouped: false }).run.entries, 10000);
  assert.equal(run.breadth.identical, series.filter((x) => x === series[4999]).length);
  assert.equal(run.breadth.done, 8);
  assert.equal(f.call("view", { day: "2027-01-04", breadth: true }).run.breadth.done, 4);
  assert.ok(run.breadth.groups.every((g) => g.settled === g.total && g.measured === 0));
  f.restart();
  assert.deepEqual(run.breadth, f.call("view", { breadth: true }).run.breadth);
});
test("Regelgrupper delar aldrig ihop två tidigare skilda val", () => {
  const a = new Uint16Array(10000);
  a[1] = 65535;
  a[2] = 65535;
  const b = new Uint16Array(10000);
  b[0] = 42;
  b[1] = 42;
  const both = refine(refine(null, a), b);
  assert.equal(new Set(both).size, 4);
  assert.deepEqual([...both.slice(0, 5)], [0, 1, 2, 3, 3]);
  assert.deepEqual(refine(both, new Uint16Array(10000)), both);
});

test("Extra uppföljningar sker efter låsningen och får aldrig ändra senare beslut", async (t) => {
  const order = [];
  let i = 0;
  const x = fixture(t, {
    marketList: async () => board(i, open + i * 1000),
    onDecision: (point) => {
      order.push("lock");
      for (const r of point.first.values()) r.price = NaN;
      for (const r of point.board.rows) r.price = NaN;
      point.point.picks.fill(0);
      throw Error("Avsiktligt fel i modelltestet");
    },
    onObservation: () => {
      order.push("list");
      throw Error("Otillgängligt arkiv");
    },
  });
  const control = fixture(t);
  for (const trial of [x, control]) {
    trial.start();
    trial.feed(true);
  }
  for (; i < 96; i++) {
    x.c.now = open + i * 61000 + 100;
    await x.tick();
    control.add(i, undefined, open + i * 1000);
  }
  assert.ok(order.includes("lock"));
  assert.ok(order.every((value, i) => value !== "lock" || order[i + 1] === "list"));
  const v = x.call("view", { breadth: true });
  assert.equal(v.warning, false);
  assert.equal(v.run.frames, 96);
  assert.deepEqual(v.run, control.call("view", { breadth: true }).run);
});
