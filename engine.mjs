import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { check, Problem, passTick, createPass, log, applyFill } from "./simulation.mjs";
export { check, Problem };
import {
  stocks,
  brokers,
  market,
  mid,
  tick,
  step,
  estimate,
  getStock,
  overview,
} from "./public/market.mjs";
const symbol = z.enum(stocks.map((s) => s.id)),
  broker = z.enum(brokers),
  price = z.int().min(1).max(10000000);
const order = z.strictObject({
  id: symbol,
  broker,
  side: z.enum(["buy", "sell"]),
  qty: z.int().min(1).max(1000),
  limit: price.nullable(),
});
const alert = z.strictObject({ id: symbol, dir: z.enum(["up", "down"]), price });
const plan = z.strictObject({
  id: symbol,
  broker,
  capital: z.union([z.literal(100000), z.literal(1000000)]),
  minutes: z.union([z.literal(5), z.literal(30), z.literal(510)]),
  loss: z.int().min(1).max(10),
  risk: z.enum(["calm", "balanced", "active"]).optional(),
});
const uuid = z.uuid();
function seed() {
  const holdings = [
    [
      [0, 8, 30950],
      [1, 6, 29750],
    ],
    [
      [2, 12, 16450],
      [0, 4, 31110],
    ],
    [
      [5, 4, 56130],
      [3, 12, 16610],
    ],
  ];
  return {
    accounts: brokers.map((broker, i) => {
      let lots = {},
        cash = 1000000;
      for (const [idx, qty, cost] of holdings[i]) {
        lots[stocks[idx].id] = { qty, cost: qty * cost };
        cash -= qty * cost;
      }
      return { broker, cash, lots, fees: { min: [100, 300, 0][i], bps: [10, 5, 20][i] } };
    }),
    alerts: [],
    orders: [],
    events: [],
    fills: [],
    pass: null,
    history: [],
    last: 0,
  };
}
function inspect(d, o, t) {
  const a = d.accounts.find((a) => a.broker === o.broker);
  const q = market(getStock(o.id), t),
    e = estimate(q, o.side, o.qty, o.limit, a.fees);
  const max = o.qty * (o.limit ?? 0);
  const reserve =
    o.limit === null ? e.net : max + Math.max(a.fees.min, Math.ceil((max * a.fees.bps) / 10000));
  const waiting = d.orders.filter((p) => p.broker === o.broker && p.uid !== o.uid && p.side === o.side);
  if (o.side === "buy")
    check(
      a.cash >= reserve + waiting.reduce((v, p) => v + p.reserve, 0),
      "Otillräcklig kassa efter reservationer.",
    );
  else {
    check(
      (a.lots[o.id]?.qty || 0) >=
        o.qty + waiting.filter((p) => p.id === o.id).reduce((v, p) => v + p.qty, 0),
      "Otillräckligt fritt innehav.",
    );
    check((o.limit === null ? e.net : max - a.fees.min) >= 0, "Courtaget överstiger beloppet.");
  }
  check(!e.rest || o.limit !== null, "Otillräckligt djup för hela ordern.");
  return { a, e, reserve: o.side === "buy" ? reserve : 0 };
}
function settle(d, o, now, t) {
  const { a, e, reserve } = inspect(d, o, t);
  if (e.rest) return { ...o, reserve };
  applyFill(a, o, e);
  d.fills.unshift({ ...o, at: now, ...e });
  d.fills.length = Math.min(300, d.fills.length);
  log(
    d,
    now,
    a.broker +
      " · " +
      (o.side === "buy" ? "Köpt " : "Sålt ") +
      o.qty +
      " " +
      o.id +
      " · " +
      (e.avg / 100).toFixed(2) +
      " kr",
  );
  return null;
}
export function advance(d, now, stopping = false) {
  const t = tick(now);
  if (t <= d.last) return;
  d.last = t;
  d.orders = d.orders.filter((o) => {
    if (o.expires <= now) {
      log(d, now, "Limit löpte ut · " + o.id);
      return false;
    }
    return !!settle(d, o, now, t);
  });
  for (const r of d.alerts)
    if (!r.hit) {
      const last = mid(getStock(r.id), t);
      if (r.dir === "up" ? last >= r.price : last <= r.price) {
        r.hit = now;
        r.last = last;
        log(d, now, "Larm · " + r.id + " " + (last / 100).toFixed(2) + " kr");
      }
    }
  if (!stopping) passTick(d, d.pass, now, t);
}
export function engine(file = ":memory:", clock = Date.now) {
  const db = new DatabaseSync(file);
  db.exec(
    "PRAGMA busy_timeout=2000; CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY, body TEXT NOT NULL);",
  );
  db.prepare("INSERT OR IGNORE INTO ledger VALUES(1,?)").run(JSON.stringify(seed()));
  const previews = new Map();
  function run(fn, stopping) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const now = clock(),
        raw = db.prepare("SELECT body FROM ledger WHERE id=1").get().body,
        d = JSON.parse(raw),
        t = tick(now);
      check(t >= d.last, "Klockan har gått bakåt. Pausar tills tiden stämmer.");
      advance(d, now, stopping);
      const result = fn(d, now, t),
        out = JSON.stringify(d);
      if (raw !== out) db.prepare("UPDATE ledger SET body=? WHERE id=1").run(out);
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function call(action, args = {}) {
    return run((d, now, t) => {
      switch (action) {
        case "state":
          return { ...d, now, t };
        case "preview": {
          const o = order.parse(args),
            { e, reserve } = inspect(d, o, t),
            uid = randomUUID();
          for (const [id, p] of previews) if (p.t !== t) previews.delete(id);
          check(previews.size < 100, "Vänta till nästa kurs.");
          previews.set(uid, { o, t });
          return { o, e, uid, reserve, expires: (t + 1) * step };
        }
        case "confirm": {
          const uid = uuid.parse(args.uid);
          if (d.orders.some((p) => p.uid === uid) || d.fills.some((p) => p.uid === uid))
            return { duplicate: true };
          const p = previews.get(uid);
          previews.delete(uid);
          check(p && p.t === t, "Kursen har ändrats. Granska igen.");
          check(d.orders.length < 50, "Högst 50 väntande order.");
          const waiting = settle(d, { ...p.o, uid, expires: now + 30 * 60000 }, now, t);
          if (waiting) {
            d.orders.unshift(waiting);
            log(d, now, "Väntande limit · " + p.o.id);
          }
          return { waiting: !!waiting };
        }
        case "cancel": {
          const uid = uuid.parse(args.uid),
            o = d.orders.find((o) => o.uid === uid);
          check(o, "Ordern är inte längre öppen.");
          d.orders = d.orders.filter((o) => o.uid !== uid);
          log(d, now, "Makulerad · " + o.id);
          break;
        }
        case "fees": {
          const { name, bps, min } = z
            .strictObject({
              name: broker,
              bps: z.int().min(0).max(100),
              min: z.int().min(0).max(10000),
            })
            .parse(args);
          check(!d.orders.some((o) => o.broker === name), "Makulera väntande order först.");
          d.accounts.find((a) => a.broker === name).fees = { min, bps };
          previews.clear();
          log(d, now, "Nytt exempelcourtage · " + name);
          break;
        }
        case "alert": {
          check(d.alerts.length < 40, "Högst 40 larm.");
          d.alerts.unshift({ ...alert.parse(args), uid: randomUUID(), hit: 0 });
          break;
        }
        case "remove":
          d.alerts = d.alerts.filter((r) => r.uid !== uuid.parse(args.uid));
          break;
        case "start": {
          const a = plan.parse(args);
          check(!d.pass?.active, "Ett pass pågår redan.");
          if (d.pass) d.history = [d.pass, ...d.history].slice(0, 20);
          d.pass = createPass(a, d.accounts.find((x) => x.broker === a.broker).fees, now, t);
          log(d, now, "Startat separat dagspass · " + a.id);
          break;
        }
        case "stop":
          passTick(d, d.pass, now, t, true);
          break;
        default:
          throw new Problem("Okänd funktion.");
      }
      return { ok: true };
    }, action === "stop");
  }
  return { call, close: () => db.close() };
}
export function brief(d, id) {
  symbol.parse(id);
  const { cash, total, allocation } = overview(d.accounts, d.t);
  return {
    mode: "Syntetiska övningsdata i SEK. Alla belopp i öre.",
    time: new Date(d.now).toISOString(),
    market: market(getStock(id), d.t),
    cash,
    total,
    allocation,
    orders: d.orders.length,
    pass: d.pass && {
      id: d.pass.id,
      value: d.pass.value,
      capital: d.pass.capital,
      active: d.pass.active,
      missed: d.pass.skipped,
    },
  };
}
