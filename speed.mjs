// Endast publika vyer. En varm söksida och ett kortlivat uppslag per entydig träff.
// Varken BankID, konton eller kursvärden lagras i sökcachen.
import { z } from "zod";
import { instrument, lookup, guard } from "./bank-link.mjs";

const row = z.object({
  type: instrument.shape.type,
  orderBookId: instrument.shape.book,
  title: z.string().trim().min(1).max(200),
  flagCode: z.string().max(3).nullish(),
  price: z
    .object({
      currency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .nullish(),
    })
    .nullish()
    .catch(null),
});
export function verifiedHits(raw, query, type) {
  if (
    !Array.isArray(raw?.hits) ||
    raw.hits.length > 1000 ||
    (raw.searchQuery != null && raw.searchQuery !== query)
  )
    throw Error();
  const hits = [];
  for (const item of raw.hits) {
    const value = row.safeParse(item).data;
    if (!value || (type !== "all" && value.type !== type)) continue;
    hits.push({
      book: value.orderBookId,
      type: value.type,
      title: value.title,
      country: value.flagCode,
      currency: value.price?.currency ?? null,
    });
    if (hits.length === 12) break;
  }
  const facets = raw.facets?.types;
  const count =
    Array.isArray(facets) && facets.every((f) => Number.isSafeInteger(f?.count) && f.count >= 0)
      ? facets
          .filter(
            (f) =>
              instrument.shape.type.safeParse(f.type).success &&
              (type === "all" || type === f.type),
          )
          .reduce((n, f) => n + f.count, 0)
      : null;
  return {
    hits,
    count,
    complete:
      count !== null &&
      count === hits.length &&
      new Set(hits.map((h) => h.type + "/" + h.book)).size === count,
  };
}
export function publicDesk({ load, root, clock = Date.now, detail }) {
  let browser,
    page,
    closed = false,
    timer,
    preview;
  const cache = new Map();
  async function drop() {
    clearTimeout(timer);
    const old = browser;
    browser = page = preview = undefined;
    await old?.then((b) => b.close()).catch(() => {});
  }
  function touch() {
    clearTimeout(timer);
    timer = setTimeout(() => void drop(), 240000);
    timer.unref();
  }
  async function processFor(m) {
    if (closed) throw Error();
    touch();
    if (!browser) {
      const current = (browser = m.stock.newChrome());
      try {
        const b = await current;
        b.on("disconnected", () => {
          if (current === browser) {
            browser = page = preview = undefined;
          }
        });
      } catch (e) {
        if (browser === current) browser = undefined;
        throw e;
      }
    }
    if (!browser || closed) throw Error();
    return browser;
  }
  async function prepare(m) {
    const p = await m.stock.marketPage(await processFor(m));
    try {
      const response = await p.goto(m.stock.site + "/", {
        waitUntil: "domcontentloaded",
        timeout: 14000,
      });
      if (!response?.ok() || new URL(p.url()).origin !== m.stock.site) throw Error();
      const consent = p.locator('[data-e2e="accept-necessary-cookies"]').first();
      await consent.click({ timeout: 1800 }).catch(() => {});
      await p.locator('[data-e2e="menuSearchButton"]').first().click({ timeout: 4500 });
      const field = p.locator('[data-e2e="search-query"]').first();
      await field.waitFor({ timeout: 3500 });
      return { p, field };
    } catch (e) {
      await p
        .context()
        .close()
        .catch(() => {});
      throw e;
    }
  }
  function ready(m) {
    touch();
    if (!page) {
      const starting = (page = prepare(m));
      starting.catch(() => {
        if (starting === page) page = undefined;
      });
    }
    return page;
  }
  async function read(m, fn) {
    const p = await m.stock.marketPage(await processFor(m));
    try {
      return await fn(p);
    } finally {
      await p
        .context()
        .close()
        .catch(() => {});
    }
  }
  async function find(m, args, publicOnly) {
    const { query, type } = guard(lookup, args);
    const key = type + "/" + query;
    const previous = cache.get(key);
    let result;
    if (previous && clock() >= previous.at && clock() - previous.at < 300000)
      result = previous.result;
    else {
      try {
        const { p, field } = await ready(m);
        if (new URL(p.url()).origin !== m.stock.site || !(await field.isVisible())) throw Error();
        if (await field.inputValue()) await field.fill("");
        const [response] = await Promise.all([
          p.waitForResponse((r) => m.stock.matchesSearch(r, p, query), { timeout: 4500 }),
          field.fill(query, { timeout: 2000 }),
        ]);
        result = verifiedHits(await response.json(), query, type);
        if (
          type !== "all" &&
          (!result.hits.length || (result.count > result.hits.length && result.hits.length < 12))
        )
          result = undefined;
      } catch {
        const old = page;
        page = undefined;
        await old?.then(({ p }) => p.context().close()).catch(() => {});
      }
      if (!result) {
        const x = await read(m, (p) => m.stock.searchResults(p, query, type));
        result = {
          hits: x.instruments.map(({ title, type, book, country, currency }) => ({
            title,
            type,
            book,
            country,
            currency,
          })),
          count: x.matchingCount,
          complete: x.complete,
        };
      }
      if (result.hits.length) {
        cache.set(key, { at: clock(), result });
        if (cache.size > 40) cache.delete(cache.keys().next().value);
      }
    }
    const hit = result.hits[0];
    if (
      publicOnly &&
      result.complete &&
      result.hits.length === 1 &&
      hit.type === "STOCK" &&
      !preview &&
      !closed
    ) {
      const item = { type: hit.type, book: hit.book };
      const next = (preview = {
        book: hit.book,
        at: clock(),
        promise: read(m, (p) => detail(p, m, item, "today", false)).catch(() => null),
      });
      setTimeout(() => {
        if (preview === next) preview = undefined;
      }, 12000).unref();
    }
    return result;
  }
  return {
    find,
    async warm() {
      if (!root || closed) return false;
      try {
        await ready(await load(root));
        return true;
      } catch {
        return false;
      }
    },
    async instrument(m, args, task) {
      const old = preview;
      if (
        old &&
        args.type === "STOCK" &&
        args.book === old.book &&
        args.span === "today" &&
        !args.quick
      ) {
        preview = undefined;
        if (clock() >= old.at && clock() - old.at < 12000) {
          const saved = await old.promise;
          if (
            saved &&
            saved.book === args.book &&
            saved.type === args.type &&
            saved.span === args.span &&
            clock() >= saved.asOf &&
            clock() - saved.asOf < 12000
          )
            return saved;
        }
      }
      return read(m, task);
    },
    async close() {
      closed = true;
      cache.clear();
      await drop();
    },
  };
}
