// Pick a small, diverse panel using past CHOICES ONLY. No labels or prices.
// All identities are stable numeric rule IDs. In each row the instrument key
// is the lab's own index, valid only within that decision.
export const panelSpec = Object.freeze({
  version: "xsto-panel-v1",
  day: "2026-12-30",
  trainingEnd: "2026-12-30T17:06:00+01:00",
  start: "2026-12-30T17:10:00+01:00",
  last: "2026-12-30T17:19:00+01:00",
  size: 12,
});
const fail = () => {
  throw new Error("Kontrollera valserierna och regel-id.");
};
const id = (n) => "S" + String(n + 1).padStart(5, "0");
function index(name, count) {
  if (!/^S\d{5}$/.test(name)) fail();
  const n = Number(name.slice(1)) - 1;
  if (n < 0 || n >= count) fail();
  return n;
}
export function selectPanel(rows, anchor, size = panelSpec.size) {
  const n = rows[0]?.length;
  if (!Number.isInteger(n) || n < 2 || n > 10000 || !Number.isInteger(size) || size < 1 || size > n)
    fail();
  const used = rows.map((row) => {
    if (row.length !== n || !row.every((x) => Number.isInteger(x) && x >= 0 && x < 4000)) fail();
    return new Uint8Array(4000);
  });
  const chosen = [],
    selected = new Set();
  function take(i) {
    selected.add(i);
    let gain = 0;
    for (let j = 0; j < rows.length; j++) {
      const book = rows[j][i];
      if (!used[j][book]) {
        gain++;
        used[j][book] = 1;
      }
    }
    chosen.push({ rule: id(i), gain });
  }
  take(index(anchor, n));
  while (chosen.length < size) {
    let best = -1,
      high = -1;
    for (let i = 0; i < n; i++) {
      if (selected.has(i)) continue;
      let score = 0;
      for (let j = 0; j < rows.length; j++) score += 1 - used[j][rows[j][i]];
      if (score > high) {
        high = score;
        best = i;
      }
    }
    take(best);
  }
  return chosen;
}
// Exact expectation for a uniformly sampled panel without replacement,
// conditioned on the first member. No random seed, reruns or ranking by profit.
export function comparePanel(row, group) {
  const n = row.length;
  if (
    n < 2 ||
    n > 10000 ||
    !group.length ||
    group.length > n ||
    !row.every((x) => Number.isInteger(x) && x >= 0 && x < 4000)
  )
    fail();
  const rules = group.map((x) => index(x.rule, n));
  if (new Set(rules).size !== rules.length) fail();
  const anchor = row[rules[0]],
    counts = new Map();
  for (const x of row) counts.set(x, 1 + (counts.get(x) ?? 0));
  let expected = 1;
  for (const [x, count] of counts)
    if (x !== anchor) {
      let absent = 1;
      for (let j = 0; j < rules.length - 1; j++) {
        const remaining = n - 1 - j;
        if (remaining <= count) {
          absent = 0;
          break;
        }
        absent *= (remaining - count) / remaining;
      }
      expected += 1 - absent;
    }
  const actual = new Set(rules.map((i) => row[i])).size;
  return { actual, expected, possible: counts.size };
}
export function decodePanel(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 20000) fail();
  const data = Buffer.from(bytes);
  return Uint16Array.from({ length: 10000 }, (_, i) => data.readUInt16LE(i * 2));
}
