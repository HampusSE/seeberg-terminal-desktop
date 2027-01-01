import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archive, bounded, workbook } from "../archive.mjs";
import { history } from "../breadth.mjs";
import { surprise, insider } from "../public/events.mjs";
import { shorts, filings, events, parsePage } from "../filings.mjs";
import { combined, momentum, compareModel } from "../momentum.mjs";
import { calendar, panel } from "../trial.mjs";
import { design, forward } from "../forward.mjs";
import { radar } from "../radar.mjs";
import { replay } from "../intraday.mjs";
import { serve } from "../server.mjs";
import catalog from "../nasdaq.json" with { type: "json" };
const now = Date.parse("2026-12-28T15:00:00Z");
const temp = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "stockholm-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
test("Separata kostnadsfall med samma slutkurser och låsning före börsdagen", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const cards = panel.map(({ id, book }, i) => ({
    id,
    book,
    at: now,
    quoteAt: now,
    ratios: { priceEarningsRatio: 10 + i, returnOnCapitalEmployed: 0.2 },
  }));
  const a = forward(db);
  a.lock(cards, design(cards, now).digest, now);
  const records = panel.map(({ id, book }, i) => ({
    id,
    book,
    bars: calendar.map((date) => ({
      date,
      open: 10000,
      close: date === "2026-11-30" ? 10000 + 10 * i : 10000,
    })),
  }));
  const model = momentum(db, a.load, () => records);
  const p = model.plan();
  assert.equal(p.weights.length, 8);
  assert.equal(
    p.weights.reduce((n, w) => n + w.budget, 0),
    8000000,
  );
  assert.equal(p.weights.find((w) => w.id === "AZN").momentum, 1);
  assert.throws(() => model.lock(p.digest, now + 86400000));
  assert.throws(() => model.lock("ändrat", now));
  model.lock(p.digest, now);
  model.lock(p.digest, now);
  const data = model.get();
  assert.equal(data.digest, p.digest);
  const base = a.load(),
    daily = base.dates.map((date, i) => ({
      timestamp: Date.parse(date + "T10:00Z"),
      close: 100 + i / 20,
    }));
  for (const w of base.weights) {
    assert.equal(model.get().outcome, undefined);
    a.capture(w, { observed: daily.at(-1).timestamp + 86400000 }, { daily });
  }
  assert.equal(model.get().outcome.length, 2);
  assert.equal(model.get().outcome[0].previous.gap, 0);
  assert.equal(model.get().outcome[0].passed, false);
  db.prepare("UPDATE momentum SET body=?").run(JSON.stringify({ ...data, version: "ändrad" }));
  assert.throws(() => model.get());
});
test("Delad kursplats ger medelrang. En ändrad decemberkurs ändrar inte momentum", () => {
  const cards = panel.map(({ id, book }) => ({
    id,
    book,
    at: now,
    quoteAt: now,
    ratios: { priceEarningsRatio: 7, returnOnCapitalEmployed: 0.12 },
  }));
  const rows = panel.map(({ id, book }) => ({
    id,
    book,
    bars: calendar.map((date) => ({ date, open: 10000, close: 10000 })),
  }));
  const p = design(cards, now),
    a = combined(p, rows);
  assert.ok(a.weights.every((w) => w.momentum === 4.5));
  assert.equal(a.weights[0].book, "5234");
  rows[1].bars.at(-1).close += 100;
  assert.equal(combined(p, rows).digest, a.digest);
  assert.throws(() => combined(p, rows.slice(1)));
  assert.throws(() =>
    combined(
      p,
      rows.map((r) => ({ ...r, bars: r.bars.slice(1) })),
    ),
  );
});
test("Ett enda avgörande bidrag får inte godkänt", () => {
  const position = (v) => ({ net: v, parts: [{ book: "1", id: "a", net: v }], drawdown: 1 });
  assert.equal(compareModel(position(20), position(10)).passed, false);
});
test("Inga månadshopp, kurser efter avnotering eller omdöpta symboler som ny aktie", () => {
  const issue = (month, prices) => ({
    month,
    rows: prices.map((price, i) => ({ id: "A" + month, isin: "A" + i, price })),
  });
  const m = issue("2026-01", [100, 100, 100, 100, 100]),
    b = issue("2026-02", [101, 102, 100, 99, 150]),
    d = issue("2026-04", [1]);
  const x = history([m, b, d], "2026-02");
  assert.equal(x.instruments, 5);
  assert.equal(x.total, 11);
  assert.equal(x.selected.coverage, 0.8);
  assert.equal(x.selected.regime, "Blandat");
  assert.deepEqual([x.selected.up, x.selected.down, x.selected.flat], [2, 1, 1]);
  assert.equal(x.timeline[2].base, 0);
  assert.equal(x.timeline[2].pct, null);
  b.rows[3].delisted = "2026-02-10";
  b.rows.pop();
  const y = history([m, b]);
  assert.equal(y.exits.length, 1);
  assert.deepEqual(y.selected.missing, ["A4"]);
  assert.equal(y.selected.regime, "Otillräckligt underlag");
  assert.equal(y.selected.rows[3].change, null);
  assert.throws(() => history([m, b], "1990-01"));
});
test("Arkiv läses först på publiceringsdagen och fel kontrollsumma stoppar", async (t) => {
  const dir = temp(t);
  mkdirSync(join(dir, "stockholm"));
  const item = catalog[0];
  writeFileSync(join(dir, "stockholm", item.month + ".json"), "{}");
  assert.equal(archive(dir, Date.parse(item.release) - 1).length, 0);
  assert.throws(() => archive(dir, Date.parse(item.release)));
  assert.throws(() => workbook(item, Buffer.from("fel")));
  await assert.rejects(bounded(new Response("1234"), 3));
  assert.equal(catalog.length, new Set(catalog.map((x) => x.month)).size);
  for (const x of catalog) {
    assert.match(x.file, /^https:\/\/attachment\.news\.eu\.nasdaq\.com\/[a-f0-9]{33}$/);
    assert.match(x.normalized, /^[0-9a-f]{64}$/);
    assert.ok(x.release.slice(0, 7) > x.month);
  }
});
test("Underlag från efter rapporten, nominell EBIT och annan valuta får inte jämföras", () => {
  const a = {
      day: "2026-01-01",
      value: 100,
      id: "S",
      unit: "Mkr",
      period: "Q3",
      metric: "Justerad EBITA",
    },
    b = { ...a, value: 102, day: "2026-01-03" };
  assert.equal(surprise(a, b).pct, 2);
  for (const patch of [
    { day: b.day },
    { day: "2026-02-31" },
    { unit: "USD" },
    { id: "T" },
    { metric: "EBIT" },
    { period: "Q2" },
    { value: Infinity },
  ])
    assert.equal(surprise({ ...a, ...patch }, b), null);
  assert.equal(surprise({ ...a, value: -1 }, b).pct, null);
  assert.equal(events([], Date.parse("2026-10-23T10:00Z")).length, 1);
  assert.deepEqual(
    events([], now).map((v) => v.gap),
    [-10, 212],
  );
});
const head =
  "Publiceringsdatum;Emittent;Person i ledande ställning;Befattning;Närstående;Karaktär;Instrumentnamn;Instrumenttyp;ISIN;Transaktionsdatum;Volym;Volymsenhet;Pris;Valuta;Status;Detaljer";
