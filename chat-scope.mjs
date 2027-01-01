// Same scope rules in the editor and the local service. A blank question has no market bias.
const clean = (value) =>
  " " +
  value
    .toLowerCase()
    .replace(/[^\p{L}\d&]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ") +
  " ";
const foreignMarket = (q) =>
  / (?:usa|us|amerikanska|danska|tyska|norska|finska|globala|utländska|nasdaq 100|s p 500) /.test(
    q,
  ) && !q.includes(" svenska ");
export function marketQuestion(value) {
  const q = clean(value);
  if (foreignMarket(q)) return false;
  return (
    / (?:topp? ?(?:\d+|tre|fem|tio)|svenska (?:företag|bolag|aktier)|dagens (?:vinnare|förlorare)|börsvinnare|börsförlorare|börsläget|marknadsläget|kursraketer) /.test(
      q,
    ) ||
    / (?:hitta|lista|vilka|välj|visa|föreslå|ge mig|intressanta|bästa|sämsta|fem|tio) [^.!?]{0,62}?(?:aktier|företag|bolag|vinnare|förlorare) /.test(
      q,
    ) ||
    / (?:hur|vad|sammanfatta|analysera|på|överblick) .{0,44}?(?:stockholmsbörsen|svenska börsen|sveriges börser|börsen|marknaden) /.test(
      q,
    )
  );
}
export function questionIndex(rows) {
  const terms = new Map(),
    aliases = new Map();
  for (const r of rows) {
    // An issuer-only name is safe only when all matching share classes have the same issuer.
    const stem = r.name.replace(/ [ABCD]$/i, "");
    if (stem !== r.name && (stem.length >= 4 || stem === "H&M")) {
      const alias = clean(stem);
      if (!aliases.has(alias)) aliases.set(alias, []);
      aliases.get(alias).push(r);
    }
    for (const word of [r.name, r.ticker]) {
      if (!word) continue;
      const key = clean(word);
      const short = key.trim().length < 5;
      if (short && !/[& ]/.test(key.trim()) && !(word === r.name && /^[A-Z]{3,4}$/.test(word)))
        continue;
      if (!terms.has(key)) terms.set(key, new Set());
      terms.get(key).add(r.book);
    }
  }
  for (const [key, group] of aliases) {
    if (
      terms.has(key) ||
      !group[0].companyId ||
      !group.every((r) => r.companyId === group[0].companyId)
    )
      continue;
    const [main] = group.sort(
      (a, b) => (b.turnover ?? -1) - (a.turnover ?? -1) || Number(a.book) - Number(b.book),
    );
    terms.set(key, new Set([main.book]));
    if (key === " volvo car ") terms.set(" volvo cars ", new Set([main.book]));
  }
  const entries = Array.from(terms, ([key, ids]) => [key, [...ids]]);
  return (question, focus = "") => {
    const text = clean(question);
    const potential = [];
    for (const [key, ids] of entries) {
      let start = text.indexOf(key);
      while (start >= 0) {
        potential.push({ start, end: start + key.length, ids });
        start = text.indexOf(key, start + key.length - 1);
      }
    }
    const matches = potential.sort((a, b) => a.start - b.start || b.end - a.end);
    const seen = new Set();
    let end = -1;
    for (const m of matches) {
      if (m.start < end - 1) continue;
      end = m.end;
      if (m.ids.length === 1) seen.add(m.ids[0]);
    }
    if (
      marketQuestion(question) &&
      (seen.size === 0 ||
        / (?:topp? ?\d+|svenska (?:bolag|aktier|företag)|dagens (?:vinnare|förlorare)) /.test(text))
    )
      return { kind: "market", books: [] };
    if (!seen.size && foreignMarket(text)) return { kind: "free", books: [] };
    if (focus && (!seen.size || /jämför|jämförelse|gentemot|kontra|\bmot\b|\bvs\b/i.test(question)))
      seen.add(focus);
    const books = [...seen];
    return { kind: books.length > 1 ? "compare" : books.length ? "company" : "free", books };
  };
}
