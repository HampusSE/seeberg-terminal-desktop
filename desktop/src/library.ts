import type { Hit } from "./bank";
import type { Security } from "./stockholm";
import { unpack, flip, followingStorage } from "./workflow.ts";

export const libraryStorage = "seeberg.library.v2";
export const oldInstruments = "seeberg.local.favourites.v1";
export type Library = { ids: string[]; instruments: Hit[] };
type StorageReader = Pick<Storage, "getItem">;
const same = (a: Hit, b: Hit) => a.book === b.book && a.type === b.type;
function instruments(value: unknown) {
  if (!Array.isArray(value) || value.length > 100) throw Error("Skadade favoriter");
  const valid: Hit[] = [];
  for (const item of value) {
    if (
      !item ||
      !["STOCK", "FUND", "INDEX", "EXCHANGE_TRADED_FUND"].includes(item.type) ||
      typeof item.book !== "string" ||
      !/^\d{1,15}$/.test(item.book) ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      [item.currency, item.country].some((s) => s != null && typeof s !== "string")
    )
      throw Error("Okänt instrument");
    if (!valid.some((x) => same(x, item)))
      valid.push({
        type: item.type,
        book: item.book,
        title: item.title,
        currency: item.currency,
        country: item.country,
      });
  }
  return valid;
}
// Reading both older lists is side-effect free. The first deliberate edit saves one snapshot.
export function readLibrary(store: StorageReader): Library {
  const raw = store.getItem(libraryStorage);
  if (raw === null)
    return {
      ids: unpack(store.getItem(followingStorage)),
      instruments: instruments(JSON.parse(store.getItem(oldInstruments) ?? "[]")),
    };
  const data = JSON.parse(raw);
  if (!Array.isArray(data?.ids)) throw Error("Ogiltig lista");
  return { ids: unpack(JSON.stringify(data.ids)), instruments: instruments(data.instruments) };
}
export function organize(list: Library, rows: Security[]) {
  const byId = new Map(rows.map((r) => [r.book, r]));
  const saved = new Set(list.ids);
  const others: Hit[] = [];
  const stockNames = new Map<string, Hit>();
  for (const hit of list.instruments) {
    if (hit.type === "STOCK" && (byId.has(hit.book) || saved.has(hit.book))) {
      saved.add(hit.book);
      stockNames.set(hit.book, hit);
    } else others.push(hit);
  }
  const ids = [...saved];
  const stocks: Hit[] = ids.map((book) => {
    const r = byId.get(book);
    return r
      ? { book, type: "STOCK", title: r.name, currency: r.currency }
      : (stockNames.get(book) ?? { book, type: "STOCK", title: "Orderbok " + book });
  });
  return { ids, hits: [...stocks, ...others] };
}
export function changeStar(list: Library, selection: string | Hit): Library {
  const stock =
    typeof selection === "string"
      ? selection
      : selection.type === "STOCK" && list.ids.includes(selection.book)
        ? selection.book
        : null;
  if (stock !== null) {
    const match = (h: Hit) => h.type === "STOCK" && h.book === stock;
    const ids =
      list.instruments.some(match) && !list.ids.includes(stock) ? list.ids : flip(list.ids, stock);
    return { ids, instruments: list.instruments.filter((h) => !match(h)) };
  }
  if (typeof selection === "string") throw Error("Okänd aktie");
  const exists = list.instruments.some((h) => same(h, selection));
  const next = exists
    ? list.instruments.filter((h) => !same(h, selection))
    : [selection, ...list.instruments];
  if (next.length > 100) throw Error("Listan är full");
  return { ids: list.ids, instruments: instruments(next) };
}
export function setting(name: string, fallback: string | null = null) {
  try {
    return localStorage.getItem(name);
  } catch {
    return fallback;
  }
}
export function remember(name: string, value: string) {
  try {
    localStorage.setItem(name, value);
    return true;
  } catch {
    return false;
  }
}
