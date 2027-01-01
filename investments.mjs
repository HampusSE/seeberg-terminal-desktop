import { z } from "zod";
import { check } from "./engine.mjs";
import { day } from "./pulse.mjs";
import { stockholm } from "./public/decision.mjs";
import { outline, scenarios } from "./public/valuation.mjs";
import { stockList } from "./stockholm.mjs";

export const bookId = z.string().regex(/^[1-9]\d{0,14}$/);
const field = z.string().trim().max(800);
const required = field.min(1);
const record = z.strictObject({
  book: bookId,
  previous: z.int().nonnegative(),
  fetched: z.int().positive(),
  thesis: required,
  against: required,
  falsify: required,
  source: required,
  advantage: field,
  capital: field,
  ownership: field,
  reviewOn: z.iso.date(),
  plan: z
    .strictObject({
      years: z.union([z.literal(3), z.literal(5), z.literal(10)]),
      required: z.number().min(0).max(50),
      growth: z.array(z.number().min(-50).max(50)).length(3),
      multiple: z.array(z.number().min(1).max(100)).length(3),
    })
    .nullable(),
});
const buildGroup = (id) => stockList(fetch, Date.now, id)();

export function investments({ db, clock, board, readSector = buildGroup }) {
  db.exec(`CREATE TABLE IF NOT EXISTS profiles_v1 (
    id INTEGER PRIMARY KEY, book TEXT, at INTEGER, body TEXT);
    CREATE INDEX IF NOT EXISTS issuer_v1 ON profiles_v1(book,id);
    CREATE TABLE IF NOT EXISTS sectors_v1 (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT);`);
  let groups = JSON.parse(
    db.prepare("SELECT body FROM sectors_v1 WHERE id=1").get()?.body ?? "null",
  );
  let busy = false,
    cooldown = 0,
    closed = false;
  function sectors() {
    const current = board(),
      now = clock();
    const rows = {};
    if (groups && groups.at <= now && now - groups.at < 31 * day)
      for (const r of current?.rows ?? []) {
        const c = groups.rows[r.book];
        if (c && c.ticker === r.ticker && c.companyId === r.companyId && c.name === r.name)
          rows[r.book] = c.group;
      }
    return { at: groups?.at ?? null, rows, available: current?.sectors?.length ?? 0, busy };
  }
  async function refresh() {
    const list = board(),
      now = clock();
    check(
      !closed && !busy && now >= cooldown && (!groups || now - groups.at >= day),
      "Branscherna är redan hämtade eller laddas. En uppdatering per dygn.",
    );
    const source = list?.sectors;
    check(
      list &&
        !list.stale &&
        list.fetched <= now &&
        now - list.fetched <= 180000 &&
        source?.length &&
        source.length <= 16 &&
        new Set(source.map((g) => g.id)).size === source.length &&
        source.reduce((s, g) => s + g.count, 0) === list.rows.length,
      "Behöver en färsk, komplett branschlista.",
    );
    busy = true;
    cooldown = now + 60000;
    try {
      const byId = new Map(list.rows.map((r) => [r.book, r]));
      const rows = {};
      for (const g of source) {
        const subset = await readSector(g.id);
        check(
          !closed && subset.stale === false && subset.rows.length === g.count,
          "Branschlistan ändrades. Senaste kompletta karta behålls.",
        );
        for (const { book, name, ticker, companyId } of subset.rows) {
          const r = byId.get(book);
          check(
            r && !rows[book] && r.ticker === ticker && r.companyId === companyId && r.name === name,
            "Aktieslag eller bransch kunde inte stämmas av.",
          );
          rows[book] = { ticker, name, companyId, group: g.name };
        }
      }
      check(Object.keys(rows).length === list.expected, "Ofullständig branschlista.");
      const result = { at: clock(), rows };
      db.prepare("INSERT OR REPLACE INTO sectors_v1 VALUES(1,?)").run(JSON.stringify(result));
      groups = result;
    } finally {
      busy = false;
    }
    return sectors();
  }
  const parse = ({ id, book, at, body }) => ({ ...JSON.parse(body), id, book, at });
  function latest(book) {
    return db
      .prepare("SELECT * FROM profiles_v1 WHERE book=? ORDER BY id DESC LIMIT 12")
      .all(book)
      .map(parse);
  }
  function save(args) {
    const input = record.safeParse(args);
    check(input.success, "Beskriv tes, motargument, källa och vad som skulle ändra din bedömning.");
    const { book, previous, fetched, ...notes } = input.data;
    const at = clock(),
      list = board();
    const row = list?.rows.find(
      (r) => r.book === book && r.currency === "SEK" && r.venue === "XSTO",
    );
    check(
      row && !list.stale && fetched === list.fetched && fetched <= at && at - fetched < 180000,
      "Marknadslistan har ändrats eller är gammal. Kontrollera siffrorna igen.",
    );
    check(notes.reviewOn >= stockholm(at), "Välj ett uppföljningsdatum från i dag.");
    const values = notes.plan && scenarios(row, notes.plan);
    check(!notes.plan || values, "Kontrollera vinst, P/E och ordningen i scenarierna.");
    const old = latest(book)[0];
    check((old?.id ?? 0) === previous, "Det finns en nyare version. Läs om analysen.");
    const { name, ticker, companyId, price, time, pe, fund, currency, venue } = row;
    const snapshot = { name, ticker, companyId, price, time, pe, fund, currency, venue, fetched };
    db.prepare("INSERT INTO profiles_v1(book,at,body) VALUES(?,?,?)").run(
      book,
      at,
      JSON.stringify({ ...notes, snapshot, values, checks: outline(row).checks }),
    );
    return latest(book);
  }
  function overview() {
    return db
      .prepare(
        `SELECT * FROM profiles_v1 WHERE id IN (SELECT MAX(id) FROM profiles_v1 GROUP BY book)
        ORDER BY id DESC`,
      )
      .all()
      .map(parse)
      .map(({ book, reviewOn, id, at, snapshot: s }) => ({
        book,
        reviewOn,
        id,
        at,
        name: s.name,
        companyId: s.companyId,
        ticker: s.ticker,
        price: s.price,
      }))
      .sort((a, b) => a.reviewOn.localeCompare(b.reviewOn) || b.id - a.id);
  }
  return {
    sectors,
    refresh,
    latest,
    save,
    overview,
    close() {
      closed = true;
    },
  };
}
