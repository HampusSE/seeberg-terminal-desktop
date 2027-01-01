// A separate pre-outcome sample. Never affects the locked grid, its timing or its ranks.
import { widerUniverse } from "./experiments/signal-grid.mjs";
import { pair } from "./signal-window.mjs";
import { dayBounds } from "./day-run.mjs";
import { check } from "./engine.mjs";

const size = 10000;
const names = ["chosen", "unpicked", "higher", "slower"];
export const lanes = ["B1", "B2", "B3", "B4", "B5", "B6"];

// Each class has the lowest rule index with this exact prefix. No hash collisions.
// The right operand is a choice within ONE instant, or a class within ONE day.
export function refine(left, right) {
  const first = new Map(),
    out = new Uint16Array(size);
  for (let i = 0; i < size; i++) {
    const key = (left?.[i] ?? 0) * 65536 + right[i];
    let rep = first.get(key);
    if (rep === undefined) {
      rep = i;
      first.set(key, i);
    }
    out[i] = rep;
  }
  return out;
}
function asVector(bytes) {
  const buffer = Buffer.from(bytes);
  check(buffer.length === size * 2, "Regelserien är ofullständig.");
  return new Uint16Array(buffer.buffer, buffer.byteOffset, size);
}

export function sample(frames, point) {
  const chosen = asVector(point.picks);
  const votes = new Uint16Array(point.ids.length);
  for (const idx of chosen) {
    check(idx < votes.length, "Okänd aktie i urvalet.");
    votes[idx]++;
  }
  const basket = new Map(point.ids.map(([book], i) => [book, votes[i]]));
  const rows = [],
    best = lanes.map(() => null);
  for (const history of widerUniverse(frames, frames.length - 1)) {
    const [r, prev] = history;
    const count = basket.get(r.book);
    const group = r.time === prev.time ? 3 : r.ask > 249 ? 2 : count ? 0 : 1;
    const original = group < 2;
    check((count !== undefined) === original, "Urvalen stämmer inte överens.");
    basket.delete(r.book);
    const change = r.price / history.at(-1).price - 1;
    const row = { book: r.book, ticker: r.ticker, group, votes: count ?? 0, change };
    rows.push(row);
    if (!group || !change) continue;
    // Rising and falling selections are disjoint. Rows are in ascending numeric book order.
    const lane = (group - 1) * 2 + Number(change < 0);
    if (!best[lane] || Math.abs(change) > Math.abs(best[lane].change)) best[lane] = row;
  }
  check(!basket.size, "Urvalet saknar aktier.");
  for (const [i, row] of best.entries()) if (row) row.lane = lanes[i];
  return { rows, chosen };
}
function blank() {
  return {
    decisions: 0,
    done: 0,
    topVotes: 0,
    groups: names.map((id) => ({ id, total: 0, settled: 0, measured: 0 })),
    lanes: lanes.map((id) => ({
      id,
      total: 0,
      settled: 0,
      measured: 0,
      paired: 0,
      excess: 0,
      last: null,
    })),
  };
}
function add(dict, row, at) {
  dict.groups[row.group].total++;
  if (!row.lane) return;
  const slot = dict.lanes[lanes.indexOf(row.lane)];
  slot.total++;
  slot.last = { at, book: row.book, ticker: row.ticker };
}
function evaluate(day, rows, later, at, close) {
  const outcomes = rows.map(({ book }) => pair(later, book, at, close));
  const groups = names.map(() => ({ n: 0, sum: 0 }));
  for (const [i, row] of rows.entries()) {
    const x = outcomes[i],
      total = day.groups[row.group];
    total.settled++;
    if (x) {
      total.measured++;
      groups[row.group].n++;
      groups[row.group].sum += x.moveBps;
    }
  }
  for (const [i, row] of rows.entries()) {
    if (!row.lane) continue;
    const x = outcomes[i],
      base = groups[row.group],
      slot = day.lanes[lanes.indexOf(row.lane)];
    slot.settled++;
    if (x) {
      slot.measured++;
      if (base.n >= 2) {
        slot.paired++;
        slot.excess += x.moveBps - base.sum / base.n;
      }
    }
  }
  day.done++;
  return outcomes;
}
function merge(dest, part) {
  for (const key of ["total", "settled", "measured", "paired", "excess"])
    if (key in part) dest[key] += part[key];
  if (part.last) dest.last = part.last;
}
export function breadthStore({ db, pack, unpack, unpackFrame, tx }) {
  db.exec(`CREATE TABLE IF NOT EXISTS breadth_v1(
    run INTEGER,day TEXT,at INTEGER,basket BLOB NOT NULL,outcomes BLOB,
    PRIMARY KEY(run,day,at));
    CREATE TABLE IF NOT EXISTS paths_v1(
    run INTEGER,day TEXT,classes BLOB NOT NULL,stats TEXT NOT NULL,PRIMARY KEY(run,day));`);
  const daily = db.prepare("SELECT * FROM paths_v1 WHERE run=? AND day=?");
  const insert = db.prepare("INSERT INTO breadth_v1(run,day,at,basket) VALUES(?,?,?,?)");
  const find = db.prepare(
    "SELECT basket FROM breadth_v1 WHERE run=? AND day=? AND at=? AND outcomes IS NULL",
  );
  const update = db.prepare("UPDATE breadth_v1 SET outcomes=? WHERE run=? AND day=? AND at=?");
  const save = db.prepare("INSERT OR REPLACE INTO paths_v1 VALUES(?,?,?,?)");
  const adjust = db.prepare("UPDATE paths_v1 SET stats=? WHERE run=? AND day=?");
  function record(run, day, at, frames, point) {
    const { rows, chosen } = sample(frames, point);
    const prior = daily.get(run, day);
    const stats = prior ? JSON.parse(prior.stats) : blank();
    const classes = refine(prior && asVector(prior.classes), chosen);
    stats.decisions++;
    stats.topVotes += Math.max(...rows.map((r) => r.votes));
    for (const row of rows) add(stats, row, at);
    insert.run(run, day, at, pack(rows));
    save.run(run, day, Buffer.from(classes.buffer), JSON.stringify(stats));
  }
  function settle(run, day, at, later, close) {
    const pending = find.get(run, day, at);
    if (!pending) return;
    const stats = JSON.parse(daily.get(run, day).stats);
    const outcomes = evaluate(stats, unpack(pending.basket), later, at, close);
    update.run(pack(outcomes), run, day, at);
    adjust.run(JSON.stringify(stats), run, day);
  }
  // Existing one-day archive only. Replay never counts towards the forward run.
  function replay(run) {
    const [day] = run.dates;
    if (!run.archive || daily.get(run.id, day)) return;
    const frames = db
      .prepare("SELECT fetched,data FROM frames WHERE run=? AND day=? ORDER BY fetched")
      .all(run.id, day)
      .map(unpackFrame);
    const points = db
      .prepare("SELECT at,deadline,ids,picks FROM decisions WHERE run=? AND day=? ORDER BY at")
      .all(run.id, day);
    const close = dayBounds(day).close;
    tx(() => {
      for (const p of points) {
        const past = frames.filter((f) => f.fetched <= p.at).slice(-7);
        check(past.length === 7, "Bildserien är ofullständig.");
        record(run.id, day, p.at, past, { picks: p.picks, ids: unpack(p.ids) });
        settle(
          run.id,
          day,
          p.at,
          frames.filter((f) => f.fetched > p.at && f.fetched <= p.deadline),
          close,
        );
      }
    });
  }
  function report(run, day, idx, steps, done) {
    if (run.archive) replay(run);
    const rows = db
      .prepare("SELECT classes,stats FROM paths_v1 WHERE run=? AND (?='' OR day=?) ORDER BY day")
      .all(run.id, day, day);
    const stats = blank();
    let classes;
    for (const row of rows) {
      const part = JSON.parse(row.stats);
      stats.decisions += part.decisions;
      stats.done += part.done;
      stats.topVotes += part.topVotes;
      part.groups.forEach((g, i) => merge(stats.groups[i], g));
      part.lanes.forEach((g, i) => merge(stats.lanes[i], g));
      classes = refine(classes, asVector(row.classes));
    }
    const complete = stats.decisions === steps && stats.done === done;
    return {
      classes: complete ? classes : null,
      stats: {
        ...stats,
        complete,
        distinct: complete && classes ? new Set(classes).size : null,
        identical:
          complete && classes ? classes.reduce((n, x) => n + Number(x === classes[idx]), 0) : null,
        topShare: stats.decisions ? (100 * stats.topVotes) / (size * stats.decisions) : null,
      },
    };
  }
  return { record, settle, report };
}
