// Endast publika observationer. Ingen banksession, ingen åtkomst till order.
import { createHash } from "node:crypto";
import { stockholm, sessionEnd } from "./public/decision.mjs";
const minute = 60000;
export const day = minute * 1440;
export const idFor = (...parts) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 20);
const text = (s) => s.trim().replace(/\s+/gu, " ").toLocaleLowerCase("sv-SE");
const fmt = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});
function segment(t) {
  const end = sessionEnd(stockholm(t));
  const [h, m] = fmt.format(t).split(":").map(Number);
  const x = h * 60 + m;
  if (!end || x < 540 || x >= end) return "outside";
  if (x < 570) return "open";
  if (x >= end - 30) return "close";
  return "normal";
}
function session(t) {
  const end = sessionEnd(stockholm(t));
  const [h, m] = fmt.format(t).split(":").map(Number);
  return end && h * 60 + m >= 540 && h * 60 + m < end - 5;
}
export function percentile(samples, ratio) {
  if (!samples.length) return null;
  return [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * ratio) - 1];
}
export function quality(state, now, period = "all") {
  return Object.entries(state.feeds)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, f]) => {
      const fresh = state.events.filter(
        (x) =>
          x.stream === key &&
          (period === "all" ||
            (period === "report"
              ? x.label === "Rapport eller besked"
              : segment(x.at) === period)) &&
          x.first >= state.start &&
          x.kind !== "price" &&
          x.at >= state.start,
      );
      const received = fresh.map((x) => x.first - x.at);
      const displayed = fresh.filter((x) => x.shown).map((x) => x.shown - x.first);
      return {
        key,
        last: f.last,
        errors: f.errors,
        gaps: f.gaps,
        late: !f.last || now - f.last > f.interval * 2.5,
        count: fresh.length,
        shown: displayed.length,
        median: percentile(received, 0.5),
        p95: percentile(received, 0.95),
        paint: percentile(displayed, 0.95),
      };
    });
}
export function checkpoint(state, key, at, interval) {
  const info = (state.feeds[key] ??= { last: 0, errors: 0, gaps: 0, interval });
  if (!at) {
    info.errors++;
    return false;
  }
  if (at <= info.last) return false;
  if (info.last >= state.start && at - info.last > interval * 2.5) info.gaps++;
  info.last = at;
  return true;
}
export function newsEvent(s, stream, book, now) {
  if (
    !s ||
    typeof s.title !== "string" ||
    !s.title.trim() ||
    s.title.length > 380 ||
    typeof s.publisher !== "string" ||
    !s.publisher.trim() ||
    s.publisher.length > 120
  )
    return;
  const at = s.updated ?? s.at;
  if (
    !Number.isSafeInteger(at) ||
    !Number.isSafeInteger(s.at) ||
    at < s.at ||
    at > now ||
    s.at <= 0 ||
    at < now - 14 * day
  )
    return;
  const url =
    typeof s.url === "string" && s.url.startsWith("https://") && s.url.length <= 720 ? s.url : null;
  const title = s.title.trim();
  const correction =
    at > s.at || /\b(correction|corrected|rättelse|rättat|korrigering)\b/i.test(title);
  const hard =
    /vinstvarning|profit warning|handelsstopp|suspension of trading|avnotering|delisting|budplikt|uppköpserbjudande|bankruptcy|konkurs|sänker prognos|höjer prognos/i.test(
      title,
    );
  const catalyst =
    /delårsrapport|bokslut|interim report|årsrapport|kvartalsrapport|nyemission|företrädesemission|utdelning|större order|räntebeslut|styrränt|monetary policy|inflation/i.test(
      title,
    );
  const product =
    /\b(derivatives?|derivat|warrants?|mini futures?|certificates?|certifikat|turbo|options? expiration|structured products?)\b/i.test(
      title,
    );
  const foreign =
    ["main", "first"].includes(stream) &&
    /\b(XCSE|XHEL|XICE|XTAL|XRIS|XLIT|FNFI|FNDK|FNIS|Copenhagen|Helsinki|Iceland|Tallinn|Vilnius|Riga)\b/i.test(
      title,
    ) &&
    !/\b(XSTO|FNSE|Stockholm)\b/i.test(title);
  const score =
    product || foreign
      ? 0
      : correction
        ? 95
        : hard
          ? 90
          : catalyst
            ? 75
            : book
              ? 55
              : ["main", "first"].includes(stream)
                ? 25
                : 38;
  const label = correction
    ? "Rättelse eller uppdatering"
    : hard
      ? "Väsentlig händelse"
      : catalyst
        ? "Rapport eller besked"
        : book
          ? "Bolagsnyhet"
          : score === 25
            ? "Börsmeddelande"
            : "Makro";
  const sourceId = idFor(stream, url || text(s.publisher), s.at, at, text(title), book);
  return {
    id: idFor(text(title), s.at, at, book),
    kind: "news",
    book,
    stream,
    score,
    label,
    title,
    at,
    published: s.at,
    first: now,
    refs: [{ id: sourceId, source: s.publisher, url }],
    revision: correction,
  };
}
export function addEvent(state, event, now) {
  if (!event) return "ignored";
  const old = state.events.find((x) => x.id === event.id);
  if (old) {
    for (const ref of event.refs)
      if (!old.refs.some((r) => r.id === ref.id) && old.refs.length < 6) old.refs.push(ref);
    return "duplicate";
  }
  const prior =
    event.kind === "news" &&
    event.refs[0]?.url &&
    state.events.find(
      (x) =>
        x.book === event.book &&
        x.kind === "news" &&
        x.refs.some((r) => r.url === event.refs[0].url),
    );
  if (prior && prior.at <= event.at && event.score > 0) {
    event.revision = true;
    event.label = "Uppdatering";
    event.score = Math.max(event.score, 88);
    event.replaces = prior.id;
  }
  state.events.unshift(event);
  const allow = event.kind === "price" || state.prefs.headlines;
  if (
    allow &&
    state.prefs.alerts &&
    event.score >= 70 &&
    event.at >= state.start &&
    event.at >= state.enabledAt &&
    now - event.at < 10 * minute
  )
    event.alert = true;
  return "new";
}
export const ranked = (a, b) => b.score - a.score || b.at - a.at || a.id.localeCompare(b.id);
export function marketSnapshot(list, now) {
  if (
    !list ||
    list.stale ||
    list.expected !== list.rows.length ||
    !Number.isSafeInteger(list.fetched) ||
    list.fetched > now ||
    now - list.fetched > 90000
  )
    return null;
  const xsto = list.rows.filter(
    (r) =>
      r.venue === "XSTO" &&
      r.currency === "SEK" &&
      r.price > 0 &&
      r.time &&
      r.time <= list.fetched &&
      Number.isFinite(r.day),
  );
  const last = xsto.reduce((a, r) => Math.max(a, r.time), 0);
  if (!last) return null;
  const tradingDay = stockholm(last),
    rows = xsto.filter((r) => stockholm(r.time) === tradingDay);
  const up = rows.filter((r) => r.day > 0).length,
    down = rows.filter((r) => r.day < 0).length;
  const leaders = [...rows]
    .filter((r) => r.turnover > 0)
    .sort((a, b) => b.turnover - a.turnover || Number(a.book) - Number(b.book))
    .slice(0, 3)
    .map(({ book, name, day, time }) => ({ book, name, day, time }));
  return {
    tradingDay,
    up,
    down,
    flat: rows.length - up - down,
    missing: list.rows.filter((r) => r.venue === "XSTO").length - rows.length,
    leaders,
    at: last,
    fetched: list.fetched,
  };
}
const usable = (r, now) =>
  r &&
  r.currency === "SEK" &&
  r.venue === "XSTO" &&
  r.price > 0 &&
  Number.isSafeInteger(r.time) &&
  r.time <= now &&
  now - r.time <= 120000 &&
  stockholm(r.time) === stockholm(now) &&
  session(r.time);
