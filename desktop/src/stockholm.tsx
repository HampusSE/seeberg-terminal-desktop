import { useState, useRef, useEffect, useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowRight,
  Search,
  Activity,
  RefreshCw,
  Pause,
  Play,
} from "lucide-react";
import { alignedDay, price, marketWindow, rowHeight } from "./workflow";
import { Follow, type Favorites } from "./favorites";
import { call, num, time, date, tone, pct } from "./data";
import "./stockholm.css";
import { Outlook, OutlookNav } from "./outlook";
type Value = number | null;
export type Financials = Record<
  | "pb"
  | "eps"
  | "evEbit"
  | "debt"
  | "equityDebt"
  | "roe"
  | "roce"
  | "margin"
  | "payout"
  | "sales"
  | "earnings"
  | "cash"
  | "owners"
  | "ownersMonth"
  | "shorts",
  Value
>;
export type Security = {
  book: string;
  companyId?: string | null;
  fund?: Financials;
  name: string;
  ticker: string;
  venue: string;
  currency: string;
  price: Value;
  day: Value;
  week: Value;
  month: Value;
  year: Value;
  time: Value;
  turnover: Value;
  volume: Value;
  pe: Value;
  yield: Value;
  cap: Value;
  bid: Value;
  ask: Value;
  report: string | null;
};
export type Board = { rows: Security[]; expected: number; fetched: number; stale: boolean };
const names: Record<string, string> = {
  XSTO: "Stockholmsbörsen",
  FNSE: "First North",
  XSAT: "Spotlight",
  XNGM: "NGM",
  NSME: "NGM Nordic Growth",
  XXXX: "Inofficiella",
};
const cols = [
  ["name", "Aktie"],
  ["price", "Senast"],
  ["day", "Dag"],
  ["week", "1 v"],
  ["month", "1 mån"],
  ["year", "I år"],
  ["turnover", "Omsatt"],
  ["pe", "P/E"],
  ["yield", "Direktavk."],
  ["cap", "Börsvärde"],
  ["volume", "Volym"],
  ["time", "Kurstid"],
] as const;
type Sort = (typeof cols)[number][0];
const widths: Record<Sort, number> = {
  name: 205,
  price: 106,
  day: 84,
  week: 84,
  month: 84,
  year: 86,
  turnover: 87,
  pe: 76,
  yield: 92,
  cap: 98,
  volume: 86,
  time: 130,
};
const setNames = ["Utveckling", "Nyckeltal", "Alla kolumner"];
const visible = (mode: number, field: Sort) =>
  mode === 2 ||
  ["name", "price", "turnover", "time"].includes(field) ||
  (mode === 0 ? ["day", "week", "month", "year"] : ["pe", "yield", "cap", "volume"]).includes(
    field,
  );
