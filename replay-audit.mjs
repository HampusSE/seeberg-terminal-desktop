// Alternate exactly one input. Each variant keeps its own positions and cash
// so a fee can change integer size, a later limit, or whether a trade occurs.
import { check } from "./engine.mjs";
const cents = (x) => Math.round(x * 100);
export function scenarios(plan) {
  if (plan.mode !== "exercise" || plan.stress !== "recorded") return [];
  return [
    ["fee", { ...plan, feeMode: plan.feeMode === "base" ? "zero" : "base" }],
    ["slip", { ...plan, slip: plan.slip ? 0 : 5 }],
    ["wait", { ...plan, wait: plan.wait ? 0 : 60 }],
  ];
}
function different(a, b) {
  if (
    a.pending !== b.pending ||
    a.position?.qty !== b.position?.qty ||
    a.net !== b.net ||
    a.cash !== b.cash ||
    a.signal?.queued !== b.signal?.queued ||
    a.stopped !== b.stopped
  )
    return true;
  return ["side", "book", "qty", "price", "fee", "signalAt"].some(
    (k) => a.fill?.[k] !== b.fill?.[k],
  );
}
// Independently reconcile each cash flow in öre. A mark for an open position
// is never treated as realized cash, and slippage is already in the price.
export function summarizeLedger(id, plan, frames, base) {
  check(
    frames.length > 0 && frames.length === base.length,
    "Olika antal observationer i övningen.",
  );
  let cash = plan.capital * 100,
    fee = 0,
    slippage = 0,
    realized = 0,
    peak = cash,
    drawdown = 0,
    closed = 0,
    buys = 0,
    old = 0,
    signals = 0;
  let firstDifference = null,
    position;
  for (const [i, t] of frames.entries()) {
    const ref = base[i];
    check(
      t.at === ref.at && t.fetched === ref.fetched && t.signal?.book === ref.signal?.book,
      "Olika signaler i övningen.",
    );
    if (t.signal) signals++;
    if (!firstDifference && different(ref, t)) firstDifference = t.at;
    const f = t.fill;
    if (f) {
      const paid = cents(f.fee),
        amount = cents(f.price) * f.qty;
      check(
        f.at === t.fetched &&
          f.signalAt <= f.at &&
          Number.isSafeInteger(amount) &&
          amount > 0 &&
          paid >= 0 &&
          Number.isSafeInteger(f.qty) &&
          f.qty > 0,
        "Ogiltig affär i övningen.",
      );
      fee += paid;
      slippage += cents(f.slippage);
      if (f.side === "buy") {
        check(
          !position &&
            f.at > f.signalAt &&
            Number.isSafeInteger(f.lastTrade) &&
            f.lastTrade <= f.at,
          "Ogiltigt köp i övningen.",
        );
        buys++;
        if (f.lastTrade <= f.signalAt) old++;
        position = { qty: f.qty, book: f.book, cost: amount + paid };
        cash -= position.cost;
      } else {
        check(
          f.side === "sell" && position?.qty === f.qty && position.book === f.book,
          "Försäljningen saknar ett köp.",
        );
        const result = amount - paid - position.cost;
        check(cents(f.result) === result, "Nettot i försäljningen avviker.");
        closed++;
        cash += amount - paid;
        realized += result;
        position = undefined;
      }
    }
    check(
      cash >= 0 && cents(t.cash) === cash && t.position?.qty === position?.qty,
      "Övningskassan stämmer inte.",
    );
    if (!position) check(cents(t.net) === realized, "Övningsresultatet stämmer inte.");
    const equity = plan.capital * 100 + cents(t.net);
    peak = Math.max(peak, equity);
    drawdown = Math.max(drawdown, peak - equity);
  }
  const last = frames.at(-1),
    net = cents(last.net);
  check(
    buys === closed + Number(!!position) && buys <= signals,
    "Antalet övningsaffärer stämmer inte.",
  );
  return {
    id,
    feeMode: plan.feeMode,
    slip: plan.slip,
    wait: plan.wait,
    signals,
    buys,
    closed,
    old,
    pending: !!last.pending,
    stopped: !!last.stopped,
    open: !!position,
    fees: fee / 100,
    slippage: slippage / 100,
    realized: realized / 100,
    unrealized: position ? (net - realized) / 100 : null,
    cash: cash / 100,
    net: net / 100,
    drawdown: drawdown / 100,
    firstDifference,
  };
}