const pair = (r) =>
  r.bid > 0 &&
  r.ask > r.bid &&
  Number.isFinite(r.ask) &&
  (r.ask - r.bid) / r.bid <= 0.003 + Number.EPSILON;
const cash = (n) => n.toLocaleString("sv-SE", { maximumFractionDigits: 4 });
function signal(r, reason, code, now) {
  const id = idFor("signal", stockholm(now), r.book, code);
  return {
    id,
    stream: "market",
    kind: "price",
    book: r.book,
    label: reason,
    score: code === "recovery" ? 82 : 100,
    title:
      r.name +
      " · " +
      cash(r.price) +
      " kr" +
      (Number.isFinite(r.day) ? " · " + cash(r.day) + " % idag" : ""),
    at: r.time,
    published: r.time,
    first: now,
    refs: [{ id, source: "Avanza · publik lista", url: null }],
  };
}
// Lås endast ett framåtriktat skuggprov. Kapitalet och tidshorisonten ändras aldrig i efterhand.
function queue(state, event, r, now) {
  if (
    !pair(r) ||
    r.ask < 5 ||
    r.ask > 124 ||
    !(r.turnover >= 1000000) ||
    state.trials.some((x) => x.id === event.id) ||
    state.trials.length >= 300
  )
    return;
  state.trials.push({
    id: event.id,
    book: r.book,
    at: now,
    day: stockholm(now),
    start: r.time,
    ask: r.ask,
    status: "pending",
  });
}
const cost = (sum, fee) => (fee === 0 ? 0 : Math.max(fee, Math.ceil(sum * 0.1) / 100));
export function result(ask, bid, fee, slip) {
  const buy = Math.ceil(ask * (1 + slip / 10000) * 100) / 100,
    sell = Math.floor(bid * (1 - slip / 10000) * 100) / 100;
  let qty = Math.floor(125 / buy);
  while (qty > 0 && qty * buy + cost(qty * buy, fee) > 125) qty--;
  return qty
    ? Math.round((qty * (sell - buy) - cost(qty * buy, fee) - cost(qty * sell, fee)) * 100) / 100
    : null;
}
export function observeList(state, list, now) {
  state.trials = state.trials.filter((x) => now - x.at < 30 * day);
  const summary = marketSnapshot(list, now);
  const good = summary && checkpoint(state, "market", list.fetched, 61000);
  if (!summary) checkpoint(state, "market", 0, 61000);
  if (!good) return;
  state.market = summary;
  const lookup = new Map(list.rows.map((r) => [r.book, r]));
  const active = session(now);
  for (const t of state.trials) {
    if (t.status !== "pending" || now < t.at + 5 * minute) continue;
    const r = lookup.get(t.book);
    if (now > t.at + 33 * minute || stockholm(now) !== t.day) {
      t.status = "missing";
      continue;
    }
    if (!t.entry && now > t.at + 8 * minute) {
      t.status = "missing";
      continue;
    }
    if (!active || !usable(r, now) || !pair(r) || !(r.turnover >= 1000000)) continue;
    if (!t.entry) {
      if (r.time < t.at + 5 * minute || r.ask < 5 || r.ask > 124 || !(r.turnover >= 1000000))
        continue;
      t.entry = r.time;
      t.ask = r.ask;
      continue;
    }
    if (r.time < t.at + 30 * minute) continue;
    t.end = r.time;
    t.base = result(t.ask, r.bid, 1, 0);
    t.stress = result(t.ask, r.bid, 2, 20);
    t.free = result(t.ask, r.bid, 0, 0);
    t.status = t.base === null ? "missing" : "done";
  }
  if (!active) return;
  for (const rule of state.rules) {
    const r = lookup.get(rule.book);
    if (!usable(r, now) || r.time <= rule.last) continue;
    const hit = rule.side === "below" ? r.price <= rule.price : r.price >= rule.price;
    if (state.prefs.alerts && hit && rule.hit === false && r.time > rule.created) {
      const event = signal(
        r,
        (rule.side === "below" ? "Högst " : "Minst ") + cash(rule.price) + " kr",
        rule.id,
        now,
      );
      if (addEvent(state, event, now) === "new") queue(state, event, r, now);
    }
    rule.last = r.time;
    rule.hit = hit;
  }
  const next = {};
  for (const r of list.rows) {
    if (!usable(r, now) || !Number.isFinite(r.day) || r.price < 5 || !(r.turnover >= 1000000))
      continue;
    const before = state.prices[r.book];
    next[r.book] = { time: r.time, price: r.price, at: now };
    if (
      !state.prefs.alerts ||
      !state.prefs.recovery ||
      !pair(r) ||
      r.day < -6 ||
      r.day > -2 ||
      !before ||
      stockholm(before.time) !== stockholm(r.time) ||
      now - before.at > 150000 ||
      now < before.at ||
      r.time <= before.time ||
      r.price < before.price * 1.005
    )
      continue;
    const event = signal(r, "Rekyl efter nedgång", "recovery", now);
    if (addEvent(state, event, now) === "new") queue(state, event, r, now);
  }
  state.prices = next;
}
export function trialReport(trials, now) {
  const pending = trials.filter((t) => t.status === "pending" && now <= t.at + 33 * minute).length;
  const done = trials.filter((t) => t.status === "done");
  const sum = (rows, k) => Math.round(rows.reduce((acc, t) => acc + t[k], 0) * 100) / 100;
  const covered = done.filter((t) => t.stress !== null);
  const paired = done.filter((t) => t.ai && t.aiAt <= t.at + 5 * minute);
  return {
    total: trials.length,
    pending,
    missing: trials.length - pending - done.length,
    done: done.length,
    base: sum(done, "base"),
    free: sum(done, "free"),
    stress: sum(covered, "stress"),
    stressCount: covered.length,
    paired: paired.length,
    chosen: paired.filter((t) => t.ai === "follow").length,
    ai: sum(
      paired.filter((t) => t.ai === "follow"),
      "base",
    ),
    control: sum(paired, "base"),
  };
}
