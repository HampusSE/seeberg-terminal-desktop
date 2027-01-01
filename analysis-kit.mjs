// Public, instrument-bound evidence. No account, journal, position or model access.
import { z } from "zod";
import { stocks } from "./public/market.mjs";
import { stockholm } from "./public/decision.mjs";
import { profiles } from "./public/profiles.mjs";
import { outline } from "./public/valuation.mjs";
import { marketQuestion } from "./chat-scope.mjs";
import { broadPlan } from "./market-chat.mjs";
import { buildPrompt } from "./research.mjs";
import { check } from "./simulation.mjs";
import { reports } from "./radar.mjs";
import { collect } from "./sources.mjs";
import { listHeadlines, openMarket } from "./market-link.mjs";
import { extractCase, requestResearch, historyReview } from "./evidence.mjs";

const minute = 60000;
const id = z.string().regex(/^[1-9]\d{0,14}$/);
const request = z.strictObject({ book: id });
const form = request.extend({
  book: z.union([id, z.literal("")]),
  compare: z
    .array(id)
    .min(2)
    .max(12)
    .refine((a) => a.length === new Set(a).size)
    .optional(),
  market: z.boolean().optional(),
  provider: z.string().min(1).max(24),
  model: z.string().max(150),
  question: z.string().max(1000),
  sources: z.string().max(3500),
  preset: z.enum(["company", "valuation", "earnings", "catalyst", "intraday", "challenge", "long"]),
  risk: z.string().refine((v) => Object.hasOwn(profiles, v)),
  automatic: z.boolean(),
});
const stamp = (t, at) => Number.isSafeInteger(t) && t > 0 && t <= at;
const finite = Number.isFinite;
const round = (n) => Number(n.toFixed(4));
const date = (d) =>
  typeof d === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  finite(Date.parse(d)) &&
  new Date(d).toISOString().slice(0, 10) === d;
const lines = (a) => a.filter(Boolean).join(" · ");
const metric = (label, v, unit = "") => (finite(v) ? label + " " + round(v) + unit : null);
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function noticesFor(row, feed, cut) {
  // Require the company name as full words. A short ticker alone is too ambiguous.
  const norm = (s) =>
    " " +
    s
      .toLowerCase()
      .replace(/[^\p{L}\d]+/gu, " ")
      .trim() +
    " ";
  const name = norm(row.name.replace(/ [ABCD]$/, ""));
  if (name.trim().length < 5 || !["XSTO", "FNSE"].includes(row.venue)) return [];
  const group = feed?.groups.find((g) => g.key === (row.venue === "XSTO" ? "main" : "first"));
  if (!stamp(group?.fetched, cut) || cut - group.fetched > 5 * minute) return [];
  return group.stories
    .filter((s) => stamp(s.at, cut) && stamp(s.updated, cut) && norm(s.title).includes(name))
    .slice(0, 3);
}

