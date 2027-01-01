import { getStock } from "./market.mjs";

// Behåll antal och tidpunkter när vi skiljer kostnader från kursutfall.
export function breakdown(r) {
  const better = r.components.filter((v) => v.edge > 0).length;
  const worse = r.components.filter((v) => v.edge < 0).length;
  const even = r.components.length - better - worse;
  const costEffect = r.benchmark.cost - r.result.cost;
  const before = r.result.net + r.result.cost - (r.benchmark.net + r.benchmark.cost);
  if (before + costEffect !== r.gap || r.components.reduce((s, v) => s + v.edge, 0) !== r.gap)
    throw Error("Delresultaten stämmer inte.");
  return { better, worse, even, costEffect, before };
}

// En möjlig kurs vid oförändrad definition av vinst per aktie. Inga utdelningar.
export function valuation(card, { growth, required, exit }, now) {
  const stock = getStock(card?.id);
  if (!stock || !card.at) return { reason: "Saknas" };
  if (card.id === "INVE B") return { reason: "Substans" };
  if (stock.sector === "Bank") return { reason: "P/B och ROE" };
  if (
    now - card.at > 86400000 ||
    now - card.quoteAt > 7 * 86400000 ||
    card.at > now ||
    card.quoteAt > card.at
  )
    return { reason: "Uppdatera" };
  if (
    ![growth, required, exit].every(Number.isFinite) ||
    growth < -30 ||
    growth > 30 ||
    required < 0 ||
    required > 30 ||
    exit < 1 ||
    exit > 80
  )
    return { reason: "Se antaganden" };
  const pe = card.ratios?.priceEarningsRatio;
  if (!Number.isFinite(pe) || pe <= 0 || pe > 1000) return { reason: "P/E saknas" };
  const ratio = (1 + growth / 100) / (1 + required / 100);
  const gap = 100 * ((ratio ** 5 * exit) / pe - 1);
  const stressed =
    100 * ((((1 + (growth - 3) / 100) / (1 + required / 100)) ** 5 * (exit * 0.8)) / pe - 1);
  const hurdle = 100 * ((1 + required / 100) * (pe / exit) ** 0.2 - 1);
  return { gap, stressed, hurdle };
}
export function rankCards(cards, settings, now) {
  return cards
    .map((c) => ({ ...c, case: valuation(c, settings, now) }))
    .sort((a, b) => {
      const [x, y] = [a.case.stressed, b.case.stressed];
      return (
        (x == null || y == null ? Number(x == null) - Number(y == null) : y - x) ||
        Number(a.book) - Number(b.book)
      );
    });
}
