import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { strategyLab } from "../strategy-lab.mjs";
import { insights } from "../insights.mjs";
import { newsEvent } from "../pulse.mjs";

export const minute = 60000,
  start = Date.parse("2026-12-30T09:30:00+01:00");
export function snapshot(i = 0, size = 6) {
  const fetched = start + i * minute;
  const rows = Array.from({ length: size }, (_, j) => {
    const book = String(30001 + j),
      ticker = "TEST " + (j + 1);
    const price = 100 + ((j + 1) * i) / 100;
    return {
      book,
      ticker,
      name: "Exempel " + (j + 1),
      venue: "XSTO",
      companyId: String(2001 + j),
      currency: "SEK",
      price,
      day: 1 + j / 10,
      week: 2,
      month: 3,
      year: 7,
      time: fetched - 15 * minute,
      bid: price - 0.05,
      ask: price + 0.05,
      turnover: 4000000 + (size - j) * 100000 + i * 20000,
      volume: 30000,
      report: "2027-01-19",
      pe: price / 5,
      yield: 3,
      cap: 1e10,
      fund: {
        eps: 5,
        pb: 2,
        roce: 6 + j * 2,
        roe: 20,
        margin: 10,
        debt: 2.1,
        earnings: 2000,
        cash: 2800,
        sales: 20000,
        payout: 40,
        owners: 4325,
        ownersMonth: 4,
        shorts: 1.04,
      },
    };
  });
  return {
    rows,
    expected: size,
    fetched,
    stale: false,
    sectors: [
      { id: "8", name: "Energi", count: Math.ceil(size / 2) },
      { id: "29", name: "Industri", count: Math.floor(size / 2) },
    ],
  };
}

export function setup(dir, { response, sector, session = true } = {}) {
  const archive = join(dir, "lab.sqlite"),
    file = join(dir, "research.sqlite");
  let now = start,
    lab,
    desk,
    prompts = [],
    calls = 0;
  const clock = () => now;
  const models = {
    prepare(_, opt, text) {
      prompts.push(text);
      return { uid: randomUUID(), text };
    },
    async complete() {
      calls++;
      if (response)
        return response(
          () => now,
          (t) => {
            now = t;
          },
        );
      return { answer: '{"antal":6,"val":"A01"}' };
    },
  };
  function open() {
    lab = strategyLab({ file: archive, clock, auto: false, onDecision: (r) => desk.decision(r) });
    desk = insights({
      file,
      archive,
      models,
      clock,
      readSector: sector,
      session: () =>
        session
          ? { status: () => ({ connected: true, models: [{ slug: "test", label: "Test" }] }) }
          : null,
    });
  }
  open();
  function begin() {
    const p = lab.handle("preview", { days: 1, rule: "S05000" });
    const run = lab.handle("start", { token: p.token }).id;
    lab.handle("feed", { running: true });
    return run;
  }
  function frame(i, custom = () => {}) {
    const b = snapshot(i);
    custom(b);
    now = b.fetched + 100;
    const ok = lab.record(b);
    desk.observe(b);
    return ok;
  }
  function news(text, book = "30002", at = now - 30000) {
    const row = newsEvent({ title: text, publisher: "Källa", at }, "company", book, now);
    desk.news([row]);
    return row.id;
  }
  const close = () => {
    desk.close();
    lab.close();
  };
  return {
    begin,
    frame,
    news,
    close,
    clock,
    file,
    archive,
    prompts,
    get calls() {
      return calls;
    },
    get desk() {
      return desk;
    },
    get lab() {
      return lab;
    },
    set(t) {
      now = t;
    },
    restart() {
      close();
      open();
      lab.handle("feed", { running: true });
    },
    run: (cmd, args) => desk.handle(cmd, args),
  };
}
