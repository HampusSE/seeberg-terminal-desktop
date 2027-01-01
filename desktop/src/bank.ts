import { call, date, time, num } from "./data";
export const read = <T>(cmd: string, args: Record<string, unknown> = {}) =>
  call<T>("hub/" + cmd, args);
export type Type = "STOCK" | "FUND" | "INDEX" | "EXCHANGE_TRADED_FUND";
export const types = {
  STOCK: "Aktier",
  FUND: "Fonder",
  EXCHANGE_TRADED_FUND: "ETF",
  INDEX: "Index",
};
export type Hit = { type: Type; book: string; title: string; country?: string; currency?: string };
export type Search = { hits: Hit[]; count: number | null; complete: boolean };
export type Bar = { timestamp: number; close: number; open?: number; high?: number; low?: number };
type Side = { price: number; volume: number };
type Weight = { label: string; value: number };
export type Info = {
  access?: "session" | "public";
  type: Type;
  book: string;
  name: string;
  ticker?: string;
  exchange?: string;
  currency: string;
  last: number;
  change?: number;
  at?: number;
  asOf: number;
  navDate?: string;
  freshness: string;
  span?: string;
  bars: Bar[];
  bid?: number;
  ask?: number;
  pairAt?: number;
  volume?: number;
  vwap?: number;
  sma5?: number;
  sma20?: number;
  rsi?: number;
  pe?: number;
  pb?: number;
  benchmark?: string;
  fee?: number;
  risk?: string | number;
  portfolioDate?: string;
  weights?: Weight[];
  sectors?: Weight[];
  changes?: Record<string, number | null>;
  constituents?: { book: string; name: string; change: number | null }[];
  reports?: { year: number; period: string; text?: string }[];
  newsAt?: number;
  newsStale?: boolean;
  news?: { at: number; title: string; source: string; url?: string }[];
  events?: { label: string; date: string }[];
  depth?: { at: number; levels: { buySide?: Side; sellSide?: Side }[] };
};
type Account = {
  account: string;
  bankId?: string;
  kind?: string;
  name?: string;
  cashSek: number;
  availableWithoutCreditSek: number | null;
  holdingsSek: number;
  totalSek: number;
  bankValueSek: number | null;
  count: number;
};
type Holding = {
  id: string;
  account: string;
  name: string;
  type: string;
  book?: string;
  quantity: number;
  valueSek: number;
  sector?: string;
  country?: string;
  averageCostSek: number | null;
  costSek: number | null;
  unrealizedSek: number | null;
};
export type Portfolio = {
  observed: number;
  accounts: Account[];
  positions: Holding[];
  performance: { account: string; period: string; sek: number }[];
  transactions?: {
    id: string;
    account: string;
    date: string;
    type: string;
    name?: string;
    amount: number | null;
    quantity: number | null;
    fee: number | null;
  }[];
  history: boolean;
  watch: boolean;
  lists?: { id: string; books: string[] }[];
  partialLists: boolean;
  visibleTypes?: Record<string, Type>;
  listIssue?: "menu" | "unknown" | "limited" | "denied" | "format" | "timeout" | "other";
};
export type Capacity = { limit: number; minimum: number; fits: boolean };
export type JobPlan = {
  book: string;
  start: number;
  end: number;
  capital: number;
  duration: number;
  name?: string;
};
type CheckTime = { at: number; traded: number | null; seconds: number | null };
export type Job = {
  checks: (CheckTime & { reason: string; flagged: boolean })[];
  reference?: CheckTime;
  capacity?: Capacity;
  decision?: string;
  state: string;
  plan: JobPlan;
  reason: string;
  skipped: number;
  count: number;
  next: number;
  paper?: {
    cashSek: number;
    quantity: number;
    pnlSek: number;
    equitySek: number;
    fills: { side: string; priceSek: number; quantity: number; at: number }[];
  };
};
export type Session = {
  lastStep?: string;
  panel?: string | null;
  state: string;
  configured: boolean;
  probe?: boolean;
  id?: string;
  until?: number;
  accounts?: { index: number; label: string; count: number }[];
  portfolio?: Portfolio;
  job?: Job;
  trialResult?: Job;
  scanResult?: Scan;
  scan?: Scan;
};
type ScanLedger = {
  id: "cross" | "breakout" | "recovery";
  stopped: boolean;
  position?: string;
  fees: number;
  feesIfClosed: number;
  slippage?: number;
  markedAt?: number;
  cash: number;
  pnl: number;
  quantity: number;
  fills: {
    side: string;
    name: string;
    book: string;
    at: number;
    qty: number;
    price: number;
    fee: number;
    cause?: string;
    traded?: number;
    signalAt?: number;
    delayMs?: number;
    spread?: number;
    slippage?: number;
    quoted?: number;
  }[];
};
export type Scan = ScanLedger & {
  ledgers?: ScanLedger[];
  held: boolean;
  slower: number;
  reason: string;
  deferred: number;
  attempts: number;
  verified: number;
  next: number;
  history: {
    at: number;
    name?: string;
    book?: string;
    listAge?: number;
    retryAt?: number;
    decisions?: string[];
    following?: boolean;
    lowerUntil?: number;
    age?: number;
    pairAge?: number;
    bid?: number;
    ask?: number;
    expired?: boolean;
    reason: string;
    verified: boolean;
  }[];
  state: string;
  plan: {
    capital: number;
    start: number;
    end: number;
    compare?: boolean;
    feeMode?: "zero" | "base";
    wait?: number;
    slip?: number;
  };
  at?: number;
  name?: string;
  checks: number;
  eligible?: number;
};
export type Ticket = {
  token: string;
  expires: number;
  account: string;
  name: string;
  price: number;
  fee: number;
  quantity: number;
  side: string;
  gross: number;
  net: number;
  observed: number;
  last: number;
  asOf: number;
};
export const kr = (n?: number | null) => (n == null ? "–" : num(n) + " kr");
export const stamp = (n?: number) => (n ? date(n, true) + " " + time(n, true) : "–");
export const spans: Record<string, string> = {
  today: "1 d",
  one_week: "1 v",
  one_month: "1 mån",
  three_months: "3 mån",
  one_year: "1 år",
  five_years: "5 år",
};
export const positions = {
  STOCK: "Aktie",
  FUND: "Fond",
  EXCHANGE_TRADED_FUND: "ETF",
  INDEX: "Index",
};
export type GoTo = (type: Type, book: string) => void;
export const typesafe = (s: string): s is Type => Object.hasOwn(types, s);
export const sample: Hit[] = [
  { type: "STOCK", book: "5247", title: "Investor B", currency: "SEK" },
  { type: "FUND", book: "878733", title: "Avanza Global", currency: "SEK" },
  { type: "STOCK", book: "4478", title: "NVIDIA", currency: "USD" },
  { type: "EXCHANGE_TRADED_FUND", book: "159464", title: "XACT Norden", currency: "SEK" },
  { type: "INDEX", book: "19002", title: "OMXS30" },
];
