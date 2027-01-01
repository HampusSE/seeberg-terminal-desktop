import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush, setTimeout as sleep } from "node:timers/promises";
import { deskHub } from "../hub.mjs";
import { firstShare, localPaper, paperPlan } from "../day-run.mjs";
import { embeddedConnection } from "../embedded.mjs";
const t0 = Date.parse("2026-12-29T11:00:00Z");
const base = { day: "2026-12-29", duration: 2, book: "5247", capital: 1000 };
function stock(at, age = 4000, real = true) {
  const end = Math.floor((at - age) / 60000) * 60000;
  return {
    book: "5247",
    mic: "XSTO",
    currency: "SEK",
    period: "today",
    resolution: "minute",
    retrieved: at,
    market: { currentStatus: "OPEN", marketOpen: true },
    quote: { last: 426.65, isRealTime: real, timeOfLast: at - age },
    bars: Array.from({ length: 21 }, (_, i) => ({
      timestamp: end - (21 - i) * 60000,
      close: i === 20 ? 427 : 426,
    })),
  };
}
const sdk = {
  stock: { freshness: () => "realtime" },
  analysis: {
    Paper: class {
      observe() {}
      result() {
        return { fills: [], quantity: 0, stopped: false };
      }
    },
  },
};
test("En hel aktie kräver köpavgift och avrundat prispåslag", () => {
  assert.deepEqual(firstShare(1000, 426.65), { limit: 250, minimum: 427.87, fits: false });
  assert.equal(firstShare(1000, 248.87).fits, true);
  assert.equal(firstShare(1000, 248.88).fits, false);
  assert.equal(firstShare(10000, 426.65).fits, true);
  assert.equal(firstShare(1000, Infinity), undefined);
});
test("Kursprovet läser enbart Investor B två gånger och avslutar WebView2 utan kontoval", async (t) => {
  let at = t0,
    reads = 0,
    closed = 0;
  let calls = [];
  const fake = {
    ...sdk,
    stock: {
      ...sdk.stock,
      parseOpeningStock(book) {
        assert.equal(book, "5247");
        return reads === 1 ? stock(at, 940000, false) : stock(at);
      },
    },
  };
  const port = {
    async call(x) {
      calls.push(x.cmd);
      if (x.cmd === "login") return { signed: true };
      if (x.cmd === "close") closed++;
      if (x.cmd === "read") {
        reads++;
        assert.equal(x.kind, "STOCK");
        assert.equal(x.book, "5247");
      }
      if (x.cmd === "poll")
        return {
          items: ["info", "quote", "today", "marketplace"].map((key) => ({
            key,
            data: { ok: true },
            status: 200,
          })),
        };
      return true;
    },
  };
  const hub = deskHub({
    root: "mock",
    clock: () => at,
    load: async () => fake,
    marketList: async () => ({
      fetched: t0,
      rows: [{ book: "5247", venue: "XSTO", time: t0 - 930000 }],
    }),
    connect: embeddedConnection(port, { clock: () => at, wait: async () => {} }),
  });
  t.after(() => hub.close());
  const call = (cmd, data = {}) => hub.handle(cmd, data);
  await assert.rejects(call("review", { mode: "test", history: true }));
  const { token } = await call("review", { mode: "test" });
  assert.equal(calls.length, 0);
  await call("connect", { token });
  await flush();
  const active = await call("status");
  assert.equal(active.state, "testing");
  assert.equal(active.portfolio, undefined);
  assert.equal(active.job.reference.seconds, 930);
  assert.equal(active.until, t0 + 120000);
  for (const cmd of [
    "refresh",
    "bank-page",
    "select",
    "connect",
    "arm",
    "instrument",
    "handoff",
    "preview",
    "schedule",
    "prompt",
  ])
    await assert.rejects(call(cmd, { token }), /kursprovet/);
  assert.deepEqual(calls, ["begin", "login"]);
  at += 20000;
  await sleep(1150);
  let live = (await call("status")).job;
  assert.equal(live.skipped, 1);
  assert.equal(live.count, 0);
  assert.equal(live.checks[0].reason, "unconfirmed");
  assert.equal(live.paper, undefined);
  at += 60000;
  await sleep(1150);
  live = (await call("status")).job;
  assert.equal(live.count, 1);
  assert.equal(live.capacity.fits, false);
  assert.equal(live.decision, "budget");
  at = t0 + 120000;
  const result = await call("status");
  assert.equal(result.state, "offline");
  assert.equal(result.id, undefined);
  assert.equal(result.trialResult.checks.length, 2);
  assert.equal(result.trialResult.state, "finished");
  assert.equal(reads, 2);
  assert.equal(closed, 1);
  await assert.rejects(call("connect", { token }));
  assert.equal((await call("close")).trialResult, undefined);
});
test("Kursprovet vägrar stängd marknad och en inloggning som tar för lång tid", async (t) => {
  let at = Date.parse("2026-12-29T16:24Z"),
    closed = 0;
  const hub = deskHub({
    root: "mock",
    clock: () => at,
    load: async () => sdk,
    connect: async () => ({
      embedded: true,
      marketLogin: async () => {
        at += 70000;
      },
      close: async () => {
        closed++;
      },
    }),
  });
  t.after(() => hub.close());
  await assert.rejects(hub.handle("review", { mode: "test" }));
  at -= 120000;
  const { token } = await hub.handle("review", { mode: "test" });
  await hub.handle("connect", { token });
  await flush();
  assert.equal((await hub.handle("status", {})).state, "failed");
  assert.equal(closed, 1);
});
test("Missad realtid och en ogiltig kurs särredovisas utan att några avslut sker", async () => {
  for (const [reason, create] of [
    ["early", (at) => stock(at, 21000)],
    ["stale", (at) => stock(at, 31000)],
    [
      "invalid",
      (at) => {
        const x = stock(at);
        x.quote.last = "426";
        return x;
      },
    ],
    ["closed", (at) => ({ ...stock(at), market: { marketOpen: false } })],
  ]) {
    let at = t0;
    const job = localPaper({ clock: () => at, read: async () => ({ m: sdk, s: create(at) }) });
    job.arm(paperPlan(base, t0), 20000);
    at += 20000;
    await job.advance();
    assert.equal(job.view().checks[0].reason, reason);
    assert.equal(job.view().paper, undefined);
  }
});

