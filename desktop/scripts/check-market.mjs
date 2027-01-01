import { createServer } from "vite";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  logLevel: "error",
});
try {
  const { localSearch, sorted } = await server.ssrLoadModule("/src/stockholm.tsx");
  const { mergeSources, collectNews, isProductNotice, publicStories } =
    await server.ssrLoadModule("/src/news.tsx");
  const flat = { book: "1292424", ticker: "FLAT B", name: "Flat Capital B", day: 1, turnover: 20 };
  const rows = [
    { ...flat, name: "Annat bolag", ticker: "ABC", book: "9", day: null },
    flat,
    { ...flat, name: "Test", ticker: "TEST", book: "10" },
    { ...flat, name: "Test B", ticker: "TEST B", book: "2", day: -1 },
  ];
  const { suggestion } = await server.ssrLoadModule("/src/chat-context.tsx");
  const { questionIndex } = await import("../../chat-scope.mjs");
  const named = questionIndex(rows);
  assert.deepEqual(named("Analysera Flat Capital B.", "5364").books, [flat.book]);
  assert.equal(named("Analysera Flat Capital").kind, "free");
  assert.deepEqual(named("Flat Capital B och Annat bolag").books, [flat.book, "9"]);
  assert.deepEqual(named("Flat Capital B", flat.book).books, [flat.book]);
  assert.match(suggestion("H&M B", "earnings"), /H&M B/);
  const ids = (list) => list.map((s) => s.book);
  for (const q of ["flat    capital", "FLAT B", flat.book]) {
    assert.deepEqual(ids(localSearch(rows, q)), [flat.book]);
  }
  assert.deepEqual(ids(sorted(rows, "day", true)), ["10", flat.book, "2", "9"]);
  assert.deepEqual(ids(sorted(rows, "day", false)), ["2", "10", flat.book, "9"]);
  assert.deepEqual(ids(rows), ["9", flat.book, "10", "2"]);
  for (const text of [
    "Derivatives - New Strikes",
    "Structured Products (Record Id 1)",
    "Mini Futures",
    "Certifikat",
    "Warrants",
  ])
    assert.ok(isProductNotice(text));
  assert.equal(isProductNotice("Shares subscribed with option rights"), false);
  const info = {
    type: "STOCK",
    access: "public",
    book: flat.book,
    ticker: flat.ticker,
    span: "today",
    newsAt: 90,
    news: [{ title: "En rubrik", source: "Exempel", at: 55 }],
  };
  const stock = { book: flat.book, id: flat.ticker };
  assert.equal(publicStories(info, stock, 100).stories[0].publisher, "Exempel");
  for (const other of [
    { access: "session" },
    { book: "5247" },
    { ticker: "INVE B" },
    { newsStale: true },
    { newsAt: 102 },
    { type: "FUND" },
  ])
    assert.equal(publicStories({ ...info, ...other }, stock, 100), undefined);
  const story = { title: "Test med  två ord", at: 10, publisher: "Nyhetskälla" };
  const update = { ...story, title: "Test med två ord", url: "https://example.com/1" };
  const group = { key: "main", stories: [update, { ...story, at: 20 }], fetched: 100 };
  const [failed] = mergeSources([group], [{ key: "main", unavailable: true, stories: [] }]);
  assert.equal(failed.unavailable, true);
  assert.equal(failed.fetched, group.fetched);
  assert.deepEqual(mergeSources([failed], [group]), [group]);
  const feed = collectNews([flat], { [flat.book]: { stories: [story], fetched: 120 } }, [failed]);
  assert.deepEqual(
    feed.map((s) => s.at),
    [20, 10],
  );
  assert.equal(feed[1].url, update.url);
  console.log("Lokal sökning, sortering, tidsordning, dubbletter och återhämtning godkända.");
} finally {
  await server.close();
}
