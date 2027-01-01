import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  stockholmMinute,
  unpack,
  flip,
  listView,
  initial,
  relatives,
  estimate,
} from "../desktop/src/workflow.ts";
import { monthlyFiles } from "../archive.mjs";
import catalog from "../nasdaq.json" with { type: "json" };

const time = Date.parse("2026-10-25T23:15:00Z");
const share = (book, options = {}) => ({
  book,
  price: 100,
  currency: "SEK",
  venue: "XSTO",
  day: 1,
  week: null,
  month: null,
  year: null,
  time,
  turnover: 200,
  ...options,
});

test("Min lista behåller ordning och separata orderböcker, även när pris saknas", () => {
  const ids = unpack('["2","4","2","1"]');
  assert.deepEqual(ids, ["2", "4", "1"]);
  assert.deepEqual(flip(flip(ids, "2"), "2"), ["4", "1", "2"]);
  assert.deepEqual(unpack(null), []);
  for (const value of ["{}", "[null]", '["5",4]', '["0"]', '["01"]', '["-1"]', "["])
    assert.throws(() => unpack(value));
  assert.throws(() => flip(ids, "invalid"));
  const rows = [
    share("1", { day: -2 }),
    share("2"),
    share("3", { day: 0 }),
    share("5", { time: time - 3600000 }),
    share("6", { price: null }),
    share("7", { day: null }),
  ];
  const v = listView([...ids, "3", "5", "6", "7"], rows);
  assert.equal(v.stamp, "2026-10-26");
  assert.equal(v.saved[1].id, "4");
  assert.equal(v.saved[1].row, undefined);
  assert.deepEqual([v.up, v.down, v.unchanged, v.missing], [1, 1, 1, 4]);
  assert.equal(v.up + v.down + v.unchanged + v.missing, v.saved.length);
  assert.equal(listView(ids, []).missing, ids.length);
});
test("Förslag sorteras på omsättning och sedan numeriskt orderboks-id", () => {
  const rows = [
    share("12"),
    share("2"),
    share("5", { turnover: 350 }),
    share("3", { price: null }),
    share("4", { turnover: 0 }),
    share("6", { currency: "EUR" }),
    share("7", { time: null }),
  ];
  assert.deepEqual(
    initial(rows).map((r) => r.book),
    ["5", "2", "12"],
  );
  assert.equal(rows[0].book, "12");
});
test("Bolagsstudien räknar per period utan egen aktie, fel valuta, annan handelsplats eller äldre datum", () => {
  const stock = share("1", { day: 10, week: 0, month: 7 }),
    older = share("7", { time: time - 3600000 });
  const board = {
    rows: [
      stock,
      share("2", { day: -2, week: -3 }),
      share("3", { day: 4, week: 0 }),
      share("4", { day: null, week: 1 }),
      share("5", { currency: "USD" }),
      share("6", { venue: "FNSE" }),
      older,
      share("8", { price: null }),
    ],
  };
  const v = relatives(board, stock);
  assert.equal(v.stamp, "2026-10-26");
  assert.deepEqual([v.total, v.peers, v.omitted, v.included], [6, 3, 2, true]);
  assert.equal(v.total, v.peers + v.omitted + Number(v.included));
  assert.deepEqual(
    v.rows.map((r) => [r.median, r.edge, r.count, r.excluded]),
    [
      [1, 9, 2, 1],
      [0, 0, 3, 0],
      [null, null, 0, 3],
      [null, null, 0, 3],
    ],
  );
  const old = relatives(board, older);
  assert.equal(old.included, false);
  assert.equal(old.rows[0].edge, null);
  assert.equal(relatives({ rows: [stock] }, stock).rows[0].median, null);
});
const example = { entry: "100", capital: "1000", fee: "5", move: 10 };
test("Kalkylen tar courtage på båda sidor och lämnar växeln i kassan", () => {
  const v = estimate(example);
  assert.deepEqual([v.qty, v.cash, v.gross, v.fees, v.breakEven], [9, 95, 900, 10, 910 / 9]);
  assert.deepEqual(v.result, { move: 10, price: 110, profit: 80, balance: 1080 });
  assert.deepEqual(
    v.examples.map((x) => x.profit),
    [-100, -55, -10, 35, 80],
  );
  const d = estimate({ ...example, entry: "33,335", capital: "100,01", fee: "0", move: 0 });
  assert.deepEqual([d.qty, d.gross, d.cash, d.result.balance], [3, 100.01, 0, 100.01]);
});
test("Kalkylen avvisar ogiltiga värden och täcker ingen delaktie", () => {
  for (const delta of [
    { entry: "0" },
    { entry: "1.11111" },
    { capital: "104,99" },
    { capital: "1e4" },
    { entry: "-1" },
    { capital: "100000000" },
    { move: NaN },
    { move: -101 },
    { move: 0.1 },
    { fee: "" },
    { fee: "-1" },
    { fee: "1.111" },
    { fee: "1000" },
  ])
    assert.ok(estimate({ ...example, ...delta }).error);
});
test("Köp och försäljning avrundas en gång per sida, också vid mycket låga kurser", () => {
  for (const capital of ["20", "12345,67", "99999999,99"])
    for (const entry of ["0.0001", "0,18", "1.0239", "15.04"])
      for (const move of [-50, 0, 50]) {
        const v = estimate({ capital, entry, fee: "1,09", move });
        assert.ok(v.cash >= 0);
        assert.ok(v.qty >= 1);
        const cents = (n) => Math.round(n * 100);
        assert.equal(
          cents(v.gross) + cents(v.cash) + 109,
          cents(Number(capital.replace(",", "."))),
        );
        assert.equal(
          cents(v.result.balance),
          cents(v.result.profit) + cents(Number(capital.replace(",", "."))),
        );
        if (move === 0) assert.equal(v.result.profit, -2.18);
      }
});

