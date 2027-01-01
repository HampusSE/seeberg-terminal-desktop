// Fixed public-data experiment. This code selects instruments without labels,
// returns no price forecast and never changes the original strategy grid.
export const coverageVersion = "xsto-prints-v1";
const minute = 60000;

export function coverageChoice(ids, history, at) {
  if (
    !Number.isSafeInteger(at) ||
    history.length !== 7 ||
    ids.length < 2 ||
    new Set(ids.map(([book]) => book)).size !== ids.length ||
    !history.every((frame, i) => {
      const dt = i && frame.fetched - history[i - 1].fetched;
      return (
        Number.isSafeInteger(frame.fetched) &&
        frame.fetched <= at &&
        (!i || (dt >= 45000 && dt <= 90000))
      );
    }) ||
    at - history[6].fetched >= 45000
  )
    throw Error("Kan inte bekräfta sju listor före beslutet.");
  const items = ids.map(([book], index) => {
    let advances = 0,
      worstMs = 0,
      time,
      turnover;
    for (const { byBook, fetched } of history) {
      const row = byBook.get(book);
      if (
        !/^[1-9]\d{0,14}$/.test(book) ||
        row?.currency !== "SEK" ||
        !Number.isSafeInteger(row.time) ||
        row.time > fetched ||
        fetched - row.time > 20 * minute ||
        !Number.isFinite(row.turnover) ||
        row.turnover <= 0 ||
        (time != null && (row.time < time || row.turnover < turnover))
      )
        throw Error("Aktien saknar en giltig historik vid beslutet.");
      if (time != null && row.time > time) advances++;
      worstMs = Math.max(worstMs, fetched - row.time);
      time = row.time;
      turnover = row.turnover;
    }
    return { book, index, advances, worstMs, turnover };
  });
  const volume = (a, b) => b.turnover - a.turnover || Number(a.book) - Number(b.book);
  const activity = (a, b) => b.advances - a.advances || a.worstMs - b.worstMs || volume(a, b);
  return {
    at,
    volume: items.slice().sort(volume)[0],
    activity: items.slice().sort(activity)[0],
    items,
  };
}

function count(rows) {
  let both = 0,
    activityOnly = 0,
    volumeOnly = 0,
    neither = 0,
    same = 0,
    pending = 0;
  for (const row of rows) {
    if (row.volume.book === row.activity.book) same++;
    if (row.volume.measured == null || row.activity.measured == null) pending++;
    else if (row.volume.measured && row.activity.measured) both++;
    else if (row.activity.measured) activityOnly++;
    else if (row.volume.measured) volumeOnly++;
    else neither++;
  }
  const done = both + activityOnly + volumeOnly + neither;
  return {
    n: rows.length,
    done,
    pending,
    same,
    both,
    activityOnly,
    volumeOnly,
    neither,
    difference: done ? (100 * (activityOnly - volumeOnly)) / done : null,
  };
}

// Include missing and pending outcomes when choosing the non-overlapping subset.
export function coverageComparison(rows) {
  let last = -Infinity,
    previous = -Infinity;
  const spaced = [];
  for (const row of rows) {
    if (!Number.isSafeInteger(row.at) || row.at <= previous)
      throw Error("Besluten behöver komma i tidsordning.");
    previous = row.at;
    if (row.at - last < 6 * minute) continue;
    last = row.at;
    spaced.push(row);
  }
  return { all: count(rows), spaced: count(spaced) };
}
