// Endast den privata skrivbordsprocessen. Ingen HTTP-väg eller generell MCP-proxy.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { continuousTrial } from "./minutes.mjs";
import { stocks } from "./public/market.mjs";
import { check, Problem } from "./engine.mjs";
import { openMarket, normalize } from "./market-link.mjs";

const approved = {
  watch_preview: [false, false, false],
  watch_start: [false, true, true],
  watch_status: [true, true, false],
  watch_stop: [false, true, false],
  stock_research: [true, true, true],
  paper_replay: [true, true, true],
};
const closed = new Set(["closed", "finished", "expired", "stopped", "error"]);
const known = new Set([
  ...closed,
  "preview",
  "starting",
  "login",
  "active",
  "waiting",
  "stopping",
  "interrupted",
]);
const selection = z
  .strictObject({
    book: z.enum(stocks.map((s) => s.book)),
    minutes: z.union([z.literal(2), z.literal(10), z.literal(30)]),
    mode: z.enum(["observe", "paper"]),
    capitalSek: z.int().min(1000).max(1000000).optional(),
  })
  .refine((v) => (v.mode === "paper") === (v.capitalSek !== undefined));
const parse = (schema, value) => {
  const parsed = schema.safeParse(value);
  check(parsed.success, "Kontrollera bolag, läge, tid och fiktiv kassa.");
  return parsed.data;
};
const entry = z.strictObject({ id: z.uuid(), input: selection, at: z.int().positive() });
const stockOf = (book) => stocks.find((s) => s.book === book);
const preset = {
  fast: 5,
  slow: 20,
  feeBps: 10,
  minFeeSek: 1,
  slippageBps: 5,
  positionPct: 25,
  stopPct: 1,
  maxFills: 10,
};
const planFor = (input) => ({ ...input, login: "bankid" });
const validNumber = (x) => (Number.isFinite(x) ? x : null);
const positive = (x) => (Number.isFinite(x) && x > 0 ? x : null);
const recent = (t, now, limit) => Number.isSafeInteger(t) && t > 0 && t <= now && now - t <= limit;
const kroner = z.number().finite().nonnegative();
const paperSchema = z.object({
  simulated: z.literal(true),
  capitalSek: kroner,
  cashSek: kroner,
  quantity: z.int().nonnegative(),
  markedAt: z.int().positive().nullable(),
  lastSek: kroner.nullable(),
  equitySek: kroner,
  pnlSek: z.number().finite(),
  stopped: z.boolean(),
  fills: z
    .array(
      z.object({
        at: z.int().positive(),
        side: z.enum(["buy", "sell"]),
        priceSek: kroner.positive(),
        quantity: z.int().positive(),
        feeSek: kroner,
      }),
    )
    .max(10),
});
// Stäm av avrundning, kontantflöden och kvarvarande innehav i öre innan resultat visas.
function result(raw, input, start, until) {
  const p = parse(paperSchema, raw);
  const cents = (x) => Math.round(x * 100);
  const valid = (x) => Number.isSafeInteger(cents(x)) && Math.abs(cents(x) - x * 100) < 0.00001;
  let cash = input.capitalSek * 100,
    qty = 0,
    previous = start - 1;
  const verify = (b) => check(b, "Det fiktiva kontot kunde inte stämmas av.");
  verify(
    input.mode === "paper" &&
      p.capitalSek === input.capitalSek &&
      [p.cashSek, p.equitySek, p.pnlSek].every(valid),
  );
  for (const f of p.fills) {
    verify(f.at > previous && f.at <= until && valid(f.priceSek) && valid(f.feeSek));
    const amount = f.quantity * cents(f.priceSek);
    verify(
      Number.isSafeInteger(amount) &&
        cents(f.feeSek) === Math.max(100, Math.ceil((amount * 10) / 10000)),
    );
    const buy = f.side === "buy";
    verify(
      buy ? qty === 0 && amount + cents(f.feeSek) <= input.capitalSek * 25 : f.quantity === qty,
    );
    cash += (buy ? -amount : amount) - cents(f.feeSek);
    qty += buy ? f.quantity : -f.quantity;
    verify(cash >= 0 && qty >= 0);
    previous = f.at;
  }
  verify(
    p.markedAt === null
      ? p.lastSek === null && !p.fills.length
      : p.markedAt >= Math.max(start, previous) &&
          p.markedAt <= until &&
          p.lastSek > 0 &&
          valid(p.lastSek),
  );
  verify(
    qty === p.quantity &&
      cash === cents(p.cashSek) &&
      cash + qty * cents(p.lastSek) === cents(p.equitySek) &&
      cents(p.equitySek) - input.capitalSek * 100 === cents(p.pnlSek),
  );
  return p;
}

