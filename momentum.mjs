import { check } from "./simulation.mjs";
import { evaluate } from "./forward.mjs";
import { trialCheck, fingerprint } from "./trial.mjs";
import { stockholm } from "./public/decision.mjs";

export const version = "ee22ac610f96cb67981b90c23f7e1037e599292e";
const start = "2025-12-30",
  end = "2026-11-30";
export function combined(p, series) {
  check(
    p?.day === "2026-12-28" &&
      p.dates[0] === "2026-12-29" &&
      p.weights.length === 8 &&
      series.length === 10,
    "Prov 03 kräver ursprungligt underlag från prov 01 och 02.",
  );
  const weights = p.weights.map((w) => {
    const row = series.find((s) => s.id === w.id && s.book === w.book);
    check(row, "Historik saknas.");
    trialCheck(row);
    const close = (day) => row.bars.find((v) => v.date === day)?.close;
    const from = close(start),
      to = close(end);
    check(from && to, "Mätperioden är ofullständig.");
    return { ...w, from, to, change: Math.round(((to - from) * 10000) / from), previous: w.budget };
  });
  for (const w of weights) {
    w.momentum =
      weights.filter((x) => x.change > w.change).length +
      (1 + weights.filter((x) => x.change === w.change).length) / 2;
    w.total = w.momentum + w.sum;
  }
  weights.sort((a, b) => a.total - b.total || a.sum - b.sum || Number(a.book) - Number(b.book));
  weights.forEach((v, i) => {
    v.budget = i < 4 ? 1500000 : 500000;
  });
  const setup = { version, base: p.digest, weights, start, end };
  return { ...setup, digest: fingerprint(setup) };
}

export function compareModel(candidate, other) {
  const contribution = candidate.parts.map((part) => {
    const base = other.parts.find((x) => x.book === part.book && x.id === part.id);
    check(base, "Samma aktier krävs.");
    return part.net - base.net;
  });
  const gap = candidate.net - other.net,
    without = gap - Math.max(...contribution);
  check(gap === contribution.reduce((a, b) => a + b, 0), "Fel i delresultat.");
  return {
    gap,
    without,
    passed: gap > 0 && without > 0 && candidate.net > 0 && candidate.drawdown <= other.drawdown,
  };
}
export function momentum(db, base, read) {
  db.exec("CREATE TABLE IF NOT EXISTS momentum (id TEXT PRIMARY KEY, body TEXT NOT NULL)");
  const plan = () => combined(base(), read());
  function lock(digest, at) {
    const current = get();
    if (current) {
      check(current.digest === digest, "Upplägget är redan låst.");
      return;
    }
    const draft = plan(),
      p = base();
    check(
      stockholm(at) === p.day && at >= p.locked && digest === draft.digest,
      "Underlaget eller datumet har ändrats.",
    );
    db.prepare("INSERT INTO momentum VALUES(?,?)").run(
      version,
      JSON.stringify({ ...draft, locked: at }),
    );
  }
  function get() {
    const raw = db.prepare("SELECT body FROM momentum WHERE id=?").get(version);
    if (!raw) return null;
    const { locked, digest, ...setup } = JSON.parse(raw.body);
    const p = base();
    check(
      p?.digest === setup.base &&
        fingerprint(setup) === digest &&
        setup.version === version &&
        stockholm(locked) === p.day &&
        locked >= p.locked,
      "Vikterna har ändrats.",
    );
    const result = { ...setup, locked, digest };
    if (p.outcome) {
      result.outcome = evaluate({ ...p, weights: setup.weights }, p.results).map((r, i) => {
        const previous = compareModel(r.weighted, p.outcome[i].weighted);
        const flat = compareModel(r.weighted, r.base);
        return {
          net: r.weighted.net,
          drawdown: r.weighted.drawdown,
          bps: r.bps,
          previous,
          flat,
          passed: previous.passed && flat.passed,
        };
      });
    }
    return result;
  }
  return { get, plan, lock };
}