const line =
  '2026-10-20;X;"Person; Ej med";Y;;Förvärv;X;Aktie;SE0000115446;2026-10-19;1 000;Antal;50,00;SEK;;1';
test("Insyn summeras på ISIN och känd publicering, utan personuppgifter", () => {
  const v = insider(
    [
      head,
      line,
      line.replace("Förvärv", "Avyttring"),
      line.replace("SEK", "USD"),
      line.replace("10-20", "10-21"),
    ].join("\n"),
    "2026-10-20",
  );
  assert.equal(v.rows, v.used + v.ignored + v.later + v.uncertain);
  assert.equal(v.later, 1);
  assert.equal(v.ignored, 1);
  assert.equal(v.groups[0].buy, 1000);
  assert.equal(v.groups[0].sell, 1000);
  assert.ok(!JSON.stringify(v).includes("Person"));
  for (const r of [line, line.replace(";;1", ";Rättad;1")]) {
    const a = insider([head, line, r].join("\n"), "2026-11-30");
    assert.equal(a.uncertain, 2);
    assert.equal(a.used, 0);
  }
  assert.throws(() => insider("Fel", "2026-10-31"));
});
test("Anmälans id bevaras och andra aktieslag faller bort i uppslaget", () => {
  const tr = (cells, tag) =>
    "<tr>" + cells.map((s) => "<" + tag + ">" + s + "</" + tag + ">").join("") + "</tr>";
  const a = line.replace('"Person; Ej med"', "Person").split(";");
  a[15] = '<a href="/Index/A0000001-1?x">Detaljer</a>';
  const html = tr(head.split(";"), "th") + tr(a, "td");
  const v = parsePage(html, a[8], "2026-10-21");
  assert.deepEqual(v.ids, ["A0000001-1"]);
  assert.ok(!JSON.stringify(v).includes("Person"));
  assert.equal(v.used, 1);
  assert.equal(parsePage(html, "SE0000000000", "2026-10-21").rows, 0);
  assert.throws(() => parsePage("fel", a[8], "2026-10-21"));
});
const lei = "549300HGV012CNC8JD22";
const html =
  'Aktuella positioner 2026-01-01 Listan uppdaterades: 2026-01-01 15:59 Summa blankning<tr><td><a href="/Emittent?id=' +
  lei +
  '">Volvo</a></td><td>' +
  lei +
  "</td><td>2025-12-22</td><td>2,4</td></tr>";