export function observation(raw, stock, now) {
  check(
    raw.source === "Avanza" &&
      raw.period === "today" &&
      raw.ticker === stock.id &&
      raw.book === stock.book &&
      raw.mic === "XSTO" &&
      raw.currency === "SEK" &&
      raw.name.trim().toUpperCase() === stock.name.toUpperCase(),
    "Fel instrument eller marknad.",
  );
  const q = raw.quote;
  check(
    positive(q?.last) &&
      q.last <= 1e8 &&
      Number.isSafeInteger(q.timeOfLast) &&
      q.timeOfLast > 0 &&
      q.timeOfLast <= now &&
      Number.isSafeInteger(raw.retrieved) &&
      raw.retrieved > 0 &&
      raw.retrieved <= now,
    "Tidsstämpel eller kurs saknas.",
  );
  const fresh = recent(raw.retrieved, now, 89999);
  const snap = fresh ? normalize(raw, stock, now) : null;
  const off = raw.freshness === "closed" || raw.market?.marketOpen === false;
  const verified =
    !off &&
    fresh &&
    snap.status === "Realtid vid hämtning" &&
    q.timeOfLast <= raw.retrieved &&
    recent(q.timeOfLast, now, 30000);
  const pair =
    verified &&
    positive(snap.bid) &&
    positive(snap.ask) &&
    snap.ask > snap.bid &&
    q.updated <= raw.retrieved;
  const minutes = raw.resolution === "minute" ? raw.indicators : null;
  return {
    retrieved: raw.retrieved,
    at: q.timeOfLast,
    last: q.last,
    changePct: validNumber(q.changePercent),
    vwap: positive(q.volumeWeightedAveragePrice),
    bid: pair ? snap.bid / 100 : null,
    ask: pair ? snap.ask / 100 : null,
    pairAt: pair ? q.updated : null,
    freshness: off
      ? "closed"
      : verified
        ? "realtime"
        : !fresh || raw.freshness === "stale"
          ? "stale"
          : "unverified",
    bars: Number.isSafeInteger(minutes?.bars) && minutes.bars > 0 ? minutes.bars : null,
    gapCount:
      Number.isSafeInteger(raw.coverage?.gapCount) && raw.coverage.gapCount >= 0
        ? raw.coverage.gapCount
        : null,
    sma5: positive(minutes?.sma5),
    sma20: positive(minutes?.sma20),
    rsi14: minutes?.rsi14 >= 0 && minutes.rsi14 <= 100 ? validNumber(minutes.rsi14) : null,
    atr14: positive(minutes?.atr14),
  };
}

