import test from "node:test";
import assert from "node:assert/strict";
import {
  changeStar,
  organize,
  libraryStorage,
  oldInstruments,
  readLibrary,
} from "../desktop/src/library.ts";
import {
  marketWindow,
  rowHeight,
  comparisonIds,
  followingStorage,
  alignedDay,
  price,
} from "../desktop/src/workflow.ts";
import { broadPlan } from "../market-chat.mjs";
const now = Date.parse("2026-12-29T11:00:00Z");
const share = (book, other = {}) => ({
  book,
  price: 10.1423,
  name: "Test " + book,
  ticker: "TEST " + book,
  currency: "SEK",
  companyId: book,
  venue: "XSTO",
  time: now - 120000,
  day: 1,
  pe: 4,
  turnover: 1,
  ...other,
});
const instrument = (book, type = "STOCK") => ({
  book,
  title: "Exempel " + book,
  type,
  currency: "SEK",
});
const fixture = (entries = {}) => ({ getItem: (id) => entries[id] ?? null });

test("Stjärnor från två äldre listor förenas med respekt för instrumenttyp", () => {
  const before = fixture({
    [followingStorage]: '["2","1"]',
    [oldInstruments]: JSON.stringify([
      instrument("1"),
      instrument("3"),
      instrument("2", "FUND"),
      instrument("4"),
    ]),
  });
  const db = readLibrary(before),
    board = ["3", "2", "1"].map((id) => share(id));
  const merged = organize(db, board);
  assert.deepEqual(merged.ids, ["2", "1", "3"]);
  assert.deepEqual(
    merged.hits.map((h) => h.type + "-" + h.book),
    ["STOCK-2", "STOCK-1", "STOCK-3", "FUND-2", "STOCK-4"],
  );
  const reduced = changeStar(changeStar(db, "1"), "3");
  assert.deepEqual(organize(reduced, board).ids, ["2"]);
  const persisted = readLibrary(
    fixture({ [libraryStorage]: JSON.stringify(reduced), [followingStorage]: '["1"]' }),
  );
  assert.deepEqual(
    organize(persisted, board).hits.map((h) => h.type + h.book),
    ["STOCK2", "FUND2", "STOCK4"],
  );
  const offline = changeStar(persisted, instrument("2"));
  assert.deepEqual(
    organize(offline, board).hits.map((h) => h.type + h.book),
    ["FUND2", "STOCK4"],
  );
  assert.deepEqual(organize(readLibrary(before), board), merged);
});
test("Trasiga favoriter ersätts inte, bara avsedda fält kan sparas", () => {
  for (const bad of [
    "{",
    "null",
    "{}",
    '{"ids":["1"],"instruments":[null]}',
    '{"ids":[null],"instruments":[]}',
  ])
    assert.throws(() => readLibrary(fixture({ [libraryStorage]: bad })));
  assert.throws(() => readLibrary(fixture({ [oldInstruments]: '[{"book":"1","type":"OTHER"}]' })));
  const data = changeStar(
    { ids: [], instruments: [] },
    { ...instrument("1", "FUND"), extra: "privat" },
  );
  assert.equal(JSON.stringify(data).includes("privat"), false);
});
test("Jämför håller kvar ordning, avvisar dubbletter och byter bara en aktie åt gången", () => {
  const four = ["1", "2", "3", "4"];
  assert.deepEqual(comparisonIds(four, "5"), four);
  assert.deepEqual(comparisonIds(four, "2", 1), four);
  assert.deepEqual(comparisonIds(four, "5", 1), ["1", "5", "3", "4"]);
  assert.deepEqual(comparisonIds(["9"], "3"), ["9", "3"]);
  assert.deepEqual(comparisonIds([], "0"), []);
  assert.match(price(0.0012), /0,0012/);
});
test("Listan visar hela intervallet också vid stora hopp och när urvalet krymper", () => {
  for (const count of [0, 1, 7, 29, 75, 978, 4000])
    for (const height of [0, 200, 417, 2160])
      for (let n = 0; n <= count + 24; n++) {
        const top = n * rowHeight + 0.9 * rowHeight;
        const { start, end } = marketWindow(count, top, height);
        assert.ok(start >= 0 && start <= end && end <= count);
        assert.ok(start <= n && end >= Math.min(count, n + Math.ceil(height / rowHeight) + 1));
        assert.ok(end - start <= 36 + Math.max(1, Math.ceil(height / rowHeight)));
      }
});
test("AI och tabell utesluter samma missvisande dagsdata utan att tappa orderboks-id", () => {
  const input = {
    compare: ["5", "3", "2", "4", "1"],
    automatic: true,
    question: "Jämför bolagen",
    sources: "",
  };
  const rows = [
    share("1"),
    share("2", { time: now - 86400000, day: 901 }),
    share("3", { price: 0, week: 902 }),
    share("4", { time: null, pe: 903 }),
    share("5", { time: now - 1000, day: -5 }),
  ];
  const { packet } = broadPlan(
    input,
    { rows, expected: 5, stale: false, fetched: now },
    now,
    () => [],
  );
  const match = alignedDay(rows);
  assert.deepEqual(
    packet.facts.map((f) => f.book),
    input.compare,
  );
  for (const fact of packet.facts) {
    const row = rows.find((r) => r.book === fact.book);
    assert.equal(fact.text.includes("Senast"), match.fresh(row));
    assert.doesNotMatch(fact.text, /901|902|903/);
  }
  assert.match(packet.summary, /2 med jämförbara avslut/);
  assert.match(packet.summary, /3 utan jämförbara/);
  assert.match(packet.facts[0].text, /Dag -5%/);
});