test("Ett granskat tiominutersprov kontrollerar ett aktieslag i taget utan kontoläsning", async (t) => {
  let at = t0,
    closeCount = 0,
    books = [];
  const hub = deskHub({
    root: "mock",
    clock: () => at,
    load: async () => sdk,
    marketList: async () => ({
      fetched: at,
      expected: 1,
      stale: false,
      rows: [
        {
          name: "Exempel",
          book: "123",
          currency: "SEK",
          venue: "XSTO",
          time: at - 960000,
          day: 1,
          turnover: 4000000,
          bid: 99.9,
          ask: 100,
        },
      ],
    }),
    connect: async () => ({
      embedded: true,
      panel: () => null,
      marketLogin: async () => {},
      opening: async (book) => {
        books.push(book);
        const s = stock(at);
        s.book = book;
        s.quote = {
          ...s.quote,
          last: 100,
          buy: 99.9,
          sell: 100,
          updated: at,
          changePercent: 2,
          totalVolumeTraded: 30000,
          volumeWeightedAveragePrice: 100,
        };
        return s;
      },
      close: async () => {
        closeCount++;
      },
    }),
  });
  t.after(() => hub.close());
  const call = (cmd, args = {}) => hub.handle(cmd, args);
  await assert.rejects(call("review", { mode: "test", scan: true, capital: 10000 }));
  const { token } = await call("review", { mode: "test", scan: true });
  await call("connect", { token });
  await flush();
  let active = await call("status");
  assert.equal(active.state, "scanning");
  assert.equal(active.until, t0 + 600000);
  assert.equal(active.scan.plan.capital, 1000);
  assert.equal(active.portfolio, undefined);
  assert.equal(active.accounts, undefined);
  await assert.rejects(call("refresh"));
  await assert.rejects(call("bank-page"));
  await assert.rejects(call("instrument"));
  at += 15000;
  await sleep(1150);
  active = await call("status");
  assert.equal(active.scan.checks, 1);
  assert.equal(active.scan.verified, 1);
  assert.deepEqual(books, ["123"]);
  at = t0 + 600000;
  const done = await call("status");
  assert.equal(done.state, "offline");
  assert.equal(done.scanResult.state, "finished");
  assert.equal(done.scanResult.checks, 1);
  assert.equal(closeCount, 1);
  assert.equal((await call("close")).scanResult, undefined);
  await assert.rejects(call("review", { mode: "test", compare: true }));
  await assert.rejects(call("review", { mode: "test", scan: true, compare: true, history: true }));
  const comparison = { mode: "test", scan: true, compare: true };
  const { token: reviewed } = await call("review", comparison);
  await call("connect", { token: reviewed });
  await flush();
  const next = await call("status");
  assert.equal(next.state, "scanning");
  assert.equal(next.until, at + 1800000);
  assert.deepEqual(
    next.scan.ledgers.map((l) => l.cash),
    [1000, 1000, 1000],
  );
  assert.equal(next.portfolio, undefined);
  assert.equal(next.accounts, undefined);
  at += 15000;
  await sleep(1150);
  assert.equal((await call("status")).scan.verified, 1);
  assert.deepEqual(books, ["123", "123"]);
  at = next.until;
  const report = await call("status");
  assert.equal(report.scanResult.state, "finished");
  assert.equal(report.scanResult.ledgers.length, 3);
  assert.equal(closeCount, 2);
  assert.equal((await call("close")).scanResult, undefined);
  at = Date.parse("2026-12-29T16:56:00+01:00");
  await assert.rejects(call("review", comparison));
});
