import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { start, setup } from "./insights-fixture.mjs";
import { scenarios, summarizeLedger } from "../replay-audit.mjs";
const plan = {
  run: 1,
  day: "2026-12-30",
  rule: "S05000",
  mode: "exercise",
  capital: 1000,
  size: 25,
  feeMode: "base",
  slip: 0,
  wait: 0,
  stress: "recorded",
};
function fixture(t, end) {
  const dir = mkdtempSync(join(tmpdir(), "st-paper-audit-"));
  const x = setup(dir);
  t.after(() => {
    x.close();
    rmSync(dir, { recursive: true, force: true });
  });
  x.begin();
  for (let i = 0; i <= end; i++) x.frame(i);
  x.set(start + 86400000);
  return x;
}
test("Övning varierar en kostnad i taget och ger samma kassor som fristående återspelningar", async (t) => {
  const x = fixture(t, 60);
  const bytes = readFileSync(x.archive);
  for (const p of [
    plan,
    { ...plan, feeMode: "zero", slip: 15, wait: 60, size: 50, capital: 10000 },
  ]) {
    const r = await x.run("replay", p);
    assert.deepEqual(
      r.ledgers.map((l) => l.id),
      ["selected", "fee", "slip", "wait"],
    );
    for (const [id, q] of scenarios(p)) {
      assert.equal(Object.keys(q).filter((k) => q[k] !== p[k]).length, 1);
      const single = await x.run("replay", q);
      const l = r.ledgers.find((c) => c.id === id);
      assert.deepEqual({ ...l, id: "selected", firstDifference: null }, single.ledgers[0]);
      assert.ok(l.firstDifference === null || r.frames.some((f) => f.at === l.firstDifference));
      assert.equal(l.signals, r.ledgers[0].signals);
      assert.equal(l.old, l.buys);
      assert.equal(l.buys, l.closed + Number(l.open));
      assert.ok(l.drawdown >= 0);
      assert.equal(Math.round((l.realized + (l.unrealized ?? 0)) * 100), Math.round(l.net * 100));
    }
  }
  assert.equal(x.calls, 0);
  assert.deepEqual(bytes, readFileSync(x.archive));
});
test("En öppen position blir ingen realiserad förlust och ett korrumperat saldo stoppas", async (t) => {
  const x = fixture(t, 7);
  const q = await x.run("replay", plan),
    l = q.ledgers[0];
  assert.equal(l.closed, 0);
  assert.equal(l.buys, 1);
  assert.equal(l.old, 1);
  assert.equal(l.open, true);
  assert.equal(l.realized, 0);
  assert.equal(l.unrealized, l.net);
  assert.ok(l.net < 0);
  const wrong = structuredClone(q.frames);
  wrong.at(-1).cash += 1;
  assert.throws(() => summarizeLedger("selected", plan, wrong, q.frames), /kassan/);
  wrong.at(-1).cash -= 1;
  wrong.at(-1).fill.lastTrade = wrong.at(-1).fetched + 1;
  assert.throws(() => summarizeLedger("selected", plan, wrong, q.frames), /Ogiltigt köp/);
});
test("Strikt läge simulerar aldrig. Stresstest räknar bara den valda kassan", async (t) => {
  const x = fixture(t, 29);
  const strict = await x.run("replay", { ...plan, mode: "strict" });
  assert.deepEqual(strict.ledgers, []);
  assert.ok(strict.frames.every((f) => !f.fill));
  for (const stress of ["gap", "halt", "shock"]) {
    const test = await x.run("replay", { ...plan, stress });
    assert.equal(test.ledgers.length, 1);
    assert.ok(test.frames.some((f) => f.stress === stress));
  }
  const tooSmall = await x.run("replay", { ...plan, capital: 500, size: 10 });
  assert.ok(
    tooSmall.ledgers.every(
      (l) => l.buys === 0 && l.closed === 0 && !l.open && l.net === 0 && l.firstDifference === null,
    ),
  );
});
test("Inga jämförelser innan dagens uppföljning är slut. Ett sent stresstest skriver inget till provet", async (t) => {
  const x = fixture(t, 36);
  x.set(start + 60 * 60000);
  await assert.rejects(x.run("replay", plan), /uppföljning/);
  x.set(start + 86400000);
  const bytes = readFileSync(x.archive);
  const ordinary = await x.run("replay", plan),
    stressed = await x.run("replay", { ...plan, stress: "shock" });
  const shock = stressed.frames.findIndex((r) => r.stress === "shock");
  assert.ok(shock > 7);
  assert.deepEqual(ordinary.frames.slice(0, shock), stressed.frames.slice(0, shock));
  assert.deepEqual(bytes, readFileSync(x.archive));
});
