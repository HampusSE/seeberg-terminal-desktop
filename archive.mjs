import { unzipSync, strFromU8 } from "fflate";
import { SaxesParser } from "saxes";
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, statSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { check } from "./simulation.mjs";
import { setTimeout as pause } from "node:timers/promises";
import catalog from "./nasdaq.json" with { type: "json" };

const hash = (data) => createHash("sha256").update(data).digest("hex");
function parse(xml, open, text, close) {
  const p = new SaxesParser();
  p.on("doctype", () => {
    throw Error("Dokumenttyp i arbetsbok.");
  });
  p.on("opentag", open);
  p.on("text", text);
  p.on("closetag", close);
  p.write(xml).close();
}
// Läs bara kända binärer med fast kontrollsumma. Formler körs aldrig.
export function workbook(src, bytes) {
  check(
    bytes.length < 5000000 && hash(bytes) === src.sha,
    "Nasdaqs fil skiljer sig från granskad version.",
  );
  const selected = ["xl/workbook.xml", "xl/sharedStrings.xml", "xl/worksheets/sheet5.xml"];
  const raw = unzipSync(bytes, {
    filter: (f) => selected.includes(f.name) && f.originalSize < 18000000,
  });
  const [book, strings, cells] = selected.map((f) => strFromU8(raw[f]));
  check(book.includes('name="Instrument Trading Details" sheetId="5"'), "Okänt blad.");
  const dict = [],
    table = [];
  let text = "",
    read = false,
    row,
    index = 0,
    type;
  parse(
    strings,
    (t) => {
      if (t.name === "si") text = "";
      if (t.name === "t") read = true;
    },
    (s) => {
      if (read) text += s;
    },
    (t) => {
      if (t.name === "t") read = false;
      if (t.name === "si") dict.push(text);
    },
  );
  parse(
    cells,
    (t) => {
      if (t.name === "row") row = [];
      if (t.name === "c") {
        index =
          t.attributes.r
            .match(/^[A-Z]+/)[0]
            .split("")
            .reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
        type = t.attributes.t;
      }
      if (t.name === "v") {
        read = true;
        text = "";
      }
    },
    (s) => {
      if (read) text += s;
    },
    (t) => {
      if (t.name === "v") {
        read = false;
        row[index] = type === "s" ? dict[Number(text)] : text;
      }
      if (t.name === "row") table.push(row);
    },
  );
  const title = new Date(src.month + "-15T12:00Z").toLocaleString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
  });
  check(table[0]?.[3] === title, "Fel rapportmånad.");
  const head = table.find((v) => v[3] === "ISIN")?.map((v) => v?.replace(/\s|-/g, ""));
  check(
    head?.[2] === "OrderbookCode" &&
      head[4] === "InstrumentType" &&
      head[13] === "Currency" &&
      head[14] === "Location",
    "Fel kolumner.",
  );
  const exit = head.indexOf("Delisted"),
    last = head.indexOf("LatestPaid"),
    spread = head.indexOf("AverageClosingSpread");
  check(exit > 0 && last > 0 && spread > 0, "Pris eller avnotering saknas.");
  const rows = [],
    ids = new Set();
  for (const r of table) {
    if (r[4] !== "Stock" || r[14] !== "STO" || r[13] !== "SEK") continue;
    const [name, , id, isin] = r;
    check(
      id && name && /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin) && !ids.has(isin),
      "Fel eller dubbelt ISIN.",
    );
    ids.add(isin);
    const delisted = r[exit]
      ? new Date((Number(r[exit]) - 25569) * 86400000).toISOString().slice(0, 10)
      : null;
    check(!delisted || delisted.slice(0, 7) === src.month, "Fel avnoteringsmånad.");
    const number = (v) => Number(v?.replaceAll(/\s/g, ""));
    const value = number(r[last]),
      s = number(r[spread]);
    rows.push({
      id,
      isin,
      name,
      delisted,
      price: value > 0 && Number.isFinite(value) ? value : null,
      spread: s >= 0 && s < 1 ? s * 10000 : null,
    });
  }
  check(rows.length >= 300 && rows.length < 650, "Avvikande antal aktieslag.");
  return { month: src.month, rows };
}
function load(folder, info) {
  const file = join(folder, info.month + ".json");
  if (!existsSync(file)) return null;
  check(statSync(file).size <= 500000, "Ogiltig historik.");
  const data = readFileSync(file);
  check(
    hash(data) === info.normalized,
    "Lokal historik har ändrats. Kontrollera " + info.month + ".",
  );
  return { ...JSON.parse(data), release: info.release, url: info.url };
}
export function archive(dir, at = Date.now()) {
  const found = catalog
    .filter((d) => Date.parse(d.release) <= at)
    .map((info) => load(join(dir, "stockholm"), info))
    .filter(Boolean);
  return found.sort((a, b) => a.month.localeCompare(b.month));
}
// Desktop imports one approved month per request. No client-supplied path, URL or checksum.
export function monthlyFiles(dir, request = fetch, now = Date.now) {
  const folder = join(dir, "stockholm");
  let active = false,
    plan;
  const published = () =>
    catalog
      .filter((info) => Date.parse(info.release) <= now())
      .sort((a, b) => b.month.localeCompare(a.month));
  return async (args) => {
    check(!active, "En månadsfil hämtas redan.");
    check(args && typeof args === "object" && !Array.isArray(args), "Kontrollera urvalet.");
    const files = published();
    if (Object.keys(args).length === 0) {
      const missing = files.filter((info) => !load(folder, info)).map((info) => info.month);
      plan = { missing, uid: randomUUID(), expires: now() + 10 * 60000 };
      return { total: files.length, missing: [...missing], uid: plan.uid };
    }
    check(
      Object.keys(args).length === 2 &&
        typeof args.month === "string" &&
        plan &&
        plan.uid === args.uid &&
        plan.expires > now() &&
        plan.missing[0] === args.month,
      "Granska månadsfilerna på nytt.",
    );
    const item = files.find((v) => v.month === args.month);
    check(item, "Månaden finns inte i katalogen.");
    active = true;
    try {
      await importIssues(folder, [item], null, request);
      plan.missing.shift();
      return { month: item.month };
    } finally {
      active = false;
    }
  };
}
export async function build(folder, source, request = fetch) {
  await importIssues(folder, catalog, source, request);
}
async function importIssues(folder, items, source, request) {
  mkdirSync(folder, { recursive: true });
  for (const info of items) {
    if (info.normalized && load(folder, info)) continue;
    let bytes;
    if (source) bytes = readFileSync(join(source, info.month + ".xlsx"));
    else {
      check(
        /^https:\/\/attachment\.news\.eu\.nasdaq\.com\/[a-f0-9]{33}$/.test(info.file),
        "Fel källa.",
      );
      await pause(1000);
      const response = await request(info.file, {
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
      check(response.ok, "Nasdaq svarade inte för " + info.month + ".");
      bytes = await bounded(response, 5000000);
    }
    const normalized = workbook(info, bytes);
    const json = JSON.stringify(normalized);
    check(hash(json) === info.normalized, "Avvikande kursdata.");
    const path = join(folder, info.month + ".json"),
      tmp = path + "." + randomUUID() + ".partial";
    writeFileSync(tmp, json, { flag: "wx", mode: 0o600 });
    renameSync(tmp, path);
    if (process.argv[1] === fileURLToPath(import.meta.url))
      console.log(info.month, normalized.rows.length, "aktieslag");
  }
}
export async function bounded(response, max) {
  let size = 0;
  const chunks = [];
  for await (const c of response.body) {
    size += c.length;
    check(size <= max, "För stor fil.");
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const exec = process.argv.slice(2);
  if (exec.length === 0)
    console.log(
      "Förhandsvisning ·",
      catalog.length,
      "publika Excel-filer från Nasdaq. Sparar ett urval i state/stockholm. Kör npm run historik -- --hamta för att fortsätta.",
    );
  else if (exec.length === 1 && exec[0] === "--hamta")
    await build(fileURLToPath(new URL("./state/stockholm/", import.meta.url)));
  else throw Error("Okänt argument.");
}
