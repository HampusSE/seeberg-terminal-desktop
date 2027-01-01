// Hämtar bara metadata från en fast lista. Ingen fråga, portfölj eller aktiekod följer med.
import { SaxesParser } from "saxes";
import { z } from "zod";
import { check } from "./simulation.mjs";

export const feeds = {
  scb: ["SCB", "https://www.scb.se/feed/statistiknyheter", "/hitta-statistik/"],
  rb: ["Riksbanken", "https://www.riksbank.se/sv/rss/pressmeddelanden/", "/sv/"],
  ecb: ["ECB", "https://www.ecb.europa.eu/rss/press.html", "/press/"],
};
const notices = {
  main: [
    "Nasdaq Main Market",
    "https://api.news.eu.nasdaq.com/news/rss/mainMarketNotices",
    "/view",
  ],
  first: [
    "Nasdaq First North",
    "https://api.news.eu.nasdaq.com/news/rss/firstNorthNotices",
    "/view",
  ],
};
const sources = { ...feeds, ...notices };
const maxSize = 512 * 1024;
const iso = z.iso.datetime({ offset: true });
const rfc =
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}:\d{2}:\d{2}) (GMT|[+-]\d{4})$/;
function time(text) {
  const match = rfc.exec(text);
  if (match) {
    const [, d, m, y, clock, tz] = match;
    const month = String(
      "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ").indexOf(m) + 1,
    ).padStart(2, "0");
    const zone = tz === "GMT" ? "Z" : tz.slice(0, 3) + ":" + tz.slice(3);
    text = y + "-" + month + "-" + d.padStart(2, "0") + "T" + clock + zone;
  }
  return iso.safeParse(text).success ? Date.parse(text) : NaN;
}
export function cleanText(value, limit = 300) {
  if (typeof value !== "string" || value.length > limit || /[\p{Cf}]/u.test(value)) return null;
  return value.replace(/\s+/g, " ").trim() || null;
}
export function safeLink(raw, hosts, prefix = "/") {
  if (typeof raw !== "string" || raw.length > 700 || !/^https:\/\//.test(raw) || !URL.canParse(raw))
    return null;
  const u = new URL(raw);
  if (u.protocol !== "https:" || u.port || u.username || u.password || !hosts.includes(u.hostname))
    return null;
  const path = u.pathname.replace(/^\/+/, "/");
  if (!path.startsWith(prefix) || path === prefix || u.search || u.hash) return null;
  return u.origin + path;
}
// Identisk länk betyder samma dokument, inte nödvändigtvis samma händelse.
export function collect(rows) {
  const unique = new Map();
  let duplicates = 0,
    rejected = 0;
  for (const row of rows) {
    if (!row) {
      rejected++;
      continue;
    }
    const key = row.url || JSON.stringify([row.publisher, row.at, row.title]);
    const old = unique.get(key);
    if (old) {
      duplicates++;
      if (old.updated >= row.updated) continue;
    }
    unique.set(key, row);
  }
  const stories = [...unique.values()].sort(
    (a, b) => b.at - a.at || a.id.localeCompare(b.id, "sv"),
  );
  return { input: rows.length, rejected, duplicates, stories };
}

export function parseFeed(key, xml, now) {
  check(Object.hasOwn(sources, key) && Buffer.byteLength(xml) <= maxSize, "Ogiltigt flöde.");
  const [publisher, url, prefix] = sources[key];
  const host = new URL(url).hostname;
  const atom = key === "scb",
    block = atom ? "entry" : "item";
  const xmlReader = new SaxesParser();
  let row,
    field,
    content = "",
    depth = 0,
    root,
    nested = false;
  const rows = [];
  xmlReader.on("doctype", () => {
    throw Error("DTD");
  });
  xmlReader.on("opentag", (tag) => {
    if (++depth > 16) throw Error("Djup");
    if (depth === 1) root = tag.name;
    if (tag.name === block && depth === (atom ? 2 : 3)) {
      if (rows.length >= 150) throw Error("För många poster");
      row = {};
      return;
    }
    if (!row) return;
    if (depth === (atom ? 3 : 4)) {
      content = "";
      nested = false;
      field = tag.name;
      if (atom && field === "link" && tag.attributes.rel === "alternate")
        content = tag.attributes.href || "";
    } else nested = true;
  });
  const add = (chunk) => {
    if (field) content += chunk;
  };
  xmlReader.on("text", add);
  xmlReader.on("cdata", add);
  xmlReader.on("closetag", (tag) => {
    if (row && depth === (atom ? 3 : 4)) {
      if (
        !nested &&
        ["title", "published", "updated", "pubDate", "a10:updated", "link"].includes(field)
      ) {
        if (row[field] !== undefined) row.bad = true;
        row[field] = content.trim();
      }
      field = null;
    } else if (row && tag.name === block && depth === (atom ? 2 : 3)) {
      const at = time(row.published ?? row.pubDate);
      const updated = time(row.updated ?? row["a10:updated"] ?? row.published ?? row.pubDate);
      const title = cleanText(row.title),
        link = Object.hasOwn(notices, key)
          ? noticeURL(row.link)
          : safeLink(row.link, [host], prefix);
      rows.push(
        !row.bad && title && link && at > 0 && updated >= at && updated <= now
          ? { id: key + "-" + (rows.length + 1), publisher, title, at, updated, url: link }
          : null,
      );
      row = null;
    }
    depth--;
  });
  xmlReader.write(xml).close();
  check(root === (atom ? "feed" : "rss") && rows.length > 0, "Okänt format.");
  const result = collect(rows);
  check(result.stories.length > 0, "Inga giltiga rubriker.");
  return result;
}

function noticeURL(value) {
  if (
    typeof value !== "string" ||
    !/^https:\/\/view\.news\.eu\.nasdaq\.com\/view\?id=[a-f0-9]{32,40}&lang=[a-z]{2}&src=rss$/.test(
      value,
    )
  )
    return null;
  return value;
}
async function download(key, request, clock) {
  const r = await request(sources[key][1], {
    redirect: "error",
    signal: AbortSignal.timeout(6000),
    headers: { Accept: "application/atom+xml, application/rss+xml, application/xml, text/xml" },
  });
  if (!r.ok || !r.body || Number(r.headers.get("content-length")) > maxSize) {
    await r.body?.cancel();
    throw Error("Flöde saknas");
  }
  const chunks = [];
  let size = 0;
  for await (const part of r.body) {
    if ((size += part.byteLength) > maxSize) throw Error("För stort flöde");
    chunks.push(part);
  }
  const fetched = clock();
  const xml = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  return { key, publisher: sources[key][0], fetched, ...parseFeed(key, xml, fetched) };
}

export function createNotices(request = fetch, clock = Date.now) {
  return groupReader(notices, 35000, request, clock);
}
export function createNews(request = fetch, clock = Date.now) {
  return groupReader(feeds, 300000, request, clock);
}
function groupReader(group, interval, request, clock) {
  let pending,
    cached,
    expires = 0;
  return async () => {
    const now = clock();
    if (cached && now < expires && now >= cached.started) return cached;
    if (!pending) {
      pending = Promise.all(
        Object.keys(group).map(async (key) => {
          try {
            return await download(key, request, clock);
          } catch {
            return { key, publisher: group[key][0], unavailable: true, stories: [] };
          }
        }),
      )
        .then((groups) => {
          const error = groups.some((g) => g.unavailable);
          expires = clock() + (error ? 60000 : interval);
          return (cached = { started: now, groups, expires });
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
}
