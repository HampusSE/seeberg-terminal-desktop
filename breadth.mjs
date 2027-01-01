import { check } from "./simulation.mjs";
const index = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(-2));
export function intervals(issues) {
  return issues.map((issue, i) => {
    const prior = issues[i - 1];
    const adjacent = !!prior && index(issue.month) - index(prior.month) === 1;
    const previous = new Map(
      adjacent ? prior.rows.filter((x) => !x.delisted).map((r) => [r.isin, r]) : [],
    );
    const rows = issue.rows.map((r) => {
      const prev = previous.get(r.isin);
      previous.delete(r.isin);
      const ratio = prev?.price && r.price ? r.price / prev.price : null;
      const note = r.delisted
        ? "Avnoterad"
        : !adjacent
          ? "Månad saknas"
          : !prev
            ? "Ingen match"
            : !ratio
              ? "Kurs saknas"
              : Math.abs(r.price - prev.price) * 100 >= 35 * prev.price
                ? "Kontrollera bolagshändelse"
                : null;
      return { ...r, note, change: note ? null : Math.round((ratio - 1) * 10000) };
    });
    const missing = Array.from(previous.keys()).sort();
    const base = adjacent ? prior.rows.filter((r) => !r.delisted).length : 0;
    const good = rows.filter((v) => v.change !== null);
    const up = good.filter((v) => v.change > 0).length,
      down = good.filter((v) => v.change < 0).length;
    const flat = good.length - up - down,
      coverage = base ? good.length / base : 0;
    check(good.length <= base, "Fel antal aktier.");
    const pct = good.length ? (100 * up) / good.length : null;
    const regime =
      coverage < 0.8
        ? "Otillräckligt underlag"
        : pct >= 60
          ? "Bred uppgång"
          : pct <= 40
            ? "Svag bredd"
            : "Blandat";
    return { ...issue, rows, base, up, down, flat, coverage, pct, regime, missing };
  });
}
export function history(issues, month) {
  const views = intervals(issues);
  const selected = month ? views.find((v) => v.month === month) : views.at(-1);
  check(!month || selected, "Månaden finns inte i arkivet.");
  const rows = issues.flatMap((v) => v.rows);
  return {
    total: rows.length,
    instruments: new Set(rows.map((v) => v.isin)).size,
    exits: issues
      .flatMap((v) => v.rows.filter((r) => r.delisted).map((r) => ({ ...r, url: v.url })))
      .sort((a, b) => b.delisted.localeCompare(a.delisted) || a.isin.localeCompare(b.isin)),
    timeline: views.map(({ rows, missing, ...v }) => ({
      ...v,
      dropped: missing.length,
      n: rows.length,
    })),
    selected,
  };
}
