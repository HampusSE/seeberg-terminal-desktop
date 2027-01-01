// Handelsdagar i samma sparade serie. Alla avkastningar anges i procent.
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const change = (last: number, base: number) => 100 * (last / base - 1);
const valid = (n: number) => Number.isFinite(n) && n > 0;
export function dailyStudy(prices: number[], dates: string[], basket: number[]) {
  const n = prices.length;
  if (
    n < 2 ||
    dates.length !== n ||
    !prices.every(valid) ||
    !dates.every(
      (d, i) =>
        /^\d{4}-\d{2}-\d{2}$/.test(d) &&
        Number.isFinite(Date.parse(d)) &&
        new Date(d).toISOString().slice(0, 10) === d &&
        (!i || dates[i - 1] < d),
    )
  )
    return null;
  const last = prices[n - 1];
  const period = (count: number) => (n > count ? change(last, prices[n - count - 1]) : null);
  const avg = (end: number, count: number) =>
    end < count ? null : mean(prices.slice(end - count, end));
  const series = prices.map((v, i) => ({
    at: Date.parse(dates[i]),
    open: v,
    close: v,
    fast: avg(i + 1, 5),
    slow: avg(i + 1, 20),
  }));
  const pct20 = period(20);
  // Korgen från Rust är en kumulativ procentserie med gemensamt startdatum.
  const index = basket.map((p) => 1 + p / 100);
  const aligned = index.length === n && index.every(valid);
  const relative20 = aligned && pct20 !== null ? pct20 - change(index[n - 1], index[n - 21]) : null;
  const peak = Math.max(...prices.slice(-20)),
    trough = Math.min(...prices.slice(-20));
  const returns = prices
    .slice(1)
    .map((v, i) => change(v, prices[i]))
    .slice(-20);
  const avgReturn = mean(returns);
  const volatility =
    returns.length === 20
      ? Math.sqrt(returns.reduce((v, r) => v + (r - avgReturn) ** 2, 0) / 19)
      : null;
  const fast = avg(n, 5),
    slow = avg(n, 20);
  // Jämför samma läge vid start, följ fem avslutade handelsdagar utan överlapp.
  // Börja tidigast efter 20 stängningar. Ingen del av sista perioden fylls ut.
  const windows: number[] = [];
  if (slow !== null && fast !== null) {
    for (let i = 19; i + 5 < n; i += 5) {
      const wasAbove = avg(i + 1, 5)! > avg(i + 1, 20)!;
      if (wasAbove === fast > slow) windows.push(change(prices[i + 5], prices[i]));
    }
  }
  windows.sort((a, b) => a - b);
  const size = windows.length;
  const history =
    size < 10
      ? null
      : {
          size,
          positive: windows.filter((r) => r > 0).length,
          median: (windows[Math.floor((size - 1) / 2)] + windows[Math.floor(size / 2)]) / 2,
          worst: windows[0],
        };
  return {
    asOf: dates[n - 1],
    series: series.slice(-60),
    size,
    history,
    last,
    fast,
    slow,
    pct5: period(5),
    pct20,
    relative20,
    peak: n >= 20 ? peak : null,
    trough: n >= 20 ? trough : null,
    volatility,
    fromPeak: n >= 20 ? change(last, peak) : null,
  };
}

// En lång position. Alla belopp och avgifter avrundas till hela ören per sida.
// Kostnadsantagandena gäller kalkylen. De ändrar aldrig någon simulator.
export function scenario(
  entry: number,
  budget: number,
  down: number,
  up: number,
  fee: number,
  bps: number,
) {
  if (
    ![entry, budget, down, up, fee, bps].every(Number.isFinite) ||
    entry < 0.01 ||
    entry > 1e8 ||
    budget < 1 ||
    budget > 1e6 ||
    down <= 0 ||
    down >= 100 ||
    up <= 0 ||
    up > 500 ||
    fee < 0 ||
    fee > 10000 ||
    bps < 0 ||
    bps > 1000 ||
    !Number.isInteger(bps)
  )
    return null;
  const fixed = Math.round(fee * 100),
    cents = Math.round(entry * 100);
  const buy = Math.ceil((cents * (10000 + bps)) / 10000);
  const sell = (exit: number) => Math.floor((exit * (10000 - bps)) / 10000);
  const qty = Math.floor((Math.round(budget * 100) - fixed) / buy);
  if (qty < 1) return null;
  const paid = qty * buy + fixed;
  const net = (exit: number) => (sell(exit) * qty - paid - fixed) / 100;
  const lower = Math.floor((cents * (100 - down)) / 100),
    upper = Math.ceil((cents * (100 + up)) / 100);
  const floor = Math.ceil((Math.ceil((paid + fixed) / qty) * 10000) / (10000 - bps));
  const loss = net(lower),
    gain = net(upper);
  return {
    qty,
    paid: paid / 100,
    flat: net(cents),
    breakEven: floor / 100,
    lower: lower / 100,
    upper: upper / 100,
    loss,
    gain,
    ratio: gain > 0 && loss < 0 ? gain / -loss : null,
  };
}

export function asOfQuote(
  q: { at: number; retrieved: number; freshness: string; pairAt: number | null },
  state: string,
  now: number,
) {
  const recent = (t: number | null, threshold: number) =>
    t !== null && Number.isSafeInteger(t) && t <= now && now - t <= threshold;
  const live =
    state === "active" &&
    q.freshness === "realtime" &&
    recent(q.at, 30000) &&
    recent(q.retrieved, 89999);
  return {
    live,
    pair: live && recent(q.pairAt, 30000),
    label:
      q.freshness === "closed"
        ? "Stängd marknad"
        : live
          ? "Verifierad realtid"
          : q.freshness === "unverified"
            ? "Ej verifierad"
            : "Ögonblicksbild",
  };
}
