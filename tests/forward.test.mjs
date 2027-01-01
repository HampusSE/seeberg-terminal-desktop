import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { design, closes, forward, evaluate } from "../forward.mjs";
import { panel } from "../trial.mjs";
import { trade } from "../public/decision.mjs";

const now = Date.parse("2026-12-28T19:00Z");
const cards = panel.map(({ id, book }, i) => ({
  id,
  book,
  at: now,
  quoteAt: now - 6000,
  ratios: { priceEarningsRatio: 10 + i, returnOnCapitalEmployed: 0.25 - 0.01 * i },
}));
const p = design(cards, now);
function sample(p, price = 105) {
  const daily = p.dates.map((day, i) => ({
    timestamp: Date.parse(day + "T10:00Z"),
    close: i === 60 ? price : 100,
  }));
  return { daily, observed: daily.at(-1).timestamp + 86400000 };
}
test("Låst urval med medelrang, entydig ordning och samma kassa", () => {
  assert.equal(p.weights.length, 8);
  assert.deepEqual(
    p.weights.map((w) => w.book),
    ["5269", "5234", "5240", "5401", "5364", "549768", "5471", "5431"],
  );
  assert.equal(
    p.weights.reduce((v, r) => v + r.budget, 0),
    8000000,
  );
  const d = design(
    cards.map((r) => ({ ...r, ratios: cards[0].ratios })),
    now,
  );
  assert.ok(d.weights.every((r) => r.sum === 9 && r.priceRank === 4.5));
  assert.equal(d.weights[0].book, "5234");
  assert.equal(p.dates[0], "2026-12-29");
  assert.equal(d.dates.length, 61);
  assert.equal(design([...cards].reverse(), now).digest, p.digest);
});
test("Bortfall och gamla uppgifter får inte ersättas med ett nytt urval", () => {
  assert.throws(() => design(cards.slice(0, 9), now));
  assert.throws(() => design([...cards, cards[1]], now));
  assert.throws(() =>
    design(
      cards.map((c) => ({ ...c, id: "FEL" })),
      now,
    ),
  );
  for (const patch of [
    { ratios: {} },
    { ratios: { priceEarningsRatio: -1, returnOnCapitalEmployed: 0.01 } },
    { quoteAt: now + 5 },
    { at: now - 7200001 },
  ]) {
    const c = structuredClone(cards);
    Object.assign(c[1], patch);
    assert.throws(() => design(c, now));
  }
});
test("Ingen poäng med en saknad dag, felaktig tidsföljd, prishopp eller på slutdagen", () => {
  const a = sample(p);
  assert.ok(closes(p, a));
  assert.equal(closes(p, { ...a, observed: a.observed - 86400000 }), null);
  assert.equal(closes(p, { ...a, daily: a.daily.slice(1) }), null);
  assert.equal(closes(p, sample(p, 135)), null);
  assert.equal(closes(p, { ...a, daily: [...a.daily].reverse() }), null);
  assert.throws(() => evaluate(p, {}));
});
test("Båda portföljerna belastas för hela köp och försäljningar", () => {
  const rows = Object.fromEntries(
    p.weights.map((w, i) => [w.book, closes(p, sample(p, i < 4 ? 110 : 90))]),
  );
  for (const r of evaluate(p, rows)) {
    const cash = (budget) => trade(10000, 11000, { budget, fee: r.fee, bps: r.bps }).net;
    assert.equal(r.weighted.parts[0].net, cash(1500000));
    assert.equal(r.base.parts[0].net, cash(1000000));
    assert.ok(r.gap > r.without && r.without > 0);
    assert.ok(r.weighted.drawdown > 0);
  }
});
test("Återförsök låser en gång och först åttonde utfallet ger facit", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const j = forward(db);
  assert.throws(() => j.lock(cards, "ändrad", now));
  j.lock(cards, p.digest, now);
  j.lock(cards, p.digest, now + 50000);
  assert.equal(j.view().locked, now);
  const a = sample(p);
  const q = { observed: a.observed };
  for (const w of p.weights.slice(0, 7)) j.capture(w, q, a);
  assert.equal(j.view().received.length, 7);
  assert.equal(j.view().outcome, undefined);
  assert.ok(!JSON.stringify(j.view()).includes("prices"));
  j.capture(p.weights[0], q, sample(p, 100));
  assert.equal(j.view().received.length, 7);
  j.capture(p.weights[7], q, a);
  const v = j.view();
  assert.equal(v.outcome.length, 2);
  j.capture(p.weights[7], q, sample(p, 95));
  assert.deepEqual(j.view(), v);
});

test("En ändrad vikt, kurs eller slutsats stoppas även efter omstart", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const j = forward(db);
  j.lock(cards, p.digest, now);
  const a = sample(p);
  for (const w of p.weights) j.capture(w, { observed: a.observed }, a);
  const { body } = db.prepare("SELECT body FROM forward").get();
  for (const change of [
    (s) => {
      s.weights[0].budget += 1;
    },
    (s) => {
      s.results[s.weights[0].book].prices[0] += 1;
    },
    (s) => {
      s.outcome[0].passed = !s.outcome[0].passed;
    },
  ]) {
    const saved = JSON.parse(body);
    change(saved);
    db.prepare("UPDATE forward SET body=?").run(JSON.stringify(saved));
    assert.throws(() => forward(db).view());
  }
});