const ordered = [...catalog].sort((a, b) => a.release.localeCompare(b.release));
function files(t) {
  const dir = mkdtempSync(join(tmpdir(), "seeberg-files-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const state = { now: Date.parse(ordered.at(-1).release), requests: [] };
  const run = monthlyFiles(
    dir,
    async (url, options) => {
      state.requests.push({ url, redirect: options.redirect });
      return new Response("fel fil");
    },
    () => state.now,
  );
  return { dir, state, run };
}
test("Månadsarkivet förhandsvisar bara publicerade filer och kräver en aktuell plan", async (t) => {
  const { dir, state, run } = files(t);
  await assert.rejects(run({ uid: "1", month: "2025-01" }));
  state.now = Date.parse(ordered[0].release) - 1;
  assert.equal((await run({})).total, 0);
  state.now++;
  assert.equal((await run({})).total, 1);
  state.now = Date.parse(ordered.at(-1).release);
  const first = await run({}),
    plan = await run({});
  assert.deepEqual(
    plan.missing,
    ordered
      .map((r) => r.month)
      .sort()
      .reverse(),
  );
  const uid = plan.uid,
    month = plan.missing[0];
  for (const input of [
    null,
    [],
    { uid: first.uid, month },
    { uid, month: plan.missing[1] },
    { uid, month: "../other" },
    { uid, month, path: dir },
    { uid, month, url: "https://example.org" },
  ])
    await assert.rejects(run(input));
  state.now += 600000;
  await assert.rejects(run({ uid, month }));
  assert.deepEqual(state.requests, []);
  assert.deepEqual(readdirSync(dir), []);
});
test("Arkivet blockerar dubbla anrop, felaktiga arbetsböcker och överskrivning av ändrade filer", async (t) => {
  const { dir, state, run } = files(t);
  const {
    uid,
    missing: [month],
  } = await run({});
  const pending = assert.rejects(run({ uid, month }), /granskad version/);
  await assert.rejects(run({ uid, month }), /redan/);
  await assert.rejects(run({}), /redan/);
  await pending;
  assert.deepEqual(state.requests, [
    { url: ordered.find((d) => d.month === month).file, redirect: "error" },
  ]);
  const folder = join(dir, "stockholm");
  assert.deepEqual(readdirSync(folder), []);
  assert.equal((await run({})).missing[0], month);
  const path = join(folder, month + ".json");
  writeFileSync(path, "lokal");
  await assert.rejects(run({}), /ändrats/);
  assert.equal(readFileSync(path, "utf8"), "lokal");
});

test("Stockholms bryttid fungerar sommar och vinter och avvisar överhoppade och dubbla minuter", () => {
  assert.equal(stockholmMinute("2026-03-29T02:10"), null);
  assert.equal(stockholmMinute("2026-10-25T02:15"), null);
  assert.equal(stockholmMinute("2026-02-29T10:00"), null);
  assert.equal(stockholmMinute("2026-04-04T20:00Z"), null);
  assert.equal(stockholmMinute("2026-12-30T12:15"), Date.parse("2026-12-30T11:15Z"));
  assert.equal(stockholmMinute("2026-06-15T12:15"), Date.parse("2026-06-15T10:15Z"));
});