test("Blankning följer LEI och saknat värde blir aldrig noll", async (t) => {
  const v = shorts(html, now);
  assert.equal(v.rows[1].pct, 2.4);
  assert.equal(v.rows[0].pct, null);
  for (const text of [
    html + html,
    html.replace("15:59", "00:72"),
    html.replace("2025-12-22", "2026-01-02"),
    html.replace("2,4", "-1"),
  ])
    assert.throws(() => shorts(text, now));
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let calls = 0;
  const f = filings(db, async () => {
    calls++;
    return new Response(html);
  });
  await Promise.all([f.refresh(), f.refresh()]);
  assert.equal(calls, 1);
  assert.equal(f.view().rows[1].change, null);
  const g = filings(
    db,
    async () => new Response(html.replace("15:59", "16:00").replace("2,4", "2,9")),
  );
  await g.refresh();
  assert.equal(g.view().rows[1].change, 0.5);
  await assert.rejects(g.page("Okänt"));
});
test("Prisförsämring, avgifter och delavslut stämmer på öret, avbrott ger inget netto", () => {
  const a = replay("limited");
  assert.equal(a.net, -2211);
  assert.equal(a.qty, 0);
  assert.equal(
    a.cost,
    a.log.reduce((s, v) => s + v.fee + v.slippage, 0),
  );
  assert.equal(a.net, a.log.reduce((sum, v) => sum - (v.average ?? 0) * v.qty, 0) - a.cost);
  const r = replay("stale");
  assert.equal(r.net, null);
  assert.equal(r.qty, 99);
});
test("Vid omstart finns avbrutet prov kvar en gång även när nästa körning startar", (t) => {
  const path = join(temp(t), "board.sqlite"),
    a = radar(path);
  const started = { ticket: "pass", test: { book: "5269", qty: 22, net: null } };
  a.note(started);
  a.close();
  const b = radar(path);
  assert.equal(b.recordings()[0].test.net, null);
  b.note({ ticket: "next" });
  assert.equal(b.recordings().length, 1);
  b.close();
});
test("Studier läser bara lokalt, saknar fria nätadresser och går inte att nå i serverläge", async (t) => {
  for (const hosted of [false, true]) {
    const app = await serve({
      dir: temp(t),
      market: null,
      ai: false,
      port: 0,
      ...(hosted
        ? { privateURL: "https://seeberg.test.ts.net", allowedUser: "name@example.com" }
        : {}),
    });
    try {
      const root = app.local;
      const response = await fetch(root + "/studier", {
        headers: hosted ? { "tailscale-user-login": "name@example.com" } : {},
      });
      assert.equal(response.status, hosted ? 404 : 200);
      const post = (path, arg, extra = {}) =>
        fetch(root + "/api/studies/" + path, {
          method: "POST",
          headers: {
            Origin: app.origin,
            "Content-Type": "application/json",
            "X-Terminal": "local",
            ...(hosted ? { "tailscale-user-login": "name@example.com" } : {}),
            ...extra,
          },
          body: JSON.stringify(arg),
        });
      assert.equal((await post("view", {})).status, hosted ? 403 : 200);
      assert.equal(
        (await post("shorts", { url: "http://example.org/" })).status,
        hosted ? 403 : 400,
      );
      assert.equal((await post("view", {}, { Origin: "http://example.org" })).status, 403);
    } finally {
      app.close();
    }
  }
});
