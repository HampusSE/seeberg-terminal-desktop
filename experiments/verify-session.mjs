// Offline consistency check. Open both files read-only, release the read locks
// before computing anything, and never output headlines, prompts or raw rows.
import { DatabaseSync } from "node:sqlite";
import { inflateRawSync } from "node:zlib";
import { isDeepStrictEqual as equal } from "node:util";
import { join } from "node:path";
import { dayBounds } from "../day-run.mjs";
import { choose } from "../strategy-lab.mjs";
import { idFor } from "../pulse.mjs";
import { version } from "./signal-grid.mjs";

const N = 10000,
  minute = 60000,
  followUp = 26 * minute;
class Mismatch extends Error {}
function expect(v, message) {
  if (!v) throw new Mismatch(message);
}
const unpack = (data) => JSON.parse(inflateRawSync(data, { maxOutputLength: 4000000 }));
function query(file, read) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA query_only=ON;PRAGMA busy_timeout=1000;BEGIN");
    return read((sql, ...args) => db.prepare(sql).all(...args));
  } finally {
    db.close();
  }
}
function snapshot({ archive, file, run, day }) {
  // The comparison hook runs after the main commit. A newly committed
  // decision can have no round yet, but a round must have a decision.
  const rounds = query(file, (all) =>
    all(
      `SELECT r.*,a.day AS aiDay,a.state,a.pick,a.sent,a.received
    FROM rounds_v1 r LEFT JOIN tries_v1 a ON a.round=r.id
    WHERE r.run=? AND r.day=? ORDER BY r.locked`,
      run,
      day,
    ),
  );
  return query(archive, (all) => {
    const row = all("SELECT body FROM runs WHERE id=?", run)[0];
    expect(row, "Okänt prov.");
    const meta = JSON.parse(row.body);
    expect(
      meta.version === version && meta.dates.includes(day),
      "Okänt regelverk eller datum utanför provet.",
    );
    return {
      meta,
      rounds,
      packets: all(
        "SELECT fetched,data FROM frames WHERE run=? AND day=? ORDER BY fetched",
        run,
        day,
      ),
      decisions: all("SELECT * FROM decisions WHERE run=? AND day=? ORDER BY at", run, day),
      totals: all("SELECT totals FROM scores WHERE run=? AND day=?", run, day)[0]?.totals,
      paths: all("SELECT classes FROM paths_v1 WHERE run=? AND day=?", run, day)[0]?.classes,
    };
  });
}
function tape(packets) {
  const recent = new Map();
  return (i) => {
    if (recent.has(i)) return recent.get(i);
    const { fetched, data } = packets[i];
    const rows = unpack(data);
    const byBook = new Map(rows.map((r) => [r.book, r]));
    expect(
      rows.length === byBook.size &&
        rows.length >= 2 &&
        rows.length <= 4000 &&
        rows.every(
          (r) =>
            /^\d{1,15}$/.test(r.book) &&
            (r.time === null || (Number.isSafeInteger(r.time) && r.time <= fetched)),
        ),
      "Dubbel orderbok eller orimlig avslutstid.",
    );
    const frame = { fetched, byBook };
    recent.set(i, frame);
    if (recent.size > 48) recent.delete(recent.keys().next().value);
    return frame;
  };
}
// Unlike the live code this derives the two eligible trades directly from
// the ordered observations, with no interpolation and no quotes after expiry.
const missing = () => null;
function measure(frames, book, at, close, miss = missing) {
  let from;
  for (const f of frames) {
    if (f.fetched <= at || f.fetched > at + followUp) continue;
    const r = f.byBook.get(book);
    if (r?.currency !== "SEK" || !(r.time > at && r.time < close && r.price > 0)) continue;
    if (!from) {
      if (r.time - at > 90000) return miss("lateFirst");
      from = r;
    } else if (r.time - from.time >= 180000) {
      if (r.time - from.time > 270000) return miss("lateSecond");
      return { from: from.time, to: r.time, moveBps: 10000 * (r.price / from.price - 1) };
    }
  }
  return miss(from ? "noSecond" : "noFirst");
}
function validateTotals(totals, acc, ready) {
  if (!ready) {
    expect(totals == null, "Poäng utan avslutade beslut.");
    return;
  }
  expect(totals, "Summerade resultat saknas.");
  const stored = inflateRawSync(totals, { maxOutputLength: N * 32 });
  expect(stored.length === acc.byteLength, "Ofullständig poängtabell.");
  for (let i = 0; i < acc.length; i++)
    expect(stored.readDoubleLE(i * 8) === acc[i], "Poängtabellen avviker från avsluten.");
}
// An intact receipt only says the stored body matches. Recompute the seven
// choices separately, using the two original lists for the market features.
// The original reported news and fundamentals are all we know about those
// sources. This check does not vouch for a publisher or for the underlying data.
function checkChoices(data, rec, wanted) {
  const { items, picks, newsCoverage } = data;
  const rounded = (x) => (Number.isFinite(x) ? Number(x.toFixed(5)) : null);
  const recent = items.filter((x) => x.news);
  if (newsCoverage !== undefined) {
    const { direct, books, eligible, atLimit } = newsCoverage;
    expect(
      [direct, books, eligible].every(Number.isSafeInteger) &&
        typeof atLimit === "boolean" &&
        direct <= 2000 &&
        direct >= books &&
        books >= eligible &&
        eligible <= data.total &&
        (direct === 0) === (books === 0) &&
        eligible >= recent.length &&
        recent.length >= Math.min(eligible, 2) &&
        (items.length < data.total || recent.length === eligible),
      "Nyhetsunderlagets antal stämmer inte.",
    );
  }
  const priority = (a, b) => b.turnover - a.turnover || Number(a.book) - Number(b.book);
  const top = (rows, metric) =>
    rows.slice().sort((a, b) => metric(b) - metric(a) || priority(a, b))[0];
  for (const [i, x] of items.entries()) {
    const first = rec.first.get(x.book),
      last = rec.board.get(x.book);
    expect(
      first &&
        last &&
        (i === 0 || priority(items[i - 1], x) < 0) &&
        x.ticker === last.ticker &&
        x.day === rounded(last.day) &&
        x.six === rounded(100 * (last.price / first.price - 1)) &&
        x.spread === rounded((10000 * (last.ask - last.bid)) / last.bid) &&
        (x.quality === null || (Number.isInteger(x.quality) && x.quality >= 0 && x.quality <= 4)),
      "Modellens kurshistorik eller sortering stämmer inte.",
    );
  }
  const changes = items.filter((x) => x.six != null);
  const trend = top(changes, (x) => x.six);
  const risk =
    trend?.six > 0 &&
    trend.spread != null &&
    trend.spread <= 15 &&
    trend.day > 0 &&
    trend.day <= 5 &&
    rec.at - trend.time < 20 * minute;
  const expected = {
    volume: items[0].id,
    trend: trend?.id ?? null,
    fund:
      top(
        items.filter((x) => x.quality !== null),
        (x) => x.quality,
      )?.id ?? null,
    event: top(recent, (x) => x.news.seen)?.id ?? null,
    reverse: top(changes, (x) => -x.six)?.id ?? null,
    risk: risk ? trend.id : null,
    locked: items.find((x) => x.book === wanted)?.id,
  };
  expect(equal(expected, picks), "Modellvalen kan inte återskapas från den låsta omgången.");
}
function validateRound(r, rec, ctx) {
  const { run, day, open, close, rule, idx, now, previous } = ctx;
  const { body, slot, locked, anchor, due, receipt } = r;
  const data = JSON.parse(body);
  expect(idFor(run, day, slot, locked, anchor, body) === receipt, "Modellkvittot stämmer inte.");
  expect(
    data.spec === "xsto-30m-v1" &&
      data.rule === rule &&
      data.cut === rec.at &&
      data.fetched === rec.start &&
      locked >= rec.at &&
      locked - rec.at <= 30000 &&
      locked <= now &&
      slot === Math.floor((rec.at - open) / (30 * minute)) &&
      (!previous || (previous.slot < slot && previous.anchor + 6 * minute <= locked)) &&
      anchor === locked + 3 * minute &&
      anchor + 6 * minute <= close &&
      due === anchor + followUp,
    "Modellernas låsning eller mätfönster avviker.",
  );
  const { items, picks } = data,
    ids = new Map(items.map((x) => [x.id, x]));
  const eligible = new Set(rec.point.ids.map(([book]) => book));
  expect(
    eligible.size === data.total &&
      items.length === Math.min(data.total, 12) &&
      new Set(items.map((x) => x.book)).size === items.length &&
      items.every(
        (x, i) =>
          x.id === "A" + String(i + 1).padStart(2, "0") &&
          eligible.has(x.book) &&
          x.time === rec.board.get(x.book)?.time &&
          x.price === rec.board.get(x.book)?.price &&
          x.turnover === rec.board.get(x.book)?.turnover &&
          (!x.news ||
            (x.news.published <= x.news.seen &&
              x.news.seen <= rec.at &&
              rec.at - x.news.published <= 48 * 60 * minute)),
      ),
    "Modellernas underlag avviker från urvalet vid beslutet.",
  );
  const wanted = rec.point.ids[rec.point.picks.readUInt16LE(2 * idx)][0];
  expect(
    ids.get(picks.locked)?.book === wanted &&
      picks.volume === items[0].id &&
      Object.keys(picks).length === 7 &&
      ["volume", "trend", "fund", "event", "reverse", "risk", "locked"].every(
        (k) => picks[k] === null || ids.has(picks[k]),
      ),
    "Ett modellval saknar stöd i den låsta omgången.",
  );
  checkChoices(data, rec, wanted);
  if (r.state !== null) {
    expect(
      r.aiDay === day &&
        r.sent >= locked &&
        r.sent < anchor &&
        r.sent <= now &&
        (r.state === "accepted"
          ? r.received >= r.sent && r.received < anchor && (r.pick === null || ids.has(r.pick))
          : r.pick === null),
      "AI-val eller svarstid avviker.",
    );
  }
  if (r.labels === null) return { done: false, n: 0 };
  expect(due <= now, "Omgången har ett för tidigt resultat.");
  const expected = {},
    reasons = new Map();
  for (const x of items) {
    expected[x.id] = measure(rec.after, x.book, anchor, close, (why) => {
      reasons.set(x.id, why);
      return null;
    });
  }
  expect(equal(JSON.parse(r.labels), expected), "Modellutfallen avviker från senare avslut.");
  // One missing instrument can account for several model choices. An
  // abstention and an unanswered AI request are neither trades nor price gaps.
  const { comparison } = ctx;
  for (const why of reasons.values()) comparison.reasons[why]++;
  const choices = { ...picks };
  if (r.state === "accepted") choices.ai = r.pick;
  for (const [model, id] of Object.entries(choices)) {
    const stats = (comparison.models[model] ??= {
      abstained: 0,
      measured: 0,
      missing: 0,
      againstLock: 0,
    });
    if (!id) stats.abstained++;
    else if (reasons.has(id)) stats.missing++;
    else {
      stats.measured++;
      if (id !== picks.locked && expected[picks.locked]) stats.againstLock++;
    }
  }
  return { done: true, n: items.length - reasons.size, missing: reasons.size };
}