export function evidence(row, raw, cut, feed, reason) {
  const { name, ticker, book, venue, currency } = row;
  const facts = [],
    gaps = [];
  const observed = raw?.observed;
  const base = "https://www.avanza.se/aktier/om-aktien.html/" + book;
  const put = (id, type, title, text, at, source = "Avanza", url = base) =>
    facts.push({ id, type, title, text, at, source, url });
  let q, news, verified;
  if (raw) {
    try {
      news = listHeadlines(raw, row, cut).news;
      verified = raw;
      if (currency === "SEK") q = extractCase(raw, { id: ticker, book, name }, cut);
    } catch {
      if (!verified) gaps.push("Avanzas bolagssida kunde inte matchas mot aktieslag och tid.");
    }
  } else if (reason) gaps.push(reason);
  const x = verified;
  const useList =
    stamp(row.time, cut) && finite(row.price) && row.price > 0 && (!q || row.time > q.at);
  const last = useList ? row.price : q?.last,
    at = useList ? row.time : q?.at;
  if (finite(last)) {
    put(
      "M1",
      "market",
      "Senaste avslut",
      lines([
        last + " " + currency,
        useList ? "Marknadslista, realtid ej styrkt" : q.status,
        row.time === at && row.price === last && metric("Dagens förändring", row.day, " %"),
        !useList && q?.spread && metric("Spread vid hämtningen", q.spread.bps, " bps"),
      ]),
      at,
    );
    if (cut - at > 4 * 86400000) gaps.push("Senaste avslut är mer än fyra dygn gammalt.");
  } else gaps.push("Kurs med kontrollerbar tid saknas.");
  const ratios = q?.ratios;
  const multiples = lines([
    metric("P/E", ratios?.priceEarningsRatio ?? row.pe),
    metric("P/B", ratios?.priceBookRatio),
    metric("Nettoskuld/EBITDA", ratios?.netDebtEbitdaRatio),
    metric("ROE (kvot)", ratios?.returnOnEquity),
    metric("ROCE (kvot)", ratios?.returnOnCapitalEmployed),
    metric("Direktavkastning", row.yield, " %"),
    q?.nav && metric("Substansrabatt " + q.nav.date, q.nav.discount, " %"),
  ]);
  if (multiples)
    put("M2", "market", "Nyckeltal", multiples, Math.max(q?.observed || 0, row.listAt || 0));
  const history = x && (q?.history ?? historyReview(x.daily, observed));
  if (history)
    put(
      "M3",
      "market",
      "Kurshistorik",
      lines([
        "Till och med " + history.through,
        metric("5 handelsdagar", history.five, " %"),
        metric("20 handelsdagar", history.twenty, " %"),
        metric("Från periodens högsta", history.fromHigh, " %"),
      ]),
      observed,
    );
  if (row.fund && stamp(row.listAt, cut)) {
    const f = row.fund,
      review = outline(row);
    const metrics = lines([
      metric("ROE", f.roe, " %"),
      metric("ROCE", f.roce, " %"),
      metric("Vinstmarginal", f.margin, " %"),
      metric("Nettoskuld/EBITDA", f.debt),
      metric("EV/EBIT", f.evEbit),
      metric("Rörelsekassaflöde/positiv nettovinst", review.conversion),
      metric("Utdelningsandel", f.payout, " %"),
      metric("Blankning enligt Avanza", f.shorts, " %"),
      metric("Ägare hos Avanza", f.owners),
      metric("Ägarförändring 1 månad", f.ownersMonth, " %"),
      review.coherent && metric("Vinst per aktie i listan", f.eps),
    ]);
    if (metrics)
      put(
        "M4",
        "market",
        "Bolagets nyckeltal i aktielistan",
        metrics +
          ". Rapportperiod och redovisningsvaluta behöver kontrolleras. Rörelsekassaflödet är före investeringar.",
        row.listAt,
        "Avanza · publik lista",
      );
  }
  const r = x && reports(x, observed);
  if (!r?.rows.length) gaps.push("Inga rapportutdrag tillgängliga.");
  else
    for (const [i, v] of r.rows.entries()) {
      put(
        "R" + (i + 1),
        "reports",
        v.period + " · rapportutdrag",
        clip(v.items.map((f) => f.text).join("\n"), 1900),
        observed,
      );
    }
  const stories = collect([...(news?.stories ?? []), ...noticesFor(row, feed, cut)]).stories;
  for (const [i, v] of stories.entries()) {
    put(
      "N" + (i + 1),
      "news",
      v.title,
      v.publisher.startsWith("Nasdaq ")
        ? "Namnträff i börsmeddelanden, kontrollera utgivaren"
        : "Bolagsflöde, endast rubrik",
      v.at,
      v.publisher,
      v.url && v.url.length <= 350 ? v.url : null,
    );
  }
  if (!news?.stories.length) gaps.push("Bolagsflödet saknar verifierade rubriker.");
  const event = (x?.events ?? [])
    .filter(
      (e) =>
        e.isConfirmed === true &&
        ["ANNUAL_REPORT", "INTERIM_REPORT"].includes(e.type) &&
        date(e.date) &&
        e.date >= stockholm(cut),
    )
    .map((e) => e.date)
    .sort()[0];
  const next = date(row.report) && row.report >= stockholm(cut) ? row.report : null;
  if (event && next && event !== next)
    gaps.push("Olika rapportdatum i listan och på bolagssidan. Kontrollera hos bolaget.");
  if (next || event)
    put(
      "E1",
      "events",
      "Planerat rapportdatum",
      lines([event && "Bolagssida " + event, next && "Lista " + next]),
      Math.max(x?.observed || 0, row.listAt || 0),
    );
  for (const [k, v] of [
    ["announced", "Annonserad utdelning"],
    ["historical", "Tidigare utdelning"],
  ]) {
    const d = x?.dividends?.[k]
      ?.filter(
        (t) =>
          date(t?.exDate) &&
          finite(t.amount) &&
          t.amount >= 0 &&
          /^[A-Z]{3}$/.test(t.currencyCode) &&
          (k === "announced" ? t.exDate >= stockholm(cut) : t.exDate < stockholm(cut)),
      )
      .sort((a, b) => a.exDate.localeCompare(b.exDate));
    const pick = k === "announced" ? d?.[0] : d?.at(-1);
    if (pick)
      put(
        k === "announced" ? "E2" : "E3",
        "events",
        v,
        pick.amount + " " + pick.currencyCode + " per aktie · X-dag " + pick.exDate,
        observed,
      );
  }
  return {
    book,
    ticker,
    name,
    venue,
    currency,
    cut,
    observed: x?.observed ?? null,
    listAt: row.listAt ?? null,
    facts,
    gaps,
  };
}
async function readPublic(root, book) {
  const client = await openMarket(root);
  let timer;
  try {
    return await Promise.race([
      requestResearch(client, book, true),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error("timeout")), 18000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    await client.close().catch(() => {});
  }
}

export function analysisKit({
  root,
  models,
  blocked,
  read = readPublic,
  clock = Date.now,
  onEvidence,
}) {
  let list, feed, active, queued;
  const cache = new Map();
  function identify(book, at) {
    const fixed = stocks.find((s) => s.book === book);
    const listed = list?.rows.find((r) => r.book === book);
    if (fixed && listed)
      check(
        fixed.name.toUpperCase() === listed.name.toUpperCase() &&
          listed.currency === "SEK" &&
          listed.venue === "XSTO",
        "Kontrollera aktieslaget i marknadslistan.",
      );
    const fresh = list && !list.stale && stamp(list.fetched, at) && at - list.fetched < 90000;
    if (listed && fresh && listed.ticker && /^[A-Z]{3}$/.test(listed.currency))
      return { ...listed, listAt: list.fetched };
    check(fixed, "Uppdatera marknadslistan för att bekräfta aktien.");
    return { book, name: fixed.name, ticker: fixed.id, venue: "XSTO", currency: "SEK" };
  }
  async function load(book) {
    const now = clock();
    const row = identify(book, now);
    const cached = cache.get(book);
    if (
      cached &&
      now >= cached.at &&
      now - cached.at < minute &&
      (!cached.raw || now - cached.raw.retrieved < 90000)
    )
      return evidence(row, cached.raw, now, feed, cached.reason);
    if (active) {
      queued = book;
      if (active.book === book) return active.task;
      // Coalesce rapid changes. Only the last requested book is read after the current one.
      await active.task.catch(() => {});
      check(queued === book, "Bolagsvalet ändrades. Hämta på nytt.");
      return load(book);
    }
    if (!root || blocked())
      return evidence(
        row,
        null,
        now,
        feed,
        !root
          ? "Avanza MCP är inte anslutet."
          : "Ett annat uppslag pågår. Försök igen om en stund.",
      );
    const task = (async () => {
      let raw, reason;
      try {
        raw = await read(root, book);
      } catch {
        reason = "Bolagssidan svarade inte. Bara tillgängliga uppgifter visas.";
      }
      const at = clock();
      cache.set(book, { raw, reason, at });
      if (cache.size > 20) cache.delete(cache.keys().next().value);
      const selected = identify(book, at);
      if (raw && onEvidence) {
        try {
          const headlines = listHeadlines(raw, selected, at).news?.stories ?? [];
          const summary = reports(raw, raw.observed).rows;
          onEvidence(selected, headlines, summary);
        } catch {
          /* En otillgänglig källa får inte stoppa de andra. */
        }
      }
      return evidence(selected, raw, at, feed, reason);
    })();
    active = { book, task };
    try {
      return await task;
    } finally {
      active = null;
    }
  }
  return {
    record(action, value) {
      if (action === "stockholm") list = value;
      if (action === "notices") feed = value;
    },
    async handle(action, args) {
      const validated = (action === "context" ? request : form).safeParse(args);
      check(validated.success, "Kontrollera bolag och analysmall.");
      const input = validated.data;
      if (action === "context") return load(input.book);
      check(
        action === "prepare" && models.list.some((p) => p.id === input.provider),
        "Okänd AI-tjänst.",
      );
      const market = input.market ?? (!input.compare && marketQuestion(input.question));
      if (!input.book || market || input.compare) {
        check(!(input.compare && (market || input.book)), "Kontrollera urvalet.");
        const cut = clock();
        const broad = broadPlan(
          { ...input, market, sources: market && input.book ? "" : input.sources },
          list,
          cut,
          (row) => noticesFor(row, feed, cut),
        );
        check(broad.text.length <= 48000, "Underlaget är för långt. Korta frågan eller urvalet.");
        return { ...models.prepare(null, input, broad.text), ...broad };
      }
      const packet = input.automatic ? await load(input.book) : null;
      const row = identify(input.book, clock());
      if (packet)
        check(
          packet.name === row.name &&
            packet.venue === row.venue &&
            packet.currency === row.currency,
          "Aktien ändrades. Granska på nytt.",
        );
      const instrument = { book: row.book, name: row.name, id: row.ticker, venue: row.venue };
      const text = buildPrompt({
        ...input,
        context: { market: { id: row.ticker }, time: clock() },
        instrument,
        packet,
      });
      check(text.length <= 48000, "Underlaget är för långt. Korta dina egna utdrag.");
      const plan = models.prepare(null, input, text);
      return { ...plan, packet, instrument };
    },
  };
}
