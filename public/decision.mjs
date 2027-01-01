// En handelsdag avser Stockholms aktiemarknad. Halvdagar har också stängningskurser.
const closures = new Set(
  (
    "2026-01-01 2026-01-06 2026-04-03 2026-04-06 2026-05-01 2026-05-14 2026-06-19 2026-12-24 2026-12-25 2026-12-31 " +
    "2027-01-01 2027-01-06 2027-03-26 2027-03-29 2027-05-06 2027-06-25 2027-12-24 2027-12-31"
  ).split(" "),
);
const fmt = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const stockholm = (at) => fmt.format(at);
export function sessionEnd(day) {
  if (!/^202[67]-\d\d-\d\d$/.test(day)) return null;
  const d = new Date(day + "T12:00Z");
  if (
    !Number.isFinite(+d) ||
    d.toISOString().slice(0, 10) !== day ||
    closures.has(day) ||
    [0, 6].includes(d.getUTCDay())
  )
    return null;
  return [
    "2026-01-05",
    "2026-04-02",
    "2026-04-30",
    "2026-05-13",
    "2026-10-30",
    "2027-01-05",
    "2027-03-25",
    "2027-04-30",
    "2027-05-05",
    "2027-11-05",
  ].includes(day)
    ? 780
    : 1050;
}
export function windowFor(day, horizon) {
  if (![5, 20, 60].includes(horizon) || !/^202[67]-\d\d-\d\d$/.test(day)) return null;
  const d = new Date(day + "T12:00:00Z");
  if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== day) return null;
  const dates = [];
  while (dates.length <= horizon) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCFullYear() > 2027) return null;
    const iso = d.toISOString().slice(0, 10);
    if (!closures.has(iso) && ![0, 6].includes(d.getUTCDay())) dates.push(iso);
  }
  return dates;
}

// Belopp i öre. Runda varje dagskurs till öre och varje sidas kostnad uppåt.
export function trade(entry, exit, { budget, fee, bps }) {
  if (
    ![entry, exit, budget, fee, bps].every(Number.isSafeInteger) ||
    Math.min(entry, exit, budget) < 1 ||
    Math.min(fee, bps) < 0 ||
    bps > 1000 ||
    Math.max(entry, exit) > 1e10 ||
    budget > 1e8 ||
    fee > 1e6
  )
    return null;
  const adverse = (p) => Math.ceil((p * bps) / 10000);
  const buy = entry + adverse(entry),
    sell = exit - adverse(exit);
  const qty = Math.floor((budget - fee) / buy);
  if (qty < 1 || !Number.isSafeInteger(qty * exit)) return null;
  const costs = 2 * fee + qty * (adverse(entry) + adverse(exit)),
    gross = qty * (exit - entry),
    net = gross - costs;
  if (![gross, costs, net].every(Number.isSafeInteger)) return null;
  const target = Math.ceil(((buy + Math.ceil((2 * fee) / qty)) * 10000) / (10000 - bps));
  return { entry, exit, qty, gross, costs, net, target, pct: (100 * net) / budget };
}

// Två ömsesidigt uteslutande antaganden, separata från ett senare verkligt kursutfall.
export function scenarios(levels, costs, prob) {
  if (!levels || !Number.isInteger(prob) || prob < 0 || prob > 100) return null;
  const { entry, high, low } = levels;
  if (!(low < entry && entry < high)) return null;
  const up = trade(entry, high, costs),
    down = trade(entry, low, costs);
  if (!up || !down || up.net <= 0 || down.net >= 0) return null;
  return {
    qty: up.qty,
    gain: up.net,
    loss: down.net,
    threshold: (100 * -down.net) / (up.net - down.net),
    expected: (up.net * prob + down.net * (100 - prob)) / 100,
  };
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const loss = (p, won) => ((p - 100 * Number(won)) / 100) ** 2;
export function score(rows) {
  const resolved = rows.filter((r) => r.result?.trade);
  const past = resolved.filter((r) => r.prior?.n > 0);
  const paired = resolved.filter((r) => r.ai != null);
  const error = (items, k) => mean(items.map((x) => loss(x[k], x.result.trade.net > 0)));
  const bins = [0, 20, 40, 60, 80].map((min) => {
    const group = resolved.filter((r) => r.prob >= min && (min === 80 || r.prob < min + 20));
    return {
      min,
      n: group.length,
      forecast: mean(group.map((r) => r.prob)),
      actual: mean(group.map((r) => (r.result.trade.net > 0 ? 100 : 0))),
    };
  });
  return {
    n: resolved.length,
    total: rows.length,
    unfilled: rows.filter((r) => r.result && !r.result.trade).length,
    buy: resolved.filter((r) => r.buy).length,
    brier: error(resolved, "prob"),
    priorPairs: past.length,
    priorScore: mean(past.map((r) => loss(r.prior.prob, r.result.trade.net > 0))),
    ownScore: error(past, "prob"),
    pairs: paired.length,
    self: error(paired, "prob"),
    ai: error(paired, "ai"),
    bins,
    average: mean(resolved.map((r) => (r.buy ? r.result.trade.pct : 0))),
    always: mean(resolved.map((r) => r.result.trade.pct)),
    difference: mean(resolved.map((r) => (r.buy ? 0 : -r.result.trade.pct))),
  };
}

// Kurs = vinst per aktie × P/E. Utdelningar ingår inte i kursmålet.
export function hurdle(start, end, years, target) {
  if (
    ![start, end, years, target].every(Number.isFinite) ||
    start <= 0 ||
    end <= 0 ||
    start > 10000 ||
    end > 10000 ||
    !Number.isInteger(years) ||
    years < 1 ||
    years > 20 ||
    target <= -100 ||
    target > 100
  )
    return null;
  const factor = ((1 + target / 100) ** years * start) / end;
  if (!Number.isFinite(factor) || factor <= 0) return null;
  return {
    growth: 100 * (factor ** (1 / years) - 1),
    required: 100 * factor,
    flat: 100 * ((end / start) ** (1 / years) - 1),
  };
}

export const cohort = ["5247", "5269", "5255", "5234", "5471", "5401"];
export function rank(rows, key, ascending) {
  return rows.slice().sort((a, b) => {
    const x = a[key],
      y = b[key];
    return (
      (x == null || y == null
        ? Number(x == null) - Number(y == null)
        : (x - y) * (ascending ? 1 : -1)) || Number(a.book) - Number(b.book)
    );
  });
}