// One day at a time. An unfinished day keeps its pending observations.
export function verifySession({ archive, file, run, day, clock = Date.now }) {
  expect(
    Number.isSafeInteger(run) && run > 0 && /^\d{4}-\d\d-\d\d$/.test(day),
    "Välj ett prov och datum.",
  );
  const { open, close } = dayBounds(day);
  const { meta, rounds, packets, decisions, totals, paths } = snapshot({ archive, file, run, day });
  const now = clock(),
    { rule } = meta,
    idx = Number(rule.slice(1)) - 1;
  expect(/^S\d{5}$/.test(rule) && idx >= 0 && idx < N, "Okänd låst regel.");
  expect(
    packets.length <= 750 && decisions.length <= packets.length,
    "För många poster under en handelsdag.",
  );
  const frame = tape(packets);
  let gaps = 0;
  for (const [i, f] of packets.entries()) {
    expect(
      Number.isSafeInteger(f.fetched) &&
        f.fetched >= Math.max(open, meta.from) &&
        f.fetched <= now &&
        f.fetched <= close + 25 * minute,
      "Ogiltig listtid.",
    );
    if (i > 0) {
      const dt = f.fetched - packets[i - 1].fetched;
      expect(dt >= 45000, "Listorna ligger för tätt.");
      if (dt > 90000) gaps++;
    }
  }
  const cut = meta.archive ? meta.cut : meta.from;
  const forward = { decisions: 0, pending: 0, measured: 0, missing: 0, nonOverlapping: 0 };
  let priorEnd = 0;
  const scores = new Float64Array(4 * N),
    vectors = Buffer.alloc(2 * N * decisions.length);
  const used = new Set(),
    byCut = new Map(rounds.map((r) => [JSON.parse(r.body).cut, r]));
  let lastRound,
    atIndex = -1,
    ready = 0,
    measured = 0,
    most = 0,
    chosen = 0,
    same = 0,
    later = 0;
  const comparison = {
    rounds: rounds.length,
    settled: 0,
    pending: 0,
    measured: 0,
    missing: 0,
    attempts: 0,
    reasons: { noFirst: 0, lateFirst: 0, noSecond: 0, lateSecond: 0 },
    models: {},
  };
  for (const [j, d] of decisions.entries()) {
    const k = packets.findLastIndex((f) => f.fetched <= d.at),
      start = packets[k]?.fetched;
    expect(
      k >= 6 &&
        k > atIndex &&
        d.at <= now &&
        d.at + 6 * minute <= close &&
        d.at - start < 45000 &&
        d.deadline === d.at + followUp,
      "Beslutets tid eller historik avviker.",
    );
    atIndex = k;
    const past = Array.from({ length: 7 }, (_, i) => frame(k - 6 + i));
    const point = choose(past);
    expect(
      point &&
        equal(point.ids, unpack(d.ids)) &&
        point.distinct === d.distinct_n &&
        point.picks.equals(d.picks),
      "Låsta val avviker från sju då kända listor.",
    );
    const after = [];
    if (d.labels || byCut.has(d.at)) {
      for (let i = k + 1; i < packets.length && packets[i].fetched <= d.at + 30 * minute; i++)
        after.push(frame(i));
    }
    const ids = point.ids;
    let labels, control;
    if (d.labels !== null) {
      expect(
        d.deadline <= now ||
          (meta.end >= d.at && meta.end <= now) ||
          (meta.archive && meta.until <= now),
        "Ett beslut har ett för tidigt resultat.",
      );
      labels = ids.map(([book]) => measure(after, book, d.at, close));
      const valid = labels.filter(Boolean);
      control =
        valid.length < 2 ? null : valid.reduce((sum, r) => sum + r.moveBps, 0) / valid.length;
      expect(
        equal(unpack(d.labels), labels) && d.control === control,
        "Beslutets utfall avviker från senare avslut.",
      );
      ready++;
    } else expect(d.control === null, "Mätvärde utan avslut.");
    if (Number.isSafeInteger(cut) && d.at >= cut) {
      forward.decisions++;
      const selected = labels?.[point.picks.readUInt16LE(2 * idx)];
      if (!labels) forward.pending++;
      else if (!selected || control === null) forward.missing++;
      else {
        forward.measured++;
        // Take the first measurable pair in decision order and skip later
        // intervals sharing any of its time, including either endpoint.
        if (selected.from > priorEnd) {
          forward.nonOverlapping++;
          priorEnd = selected.to;
        }
      }
    }
    const votes = new Uint16Array(ids.length);
    for (let i = 0; i < N; i++) {
      const n = point.picks.readUInt16LE(i * 2);
      vectors.writeUInt16LE(n, 2 * (i * decisions.length + j));
      votes[n]++;
      if (!labels || control === null || !labels[n]) continue;
      const move = labels[n].moveBps;
      scores[4 * i]++;
      scores[4 * i + 1] += move;
      scores[4 * i + 2] += control;
      scores[4 * i + 3] += Number(move > control);
      measured++;
    }
    for (const [i, count] of votes.entries()) {
      if (!count) continue;
      chosen++;
      if (!labels || control === null || !labels[i]) continue;
      later++;
      used.add([ids[i][0], labels[i].from, labels[i].to].join("/"));
    }
    most += Math.max(...votes);
    same += votes[point.picks.readUInt16LE(2 * idx)];
    const r = byCut.get(d.at);
    if (r) {
      const result = validateRound(
        r,
        { at: d.at, start, first: past[0].byBook, board: past[6].byBook, point, after },
        { run, day, rule, idx, open, close, now, previous: lastRound, comparison },
      );
      lastRound = r;
      if (r.state !== null) comparison.attempts++;
      if (result.done) {
        comparison.settled++;
        comparison.measured += result.n;
        comparison.missing += result.missing;
      } else comparison.pending++;
      byCut.delete(d.at);
    }
  }
  expect(
    !byCut.size &&
      comparison.settled + comparison.pending === comparison.rounds &&
      comparison.attempts <= 1,
    "En modellomgång saknar beslut eller har dubbla försök.",
  );
  validateTotals(totals, scores, ready);
  // Compare exact index sequences within this day, independent of the
  // incremental partition in the terminal. The smallest rule ID represents a tie.
  const pathsById = new Map(),
    width = decisions.length * 2;
  const classes = paths && Buffer.from(paths);
  if (classes) expect(classes.length === 2 * N && width > 0, "Ofullständig valserie.");
  if (width)
    for (let i = 0; i < N; i++) {
      const path = vectors.toString("base64", i * width, (i + 1) * width);
      if (!pathsById.has(path)) pathsById.set(path, i);
      if (classes)
        expect(
          classes.readUInt16LE(2 * i) === pathsById.get(path),
          "Grupperade valserier avviker.",
        );
    }
  const n = decisions.length;
  return {
    run,
    day,
    rule,
    archive: !!meta.archive,
    frames: packets.length,
    first: packets[0]?.fetched ?? null,
    last: packets.at(-1)?.fetched ?? null,
    gaps,
    decisions: n,
    settled: ready,
    pending: n - ready,
    overdue: decisions.filter((d) => !d.labels && d.deadline <= now).length,
    votes: {
      total: n * N,
      measured,
      missing: ready * N - measured,
      pending: (n - ready) * N,
      paths: pathsById.size,
      pathTable: !!classes,
      largestShare: n ? most / (n * N) : null,
      lockedShare: n ? same / (n * N) : null,
    },
    distinct: { choices: chosen, measured: later, printPairs: used.size },
    locked: { measured: scores[4 * idx], missing: ready - scores[4 * idx], pending: n - ready },
    afterLock: Number.isSafeInteger(cut) ? forward : null,
    comparison,
  };
}

if (import.meta.main) {
  const [day, id, folder = "state", ...rest] = process.argv.slice(2);
  if (!day || !/^[1-9]\d*$/.test(id) || rest.length) {
    console.error("Använd node experiments/verify-session.mjs ÅÅÅÅ-MM-DD provnummer [datamapp]");
    process.exitCode = 2;
  } else {
    try {
      const data = verifySession({
        archive: join(folder, "strategies.sqlite"),
        file: join(folder, "insights.sqlite"),
        day,
        run: Number(id),
      });
      console.log(JSON.stringify(data, null, 2));
    } catch (error) {
      console.error(
        "Kontrollen avbröts.",
        error instanceof Mismatch
          ? error.message
          : "Kontrollera handelsdatum och lokala datafiler.",
      );
      process.exitCode = 1;
    }
  }
}
