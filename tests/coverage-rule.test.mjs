import test from "node:test";
import assert from "node:assert/strict";
import { coverageChoice, coverageComparison, coverageVersion } from "../coverage-rule.mjs";
import window from "../experiments/coverage-window.json" with { type: "json" };
const t = Date.parse(window.from),
  min = 60000;
const books = [
  ["32", "A"],
  ["7", "B"],
  ["9", "C"],
];
function data() {
  return Array.from({ length: 7 }, (_, i) => {
    const fetched = t + (i - 6) * min;
    return {
      fetched,
      byBook: new Map(
        books.map(([book], n) => [
          book,
          {
            currency: "SEK",
            time: fetched - (n === 0 && i === 3 ? min : 0) - 15 * min,
            turnover: n === 0 ? 3000000 : 2000000,
          },
        ]),
      ),
    };
  });
}
test("Fler nya avslut går först och lika värden avgörs av sämsta ålder, omsättning och id", () => {
  const past = data();
  const pick = () => coverageChoice(books, past, t);
  assert.equal(pick().activity.book, "7");
  assert.equal(pick().volume.book, "32");
  assert.equal(pick().volume.advances, 5);
  past[4].byBook.get("7").time--;
  assert.equal(pick().activity.book, "9");
  past[4].byBook.get("7").time++;
  past[6].byBook.get("9").turnover++;
  assert.equal(pick().activity.book, "9");
  assert.equal(coverageChoice(books.slice().reverse(), past, t).activity.book, "9");
});
test("Framtida, saknade och dubbla observationer kan aldrig användas", () => {
  for (const change of [
    (p) => p.pop(),
    (p) => p[6].fetched++,
    (p) => p[4].byBook.delete("7"),
    (p) => (p[4].byBook.get("7").time = t + 1),
    (p) => (p[5].byBook.get("32").turnover = 1),
    (p) => (p[4].fetched -= 40000),
  ]) {
    const p = data();
    change(p);
    assert.throws(() => coverageChoice(books, p, t));
  }
  assert.throws(() => coverageChoice([...books, books[0]], data(), t));
});
test("Bortfall och lika val ingår i nämnaren. Sex minuter räknas även från väntande beslut", () => {
  const row = (i, a, v) => ({
    at: t + i * min,
    activity: { book: "7", measured: a },
    volume: { book: i ? "32" : "7", measured: v },
  });
  const rows = [
    row(0, true, true),
    row(1, true, false),
    row(5, false, true),
    row(6, null, null),
    row(8, true, false),
    row(12, false, false),
  ];
  const { all, spaced } = coverageComparison(rows);
  assert.deepEqual(all, {
    n: 6,
    done: 5,
    pending: 1,
    same: 1,
    both: 1,
    activityOnly: 2,
    volumeOnly: 1,
    neither: 1,
    difference: 20,
  });
  assert.deepEqual(spaced, {
    n: 3,
    done: 2,
    pending: 1,
    same: 1,
    both: 1,
    activityOnly: 0,
    volumeOnly: 0,
    neither: 1,
    difference: 0,
  });
  assert.equal(coverageComparison([]).all.difference, null);
  assert.throws(() => coverageComparison(rows.reverse()));
  assert.equal(window.version, coverageVersion);
  assert.equal(Date.parse(window.until) - t, 33 * min);
});
