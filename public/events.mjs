export function surprise(estimate, actual) {
  const valid = (d) =>
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d;
  if (
    !estimate ||
    !actual ||
    !valid(estimate.day) ||
    !valid(actual.day) ||
    estimate.day >= actual.day ||
    !["id", "period", "metric", "unit"].every(
      (key) =>
        typeof estimate[key] === "string" && estimate[key].trim() && estimate[key] === actual[key],
    ) ||
    ![estimate.value, actual.value].every((v) => Number.isFinite(v) && Math.abs(v) < 1e10)
  )
    return null;
  return difference(estimate.value, actual.value);
}
export function difference(expected, reported) {
  if (![expected, reported].every((v) => Number.isFinite(v) && Math.abs(v) < 1e10)) return null;
  const gap = reported - expected;
  return { gap, pct: expected > 0 ? (100 * gap) / expected : null };
}

// En export behandlas i minnet i fliken. Inga personuppgifter följer med till resultatet.
function parse(text) {
  if (!text.trim() || text.length > 3000000) throw Error("Välj en mindre export från FI.");
  text = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trimEnd();
  const sep = [";", "\t", ","].find((c) => text.split("\n")[0].includes(c));
  if (!sep) throw Error("Avgränsare saknas.");
  let value = "",
    quoted = false,
    row = [],
    rows = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === sep || c === "\n")) {
      row.push(value.trim());
      value = "";
      if (row.length > 48) throw Error("Fel kolumner.");
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else value += c;
  }
  if (quoted) throw Error("Ofullständig rad i exporten.");
  row.push(value.trim());
  rows.push(row);
  return rows;
}
export function insider(text, cut) {
  const [head, ...rows] = parse(text);
  const keys = [
    "Publiceringsdatum",
    "Karaktär",
    "Instrumenttyp",
    "ISIN",
    "Transaktionsdatum",
    "Volym",
    "Volymsenhet",
    "Pris",
    "Valuta",
    "Status",
  ];
  const index = keys.map((k) => head.indexOf(k));
  if (
    index.some((i) => i < 0) ||
    new Set(head).size !== head.length ||
    !rows.length ||
    rows.length > 15000
  )
    throw Error("Kontrollera kolumnerna i FI:s svenska export.");
  const day = (d) =>
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d;
  if (!day(cut)) throw Error("Fel slutdag.");
  const blocked = new Set(),
    seen = new Set(),
    groups = new Map();
  let used = 0,
    ignored = 0,
    later = 0,
    uncertain = 0;
  for (const row of rows) {
    const [published, , , , , , , , , status] = index.map((i) => row[i]);
    if (row.length !== head.length || !day(published))
      throw Error("Fel datum eller kolumnantal i FI-export.");
    if (published > cut) continue;
    if (seen.has(JSON.stringify(row)) || status) blocked.add(row[index[3]]);
    seen.add(JSON.stringify(row));
  }
  for (const row of rows) {
    const [published, kind, type, isin, date, amount, unit, value, currency] = index.map(
      (i) => row[i],
    );
    if (published > cut) {
      later++;
      continue;
    }
    if (blocked.has(isin)) {
      uncertain++;
      continue;
    }
    const quantity = Number(amount.replaceAll(/\s/g, "")),
      price = Number(value.replaceAll(/\s/g, "").replace(",", "."));
    if (
      !day(date) ||
      date > published ||
      !/^([A-Z]{2}[A-Z0-9]{9}\d)$/.test(isin) ||
      !["Förvärv", "Avyttring"].includes(kind) ||
      type !== "Aktie" ||
      unit !== "Antal" ||
      currency !== "SEK" ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      quantity > 1e11 ||
      !Number.isFinite(price) ||
      price <= 0
    ) {
      ignored++;
      continue;
    }
    const group = groups.get(isin) ?? {
      isin,
      buy: 0,
      sell: 0,
      n: 0,
      first: published,
      last: published,
    };
    group[kind === "Förvärv" ? "buy" : "sell"] += quantity;
    group.n++;
    used++;
    if (published < group.first) group.first = published;
    if (published > group.last) group.last = published;
    groups.set(isin, group);
  }
  return {
    rows: rows.length,
    used,
    ignored,
    later,
    uncertain,
    groups: [...groups.values()].sort((a, b) => a.isin.localeCompare(b.isin)),
  };
}