export function activeDesk({ root, dir, open = openMarket, now = Date.now }) {
  const path = join(dir, "active-watch.json");
  let client,
    methods,
    session,
    review,
    busy = false,
    shuttingDown = false,
    work;
  let state = { state: "idle", linked: !!root };
  // MCP kör bevakningen separat. Efter ett avbrott får endast samma bevakning följas upp.
  if (existsSync(path)) {
    try {
      const saved = entry.parse(JSON.parse(readFileSync(path, "utf8")));
      if (now() - saved.at < 45 * 60000) session = saved;
      else rmSync(path);
    } catch {
      state = { ...state, state: "invalid" };
    }
  }
  async function disconnect() {
    const c = client;
    client = methods = undefined;
    if (c) await c.close().catch(() => {});
  }
  async function request(name, args) {
    check(root, "Koppla in Avanza MCP i terminalens datamapp.");
    try {
      if (!client) {
        client = await open(root);
        check(
          client.getServerVersion()?.name === "avanza-market",
          "Välj en Avanza MCP-marknadsserver.",
        );
        methods = (await client.listTools()).tools;
      }
      const match = methods.filter((tool) => tool.name === name);
      const a = match[0]?.annotations;
      check(
        match.length === 1 &&
          a &&
          a.destructiveHint === false &&
          Object.hasOwn(approved, name) &&
          isDeepStrictEqual([a.readOnlyHint, a.idempotentHint, a.openWorldHint], approved[name]),
        "MCP saknar rätt verktyg eller behörighetsbeskrivning.",
      );
      const response = await client.callTool({ name, arguments: args }, undefined, {
        timeout: ["paper_replay", "stock_research"].includes(name) ? 65000 : 6500,
      });
      check(
        !response.isError && response.structuredContent,
        "Avanza MCP kunde inte bekräfta svaret. Kontrollera anslutningen.",
      );
      return response.structuredContent;
    } catch (error) {
      await disconnect();
      if (error instanceof Problem) throw error;
      throw new Problem("Ingen kontakt med marknadsservern. Försök läsa status igen.");
    }
  }
  async function update(command) {
    const { id, input } = session;
    const r = await request(command, { id });
    check(
      r.id === id && isDeepStrictEqual(r.spec, planFor(input)) && known.has(r.state),
      "Bevakningen matchar inte den granskade planen.",
    );
    // Efter ett tappat startsvar kan MCP ännu visa den gamla planen.
    // Den får inte presenteras som en ny knapp för start.
    const finished = closed.has(r.state);
    const unstarted = r.state === "preview";
    const output = {
      state: unstarted ? "unconfirmed" : r.state,
      linked: true,
      input,
      running: !finished,
      until: Number.isSafeInteger(r.end) ? r.end : null,
    };
    if (r.analysis) {
      try {
        output.quote = observation(r.analysis, stockOf(input.book), now());
        if (r.paper) {
          check(
            Number.isSafeInteger(r.start) && r.end === r.start + input.minutes * 60000,
            "Fel period.",
          );
          output.paper = result(r.paper, input, r.start, Math.min(now(), r.end));
        }
      } catch {
        delete output.quote;
        output.rejected = true;
      }
    }
    if (finished) {
      rmSync(path, { force: true });
      session = undefined;
      await disconnect();
    }
    state = output;
    return state;
  }
  async function execute(command, args) {
    if (command === "view" || command === "stop") {
      parse(z.strictObject({}), args);
      if (session && command === "view" && now() - session.at >= 45 * 60000) {
        // Samma bortre gräns som vid återstart, även efter avbruten kontakt.
        // Rapportera ej bekräftat slut, och gör aldrig ett nytt startförsök.
        const input = session.input;
        rmSync(path, { force: true });
        session = undefined;
        await disconnect();
        state = { state: "unresolved", linked: !!root, input };
      }
      if (session) return update(command === "stop" ? "watch_stop" : "watch_status");
      if (command === "stop" || (review && review.expires <= now())) {
        review = undefined;
        await disconnect();
      }
      return review ? review.view : state;
    }
    check(!session, "En bevakning pågår. Kontrollera status eller avsluta den först.");
    check(
      state.state !== "invalid",
      "Kontrollera filen active-watch.json i datamappen innan ett nytt pass.",
    );
    if (command === "start") {
      const { token } = parse(z.strictObject({ token: z.uuid() }), args);
      check(
        review && review.view.token === token && review.expires > now(),
        "Granska bevakningen på nytt.",
      );
      const current = { id: review.id, input: review.view.input, at: now() };
      review = undefined;
      writeFileSync(path, JSON.stringify(current), { mode: 0o600, flag: "wx" });
      session = current;
      return update("watch_start");
    }
    const input = parse(selection, args);
    review = undefined;
    if (command === "continuous") {
      check(input.mode === "paper", "Välj en fiktiv kassa.");
      try {
        const raw = await request("stock_research", { book: input.book, history: false });
        state = continuousTrial(raw, input, now());
        return state;
      } finally {
        await disconnect();
      }
    }
    if (command === "replay") {
      check(input.mode === "paper", "Välj en fiktiv kassa.");
      const { book, minutes, capitalSek } = input;
      try {
        const r = await request("paper_replay", { book, minutes, capitalSek });
        check(
          r.mode === "historical" &&
            r.book === book &&
            r.name === stockOf(book).name &&
            isDeepStrictEqual(r.model, preset) &&
            Number.isSafeInteger(r.start) &&
            r.end === r.start + minutes * 60000 &&
            r.end <= now() &&
            Number.isSafeInteger(r.observations) &&
            r.observations >= 0 &&
            r.observations <= minutes &&
            r.coverage?.observations === r.observations,
          "Historiken stämmer inte med valet.",
        );
        const complete =
          r.coverage.continuous === true &&
          r.observations === minutes &&
          r.coverage.gapCount === 0 &&
          r.coverage.firstAt === r.start &&
          r.coverage.lastAt === r.end - 60000;
        state = {
          linked: true,
          state: "historical",
          input,
          from: r.start,
          until: r.end,
          observations: r.observations,
          complete,
          paper: complete ? result(r, input, r.start, r.end) : null,
        };
        return state;
      } finally {
        await disconnect();
      }
    }
    check(command === "plan", "Okänt val.");
    const r = await request("watch_preview", planFor(input));
    check(
      z.uuid().safeParse(r.id).success &&
        r.execution === "no_bank_orders" &&
        isDeepStrictEqual(r.spec, planFor(input)) &&
        isDeepStrictEqual(r.model, input.mode === "observe" ? null : preset) &&
        Number.isSafeInteger(r.expires) &&
        r.expires > now() &&
        r.expires <= now() + 120000,
      "MCP-planen gick inte att verifiera.",
    );
    const view = { state: "preview", linked: true, input, expires: r.expires, token: randomUUID() };
    review = { view, id: r.id, expires: r.expires };
    return view;
  }
  return {
    async handle(command, args) {
      check(!busy && !shuttingDown, "Vänta på pågående kontroll.");
      busy = true;
      try {
        work = execute(command, args);
        return await work;
      } finally {
        busy = false;
        work = undefined;
      }
    },
    async close() {
      shuttingDown = true;
      await work?.catch(() => {});
      if (session) await update("watch_stop").catch(() => {});
      await disconnect();
    },
  };
}