const compact = new Intl.NumberFormat("sv-SE", { notation: "compact", maximumFractionDigits: 1 });
function amount(n: Value) {
  return n === null ? "–" : compact.format(n);
}
const text = (s: string) => s.toLocaleLowerCase("sv-SE").trim().replace(/\s+/g, " ");
export function localSearch(rows: Security[], value: string) {
  const q = text(value);
  if (!q) return [];
  const hits: { r: Security; score: number }[] = [];
  for (const r of rows) {
    const symbol = text(r.ticker),
      name = text(r.name);
    if (!name.includes(q) && !symbol.includes(q) && r.book !== q) continue;
    const score =
      r.book === q || symbol === q || name === q
        ? 0
        : name.startsWith(q) || symbol.startsWith(q)
          ? 1
          : 2;
    hits.push({ r, score });
  }
  return hits
    .sort(
      (a, b) =>
        a.score - b.score ||
        (b.r.turnover ?? -1) - (a.r.turnover ?? -1) ||
        Number(a.r.book) - Number(b.r.book),
    )
    .map((h) => h.r);
}
export function sorted(rows: Security[], sort: Sort, desc: boolean) {
  return [...rows].sort((a, b) => {
    const l = a[sort],
      r = b[sort],
      tie = Number(a.book) - Number(b.book);
    if (l === null || r === null) return l === r ? tie : l === null ? 1 : -1;
    return (
      (desc ? -1 : 1) *
        (typeof l === "string" ? l.localeCompare(String(r), "sv") : l - Number(r)) || tie
    );
  });
}
export function useBoard(online: boolean | undefined, running: boolean, revision: number) {
  const [board, save] = useState<Board>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    if (!online || !running) return;
    const id = ++seq.current;
    let timer: number;
    async function refresh() {
      wait(true);
      try {
        const data = await call<Board>("stockholm");
        if (id === seq.current) {
          save(data);
          fail(data.stale);
        }
      } catch {
        if (id === seq.current) {
          fail(true);
          save((prev) => (prev ? { ...prev, stale: true } : undefined));
        }
      } finally {
        if (id === seq.current) {
          wait(false);
          timer = window.setTimeout(refresh, 61000);
        }
      }
    }
    void refresh();
    return () => {
      seq.current++;
      clearTimeout(timer);
      wait(false);
    };
  }, [online, running, revision]);
  const offline = online === false;
  const snapshot = useMemo(
    () => (offline && board ? { ...board, stale: true } : board),
    [board, offline],
  );
  return { board: snapshot, busy, error: error || offline, offline };
}
export function Stockholm({
  active,
  favorites,
  data,
  running,
  toggle,
  open,
  old,
  practice,
}: {
  active: boolean;
  favorites: Favorites;
  data: ReturnType<typeof useBoard>;
  running: boolean;
  toggle: () => void;
  open: (id: string) => void;
  old: () => void;
  practice: () => void;
}) {
  const { board, busy, error, offline } = data;
  const [mode, pane] = useState(0);
  const [place, select] = useState("XSTO"),
    [q, term] = useState(""),
    [sort, order] = useState<Sort>("turnover"),
    [desc, direction] = useState(true),
    [position, scroll] = useState(0),
    [height, resize] = useState(800);
  const [detail, pickColumns] = useState(0);
  const columns = cols.filter(([key]) => visible(detail, key));
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !active || mode !== 0) return;
    const observer = new ResizeObserver(() => resize(el.clientHeight));
    observer.observe(el);
    scroll(el.scrollTop);
    return () => observer.disconnect();
  }, [mode, active, !!board, running]);
  const universe = board?.rows ?? [];
  const overview = useMemo(() => {
    const list = place === "ALL" ? universe : universe.filter((r) => r.venue === place);
    const { stamp: last, fresh } = alignedDay(list);
    const snapshot = list.filter(fresh);
    const ups = snapshot.filter((s) => s.day !== null && s.day > 0),
      downs = snapshot.filter((s) => s.day !== null && s.day < 0);

    return {
      total: list.length,
      unchanged: snapshot.filter((r) => r.day === 0).length,
      missing: list.length - snapshot.filter((r) => r.day !== null).length,
      last,
      list: list.map((r) => (fresh(r) ? r : { ...r, day: null })),
      ups: sorted(ups, "day", true),
      downs: sorted(downs, "day", false),
      leaders: sorted(
        snapshot.filter((s) => s.currency === "SEK" && s.turnover !== null && s.turnover > 0),
        "turnover",
        true,
      ),
    };
  }, [board, place]);
  const result = useMemo(
    () => ({
      ...overview,
      by: sorted(q.trim() ? localSearch(overview.list, q) : overview.list, sort, desc),
    }),
    [overview, q, sort, desc],
  );
  const { start, end } = marketWindow(result.by.length, position, height);
  function spacer(size: number) {
    return size > 0 ? (
      <tr aria-hidden="true" className="equity-gap">
        <td colSpan={columns.length} style={{ height: size * rowHeight }} />
      </tr>
    ) : null;
  }
  function reset() {
    scroll(0);
    scroller.current?.scrollTo(0, 0);
  }
  function rank(label: string, items: Security[], kind: Sort) {
    return (
      <section className="rank panel">
        <h3>
          {label}
          <small>{items.length}</small>
        </h3>
        {items.slice(0, 3).map((s) => (
          <button key={s.book} onClick={() => open(s.book)} title={s.name}>
            <span>{s.name}</span>
            {kind === "turnover" ? (
              <b>{amount(s.turnover)} kr</b>
            ) : (
              <b className={tone(s.day)}>{pct(s.day)}</b>
            )}
          </button>
        ))}
        {!items.length && <small>{busy ? "Hämtar…" : "Inga bekräftade värden"}</small>}
      </section>
    );
  }
  return (
    <main className="stockholm" hidden={!active}>
      <OutlookNav mode={mode} pane={pane} />
      {mode > 0 ? (
        <Outlook
          mode={mode}
          pane={pane}
          fetched={board?.fetched}
          open={open}
          running={running}
          toggle={toggle}
          error={error}
        />
      ) : !board && !running && !offline ? (
        <section className="exchange-start">
          <Activity />
          <h1>Följ Stockholmsbörsen</h1>
          <p>
            När du startar flödet får du den svenska aktielistan, dagens vinnare och förlorare och
            de senaste nyheterna. Du kan pausa när du vill.
          </p>
          <button className="primary" onClick={toggle}>
            Starta marknadsflödet <ArrowRight />
          </button>
          <button className="outline" onClick={old}>
            Sparade grafer
          </button>
        </section>
      ) : (
        <>
          <div className="exchange-bar">
            <h1>Sverige</h1>
            <select
              aria-label="Handelsplats"
              value={place}
              onChange={(e) => {
                select(e.target.value);
                reset();
              }}
            >
              <option value="ALL">Alla svenska listor · {universe.length}</option>
              {Object.entries(names).map(([id, name]) => (
                <option key={id} value={id}>
                  {name} · {universe.filter((s) => s.venue === id).length}
                </option>
              ))}
            </select>
            <span
              className="exchange-state"
              title="Publik lista från Avanza. Uppdateras ungefär en gång i minuten."
            >
              {busy && <RefreshCw className="rotate" />}
              {offline
                ? "Tjänsten är offline"
                : error
                  ? "Uppdatering saknas"
                  : !running
                    ? "Pausad"
                    : board
                      ? "Hämtad " + time(board.fetched, true)
                      : "Hämtar listor"}
            </span>
            <button
              onClick={toggle}
              title={running ? "Pausa publika uppdateringar" : "Fortsätt uppdatera"}
              aria-label="Automatiska uppdateringar"
              aria-pressed={running}
            >
              {running ? <Pause /> : <Play />}
            </button>
            <div className="push" />
            <button className="outline" onClick={practice}>
              <Activity /> Övningspass
            </button>
            <button className="outline" onClick={old}>
              Sparade grafer <ArrowRight />
            </button>
          </div>
          <div className="exchange-sub">
            <span>{result.last || "–"} · senaste handelsdag</span>
            <span className="gain">{result.ups.length} upp</span>
            <span className="loss">{result.downs.length} ned</span>
            <span className="breadth-line">
              <i
                style={{
                  width:
                    (100 * result.ups.length) / (result.ups.length + result.downs.length || 1) +
                    "%",
                }}
              />
            </span>
            <span>{result.unchanged} stilla</span>
            {result.missing > 0 && <span>{result.missing} utan dagsvärde</span>}
            <span>{result.total} aktieslag</span>
            <span className="push" />
            Avanza · realtid ej bekräftad
          </div>
          <div className="ranks">
            {rank("Vinnare", result.ups, "day")}
            {rank("Förlorare", result.downs, "day")}
            {rank("Mest omsatt", result.leaders, "turnover")}
          </div>
          <section className="panel equity-list">
            <div className="minor">
              <h3 aria-live="polite">
                {names[place] ?? "Alla svenska listor"} <small>{result.by.length}</small>
              </h3>
              <div role="group" aria-label="Visa kolumner" className="equity-mode">
                {setNames.map((name, i) => (
                  <button
                    key={i}
                    aria-pressed={i === detail}
                    onClick={() => {
                      if (!visible(i, sort)) {
                        order("turnover");
                        direction(true);
                        reset();
                      } else if (scroller.current) scroller.current.scrollLeft = 0;
                      pickColumns(i);
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <label className="search">
                <Search />
                <input
                  aria-label="Sök på listan"
                  placeholder="Sök på listan"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      term("");
                      reset();
                    } else if (e.key === "Enter" && q.trim() && result.by.length === 1) {
                      open(result.by[0].book);
                    }
                  }}
                  value={q}
                  onChange={(e) => {
                    term(e.target.value);
                    reset();
                  }}
                />
              </label>
            </div>
            {error && (
              <p role="status" className="warn">
                {offline
                  ? "Den lokala tjänsten saknas. Läs om i titelraden. Kontrollera runtime och port 4371 om problemet kvarstår."
                  : board
                    ? "Visar föregående lista från " + stamp(board.fetched) + "."
                    : "Ingen verifierad lista. Ett nytt försök görs om en minut."}
              </p>
            )}
            <div
              ref={scroller}
              className="equity-scroll"
              tabIndex={0}
              role="region"
              aria-label="Rulla kurslistan"
              onScroll={(e) => {
                const y = e.currentTarget.scrollTop;
                scroll((prev) =>
                  Math.floor(prev / (12 * rowHeight)) === Math.floor(y / (12 * rowHeight))
                    ? prev
                    : y,
                );
              }}
            >
              <table
                aria-label="Svenska aktier"
                aria-rowcount={result.by.length + 1}
                style={{ minWidth: columns.reduce((n, [field]) => n + widths[field], 0) }}
              >
                <colgroup>
                  {columns.map(([field]) => (
                    <col key={field} style={{ width: widths[field] }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    {columns.map(([field, name]) => (
                      <th
                        key={field}
                        aria-sort={sort === field ? (desc ? "descending" : "ascending") : "none"}
                      >
                        <button
                          onClick={() => {
                            direction(sort === field ? !desc : field !== "name");
                            order(field);
                            reset();
                          }}
                        >
                          {name}
                          {sort === field && (desc ? <ArrowDown /> : <ArrowUp />)}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {spacer(start)}
                  {result.by.slice(start, end).map((s, i) => (
                    <tr
                      style={{ height: rowHeight }}
                      data-book={s.book}
                      aria-rowindex={start + i + 2}
                      key={s.book}
                      onClick={() => open(s.book)}
                    >
                      <td>
                        <div className="listed-name">
                          <Follow row={s} list={favorites} />
                          <div>
                            <button title={"Öppna " + s.name}>{s.name}</button>
                            <small>
                              {s.ticker} · {s.venue}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>
                        {price(s.price)} <small>{s.currency}</small>
                      </td>
                      {detail !== 1 &&
                        [s.day, s.week, s.month, s.year].map((v, i) => (
                          <td key={i} className={tone(v)}>
                            {pct(v)}
                          </td>
                        ))}
                      <td title={num(s.turnover, 0) + " " + s.currency}>{amount(s.turnover)}</td>
                      {detail !== 0 && (
                        <>
                          <td>{num(s.pe, 1)}</td>
                          <td>{pct(s.yield)}</td>
                          <td title={num(s.cap, 0) + " " + s.currency}>{amount(s.cap)}</td>
                          <td>{amount(s.volume)}</td>
                        </>
                      )}
                      <td>{s.time ? stamp(s.time) : "–"}</td>
                    </tr>
                  ))}
                  {spacer(result.by.length - end)}
                </tbody>
              </table>
              {!result.by.length && (
                <p>
                  {busy ? (
                    "Hämtar Avanzas aktielista…"
                  ) : q ? (
                    place === "ALL" ? (
                      "Ingen träff. Prova namn eller kortnamn."
                    ) : (
                      <button
                        className="desk-link"
                        onClick={() => {
                          select("ALL");
                          reset();
                        }}
                      >
                        Sök i alla svenska listor <ArrowRight />
                      </button>
                    )
                  ) : (
                    "Inga aktier att visa."
                  )}
                </p>
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
const stamp = (t: number) => date(t, true) + " " + time(t, true);
