import { invoke } from "@tauri-apps/api/core";
export type Story = { key: string; title: string; publisher: string; theme: string; at: number };
type Ratios = {
  priceEarningsRatio: number | null;
  priceBookRatio: number | null;
  returnOnEquity: number | null;
  returnOnCapitalEmployed: number | null;
  netDebtEbitdaRatio: number | null;
};
type Card = {
  at: number;
  last: number | null;
  quoteAt: number | null;
  ratios: Ratios | null;
  event: string | null;
  newsAt?: number | null;
  newsOk?: boolean | null;
  news: Story[];
};
export type Prices = {
  last: number;
  daily: number;
  change: number;
  low: number;
  high: number;
  drawdown: number;
  volatility: number;
  values: number[];
};
export type Stock = {
  name: string;
  id: string;
  sector: string;
  book: string;
  prices: Prices | null;
  card: Card | null;
};
type Result = { pct: number; drawdown: number; orders: number };
type Run = {
  period: { id: string; from: string; to: string };
  result: Result;
  benchmark: Result;
  c: { fee: number; bps: number };
  passed: boolean;
};
export type Market = {
  rows: Stock[];
  dates: string[];
  basket: number[];
  partial: boolean;
  study: { runs: Run[]; passed: boolean } | null;
};
export type Payload = { market: Market; online: boolean };
export const ranges = [
  [1, "1 mån"],
  [3, "3 mån"],
  [6, "6 mån"],
  [12, "1 år"],
  [36, "3 år"],
  [0, "Max"],
] as const;
export const getData = (months: number) => invoke<Payload>("desk_snapshot", { months });
export type Article = { id: number; site: string };
export async function openSource(book: string, key?: string, link?: string, articleOnly = false) {
  if (document.querySelector(".bankwindow,.reader-pane")) throw Error("Stäng den öppna vyn först.");
  const item = await invoke<Article | null>("open_source", { book, key, link, articleOnly });
  if (item) window.dispatchEvent(new CustomEvent("article-open", { detail: item }));
}
export const readArticle = (url: string) =>
  openSource("", undefined, url, true).catch(() =>
    window.dispatchEvent(new Event("article-error")),
  );
export const call = <T = unknown>(action: string, args: Record<string, unknown> = {}) =>
  invoke<T>("desk_call", { action, args });
export type Target = {
  tool: string;
  book: string;
  source?: string;
  preset?: string;
  n: number;
  comparison?: string[];
};
export type Go = (tool: string, book?: string, source?: string, preset?: string) => void;
const formatters = [0, 1, 2].map(
  (n) => new Intl.NumberFormat("sv-SE", { minimumFractionDigits: n, maximumFractionDigits: n }),
);
export const num = (v?: number | null, digits = 2) =>
  v == null ? "–" : formatters[digits].format(v);
export const pct = (v?: number | null, digits = 2) =>
  v == null ? "–" : (v > 0 ? "+" : "") + num(v, digits) + " %";
export const tone = (v?: number | null) => (!v ? "" : v > 0 ? "gain" : "loss");
const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", ...opts });
const long = fmt({ day: "numeric", month: "short", year: "numeric" }),
  short = fmt({ day: "numeric", month: "short" }),
  clock = fmt({ hour: "2-digit", minute: "2-digit" }),
  month = fmt({ month: "short" }),
  seconds = fmt({ hour: "2-digit", minute: "2-digit", second: "2-digit" });
export function date(v?: string | number | null, brief = false) {
  return v ? (brief ? short : long).format(new Date(v)).replaceAll(".", "") : "–";
}
export function time(v: number, full = false) {
  return (full ? seconds : clock).format(v);
}
export const label = (v: string, n: number) =>
  n < 175
    ? date(v, true)
    : n > 400
      ? v.slice(0, 4) + "-" + v.slice(5, 7)
      : month.format(new Date(v)).replace(".", "");
export type Tool = (tool: string, book?: string, key?: string) => void;
export const performance = (values: number[]) => values.map((v) => 100 * (v / values[0] - 1));
export function news(rows: Stock[]) {
  const items = new Map<string, Story & { stock: Stock }>();
  for (const stock of rows)
    for (const story of stock.card?.news ?? [])
      if (!items.has(story.key)) items.set(story.key, { ...story, stock });
  return [...items.values()].sort((a, b) => b.at - a.at || a.key.localeCompare(b.key));
}
