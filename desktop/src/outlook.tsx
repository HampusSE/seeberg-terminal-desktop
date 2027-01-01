import { useEffect, useState, useRef } from "react";
import {
  Activity,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FlaskConical,
  LockKeyhole,
  Pause,
  Play,
  Plus,
  Table2,
  Trash2,
  ArrowUpRight,
} from "lucide-react";
import { call, date, time, pct, num, tone } from "./data";
import "./outlook.css";
type Switcher = { mode: number; pane: (i: number) => void };
type Book = { book: string; name: string; ticker: string; date: string | null; at: number };
type CalEvent = Book & {
  id: string;
  date: string;
  kind: string;
  checked?: string;
  source: string;
  local?: boolean;
};
type Candidate = {
  book: string;
  name: string;
  ticker: string;
  currency: string;
  price: number;
  curve: (number | null)[];
  report: string | null;
  event: string | null;
  turnover: number | null;
  sigma: number;
  r1: number;
  r5: number;
  relative: number;
  volumeRatio: number;
  appearances: number;
  fixed: number;
  adaptive: number;
};
type Plan = {
  at: number;
  target: string;
  base: string;
  version: string;
  eligible: number;
  universe: number;
  items: Candidate[];
  lists: Record<string, string[]>;
  dates: string[];
  learner: { n: number };
};
type Day = {
  target: string;
  plan: Plan;
  digest: string;
  measured?: number;
  result?: {
    prices: Record<string, number | null>;
    up: string[];
    down: string[];
    measured: number;
  };
};
type Preliminary = NonNullable<Day["result"]> & {
  target: string;
  fetched: number;
  expires: number;
  universe: number;
  quotes: Record<string, number | null>;
  picks: Record<string, { up: number; down: number; missing: number }>;
};
type History = { target: string; at?: number; hits: number | null; state: string; digest?: string };
type View = {
  version: string;
  active: boolean;
  started: number | null;
  changed: boolean;
  complete: boolean;
  last: number;
  warn: boolean;
  today: string;
  settled: string;
  next: string;
  have: number;
  learner: number;
  progress: number;
  lost: number;
  period?: { first: string; end: string };
  current?: Day;
  preliminary?: Preliminary | null;
  history: History[];
  calendar: {
    books: Book[];
    notDated: number;
    events: CalEvent[];
    changes: { book: string; d: string | null; at: number; name: string; previous: string }[];
  };
  summary: {
    done: number;
    missing: number;
    firsts: number;
    paired: { total: number; fixed: number; adaptive: number };
    byEvent: Record<string, number[]>;
    moves: Record<string, { up: number; down: number; n: number; missing: number; hits: number }>;
    sides: Record<
      string,
      { correct: number; wrong: number; flat: number; skip: number; missing: number }
    >;
  };
};
type Update = (action: string, data?: Record<string, unknown>) => Promise<boolean>;
const titles = ["Marknadslista", "Rörelsebevakning", "Bolagskalender", "Modelltest"];
const ranks: Record<string, string> = {
  move: "Störst rörelse",
  up: "Topp fem",
  down: "Botten fem",
  volatility: "Volatilitet",
  frequent: "Oftast i topp eller botten",
  absolute: "Gårdagens rörelse",
};
const directions: Record<string, string> = {
  fixed: "Låst modell",
  adaptive: "Lärande modell",
  trend: "Fortsatt rörelse",
  reversal: "Motsatt rörelse",
};
const status: Record<string, string> = {
  missed: "Ingen prognos",
  unmeasured: "Utfall saknas",
  done: "Utvärderad",
  pending: "Väntar på utfall",
};
const stamp = (x?: number) => (x ? date(x, true) + " " + time(x, true) : "–");
const direction = (n: number) => (n > 0 ? "Upp" : n < 0 ? "Ned" : "Avstår");
const ratio = (a: number, b: number) => (b ? num((100 * a) / b, 1) + " %" : "–");
const px = (n: number) => n.toLocaleString("sv-SE", { maximumFractionDigits: 5 });
const dayLabel = (day: string) =>
  new Date(day + "T12:00Z").toLocaleDateString("sv-SE", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "Europe/Stockholm",
  });
const read = <T,>(action: string, args: Record<string, unknown> = {}) =>
  call<T>("outlook/" + action, args);
export function OutlookNav({ mode, pane }: Switcher) {
  return (
    <div className="out-nav" aria-label="Marknad">
      {[Table2, Activity, CalendarDays, FlaskConical].map((Icon, i) => (
        <button key={i} aria-pressed={i === mode} onClick={() => pane(i)}>
          <Icon />
          {titles[i]}
        </button>
      ))}
    </div>
  );
}
function Curve({ values }: { values: (number | null)[] }) {
  const y = values.filter((v): v is number => v !== null);
  const min = Math.min(...y),
    max = Math.max(...y);
  const path = values
    .map((v, i) =>
      v === null
        ? ""
        : (i === 0 || values[i - 1] === null ? "M" : "L") +
          i * 5 +
          " " +
          (26 - ((v - min) / (max - min || 1)) * 23),
    )
    .join(" ");
  return (
    <svg
      className={"out-curve " + tone(y.at(-1)! - y[0])}
      viewBox="0 0 100 30"
      role="img"
      aria-label="Senaste 21 börsdagarnas stängningskurser"
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}
function Empty({ v, pane }: { v: View; pane: Switcher["pane"] }) {
  return (
    <section className="out-panel out-empty">
      <ChartNoAxesCombined />
      <h2>{v.active ? "Samlar dagsslut" : "Prova modellerna på nya börsdagar"}</h2>
      <p>
        {v.active
          ? "Det finns " +
            v.have +
            " av 21 börsdagar i underlaget. Vid luckor väntar modellen på fler jämförbara kurser."
          : "Följ fem aktier åt gången. Terminalen låser en lista före nästa öppning och jämför den med utfallet efter stängning."}
      </p>
      <button className="outline" onClick={() => pane(3)}>
        Öppna modelltestet <ChevronRight />
      </button>
    </section>
  );
}
function useCurrentList(data?: Preliminary | null) {
  const [expired, expire] = useState<number>();
  useEffect(() => {
    if (!data) return;
    const check = () => {
      if (Date.now() >= data.expires || Date.now() < data.fetched) expire(data.fetched);
    };
    const timer = window.setTimeout(check, Math.max(0, data.expires - Date.now() + 1));
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [data]);
  return data && data.fetched !== expired && data.fetched <= Date.now() && Date.now() < data.expires
    ? data
    : undefined;
}
function Movement({
  day,
  open,
  preliminary,
}: {
  day: Day;
  open: (id: string) => void;
  preliminary?: Preliminary | null;
}) {
  const { plan: p, result } = day;
  const current = useCurrentList(
    !result && preliminary?.target === day.target ? preliminary : null,
  );
  const [strategy, choose] = useState("move"),
    [focus, pick] = useState("");
  const items = p.lists[strategy].map((id) => p.items.find((c) => c.book === id)!);
  const c = items.find((r) => r.book === focus) ?? items[0];
  const outcomes = result ?? current;
  const actual = (book: string) =>
    outcomes?.up.includes(book) ? "Topp fem" : outcomes?.down.includes(book) ? "Botten fem" : "";
  const count = current?.picks[strategy];
  const quote = current?.quotes[c.book];
  const age = quote && current ? Math.floor((current.fetched - quote) / 60000) : null;
  const volume =
    c.turnover === null
      ? "–"
      : c.turnover < 1e6
        ? num(c.turnover / 1000, 0) + " tkr"
        : num(c.turnover / 1e6, 1) + " mnkr";
  return (
    <>
      <div className="out-title">
        <div>
          <small>Prognos för {dayLabel(p.target)}</small>
          <h2>
            {result
              ? "Så gick det för femlistan"
              : current
                ? "Så ligger femman till"
                : "Fem aktier att följa"}
          </h2>
        </div>
        <label>
          Urval{" "}
          <select
            value={strategy}
            onChange={(e) => {
              choose(e.target.value);
              pick("");
            }}
          >
            {Object.entries(ranks).map(([id, t]) => (
              <option key={id} value={id}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>
      {current && count && (
        <section className="out-now" aria-label="Preliminär avstämning">
          <div>
            <strong>Preliminärt</strong>
            <b>{count.up} i topp fem</b>
            <b>{count.down} i botten fem</b>
            {count.missing > 0 && <span>{count.missing} utan jämförelse</span>}
            <span>
              {current.measured} av {current.universe} aktieslag jämförda
            </span>
          </div>
          <small>
            Publika kurser kan vara fördröjda. Poäng och modell uppdateras först efter stängning.
          </small>
        </section>
      )}
      <div className="out-split">
        <section className="out-panel out-scroll">
          <table>
            <thead>
              <tr>
                <th>Aktieslag</th>
                <th>21 dagar</th>
                <th>Vid låsning</th>
                <th>Volym</th>
                <th>Riktning</th>
                {outcomes && <th>{current ? "Hittills" : "Utfall"}</th>}
                {current && <th>Avslut</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((r, i) => (
                <tr
                  key={r.book}
                  onClick={() => pick(r.book)}
                  className={r.book === c.book ? "chosen" : ""}
                >
                  <td>
                    <button
                      className="out-name"
                      onClick={() => pick(r.book)}
                      aria-pressed={r.book === c.book}
                    >
                      <span>{i + 1}</span>
                      <div>
                        {r.name}
                        <small>
                          {r.ticker}
                          {r.event ? " · " + r.event : ""}
                        </small>
                      </div>
                    </button>
                  </td>
                  <td>
                    <Curve values={r.curve} />
                  </td>
                  <td>
                    {px(r.price)}
                    <small className={tone(r.r1)}>{pct(r.r1)}</small>
                  </td>
                  <td>{num(r.volumeRatio)}×</td>
                  <td className={tone(r.fixed)}>{direction(r.fixed)}</td>
                  {outcomes && (
                    <td className={tone(outcomes.prices[r.book])}>
                      {pct(outcomes.prices[r.book])}
                      <small>{actual(r.book)}</small>
                    </td>
                  )}
                  {current && (
                    <td className="out-trade">
                      {current.quotes[r.book] ? time(current.quotes[r.book]!, true) : "Saknas"}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="out-detail">
            <LockKeyhole />
            Låst {stamp(p.at)} · {p.eligible} av {p.universe} aktieslag · {p.dates.length}/21
            dagsslut
          </div>
        </section>
        <section className="out-panel out-aside">
          <small>Underlag · {date(p.base)}</small>
          <h3>{c.name}</h3>
          {current && (
            <div className="out-quote">
              <span>Hittills i dag</span>
              <b className={tone(current.prices[c.book])}>{pct(current.prices[c.book])}</b>
              <small>
                {age === null
                  ? "Jämförbar kurs saknas"
                  : "Avslut vid hämtning · " +
                    (age < 1 ? "under 1 min" : age + " min") +
                    " gammalt"}
              </small>
            </div>
          )}
          <dl>
            {[
              ["Slutkurs", px(c.price) + " " + c.currency],
              ["Fem dagar", pct(c.r5)],
              ["Volatilitet · 20 d", num(c.sigma) + " %"],
              ["Volym mot median", num(c.volumeRatio) + "×"],
              ["Medianomsättning", volume],
              ["Extremdagar · 20 d", c.appearances],
              ["Rapport vid låsning", date(c.report, true)],
              ["Låst modell", direction(c.fixed)],
              ["Lärande modell", p.learner.n < 20 ? "Samlar data" : direction(c.adaptive)],
            ].map(([label, val]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{val}</dd>
              </div>
            ))}
          </dl>
          {c.event && (
            <p className="out-caution">
              {c.event} före eller under utfallsdagen. Kontrollera villkoren hos bolaget.
            </p>
          )}
          <button className="outline" onClick={() => open(c.book)}>
            Öppna aktien <ArrowUpRight />
          </button>
        </section>
      </div>
      <div className="out-note">
        <h3>Så tolkar du listan</h3>
        <p>
          {strategy === "move"
            ? "Modellen letar efter stora rörelser åt båda håll."
            : strategy === "up" || strategy === "down"
              ? "Modellen skattar chansen att hamna i den valda femlistan. Samma aktie kan hamna på båda listorna."
              : "Ett enkelt jämförelseurval på samma aktier och datum."}{" "}
          Riktningen prövas separat. En träff säger inget om möjlig vinst. Volymen jämförs med
          föregående 20 dagars median. Urvalet kan innehålla svårhandlade aktier.
        </p>
        <details>
          <summary>Kontrollera låsning och underlag</summary>
          <p>
            {p.version} · {day.digest}
            <br />
            Dagar med data från {date(p.dates[0])} till {date(p.base)}. Antal observationer i den
            lärande modellen vid låsning var {p.learner.n}.{" "}
            {result
              ? "Utfallet mättes " +
                stamp(day.measured) +
                " bland " +
                result.measured +
                " aktieslag."
              : "Utfall mäts tidigast 20 minuter efter stängning."}
          </p>
        </details>
      </div>
    </>
  );
}
function Agenda({ v, update, busy }: { v: View; update: Update; busy: boolean }) {
  const { calendar: c } = v;
  const [query, search] = useState(""),
    [selected, select] = useState(""),
    [editing, edit] = useState(false),
    [month, monthTo] = useState((c.events[0]?.date ?? v.today).slice(0, 7));
  const [what, kind] = useState("Stämma"),
    [book, pick] = useState(""),
    [when, choose] = useState(""),
    [source, type] = useState("");
  const match = (b: Book) =>
    [b.name, b.book, b.ticker]
      .join(" ")
      .toLocaleLowerCase("sv")
      .includes(query.trim().toLocaleLowerCase("sv"));
  const items = c.events.filter((e) => match(e) && (!selected || e.date === selected));
  const counts = new Map<string, number>();
  for (const e of c.events.filter(match)) counts.set(e.date, (counts.get(e.date) ?? 0) + 1);
  const first = new Date(month + "-01T12:00Z");
  const offset = (first.getUTCDay() + 6) % 7;
  const end = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const jump = (n: number) => {
    first.setUTCMonth(first.getUTCMonth() + n);
    monthTo(first.toISOString().slice(0, 7));
    select("");
  };
  const [limit, more] = useState(35);
  const clear = () => {
    edit(false);
    pick("");
    type("");
    choose("");
  };
  return (
    <>
      <div className="out-title">
        <div>
          <small>
            Rapportdatum · {c.books.length - c.notDated} av {c.books.length} aktieslag
          </small>
          <h2>Kommande händelser</h2>
        </div>
        <div className="out-tools">
          <input
            type="search"
            aria-label="Sök i kalendern"
            placeholder="Sök aktie eller kortnamn"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              select("");
              more(35);
            }}
          />
          <button className="outline" onClick={() => (editing ? clear() : edit(true))}>
            {editing ? (
              "Avbryt"
            ) : (
              <>
                <Plus />
                Egen händelse
              </>
            )}
          </button>
        </div>
      </div>
      {editing && (
        <form
          className="out-panel out-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await update("add", { book, date: when, kind: what, source })) {
              monthTo(when.slice(0, 7));
              select(when);
              search("");
              clear();
            }
          }}
        >
          <label>
            Aktieslag
            <select required value={book} onChange={(e) => pick(e.target.value)}>
              <option value="">Välj aktie</option>
              {[...c.books]
                .sort((a, b) => a.name.localeCompare(b.name, "sv"))
                .map((b) => (
                  <option key={b.book} value={b.book}>
                    {b.name} · {b.ticker}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Händelse
            <select value={what} onChange={(e) => kind(e.target.value)}>
              {[
                "Rapport",
                "Stämma",
                "X-dag",
                "Emissionsvillkor",
                "Kapitalmarknadsdag",
                "Annat besked",
              ].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Datum
            <input
              type="date"
              min={v.today}
              required
              value={when}
              onChange={(e) => choose(e.target.value)}
            />
          </label>
          <label>
            Källa
            <input
              placeholder="Exempelvis bolagets IR-sida"
              required
              minLength={2}
              maxLength={120}
              value={source}
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy}>
            Spara lokalt
          </button>
        </form>
      )}
      <div className="out-split agenda">
        <div>
          <section className="out-panel out-month">
            <div className="out-tools">
              <button aria-label="Föregående månad" onClick={() => jump(-1)}>
                <ChevronLeft />
              </button>
              <h3>
                {first.toLocaleDateString("sv-SE", {
                  month: "long",
                  year: "numeric",
                  timeZone: "Europe/Stockholm",
                })}
              </h3>
              <button aria-label="Nästa månad" onClick={() => jump(1)}>
                <ChevronRight />
              </button>
            </div>
            <div className="out-week">
              {["M", "T", "O", "T", "F", "L", "S"].map((x, i) => (
                <small key={i}>{x}</small>
              ))}
              {Array.from({ length: offset }, (_, i) => (
                <span key={i} />
              ))}
              {Array.from({ length: end }, (_, i) => {
                const d = month + "-" + String(i + 1).padStart(2, "0"),
                  n = counts.get(d);
                return (
                  <button
                    key={d}
                    title={n ? n + " händelser" : d}
                    disabled={!n}
                    aria-label={d + " · " + (n ?? 0) + " händelser"}
                    aria-pressed={selected === d}
                    onClick={() => {
                      select(d === selected ? "" : d);
                      more(35);
                    }}
                  >
                    {i + 1}
                    {n && <small>{n}</small>}
                  </button>
                );
              })}
            </div>
            <button
              className="text-link"
              onClick={() => {
                select("");
                search("");
                monthTo((c.events[0]?.date ?? v.today).slice(0, 7));
                more(35);
              }}
            >
              Alla kommande händelser
            </button>
          </section>
          <div className="out-note">
            <h3>Källkontroll</h3>
            <p>
              Rapportdatum hämtas från Avanza. Aktieslag räknas separat. En bock visar att datumet
              stämde med bolagets egen kalender vid kontrollen den 29 december 2026. Datum kan
              ändras.
            </p>
            <details>
              <summary>{c.notDated} utan kommande rapportdatum</summary>
              <p>
                {c.books
                  .filter((b) => !b.date || b.date < v.today)
                  .map((b) => b.name)
                  .join(" · ") || "Alla har datum."}
              </p>
            </details>
            <details>
              <summary>Senaste datumändringar</summary>
              {c.changes.length ? (
                c.changes.map((e) => (
                  <p key={e.book + e.at}>
                    {e.name} · {date(e.previous, true)} → {date(e.d, true)} · {stamp(e.at)}
                  </p>
                ))
              ) : (
                <p>Inga upptäckta ändringar.</p>
              )}
            </details>
          </div>
        </div>
        <section className="out-panel out-agenda">
          <header>
            {selected ? dayLabel(selected) : "Alla datum"}
            <small>{items.length} händelser</small>
          </header>
          {!items.length && <p>Inga matchande händelser.</p>}
          {items.slice(0, limit).map((e) => (
            <div className="out-event" key={e.id}>
              <button
                onClick={() => {
                  monthTo(e.date.slice(0, 7));
                  select(e.date);
                }}
              >
                {date(e.date, true)}
              </button>
              <div>
                <strong>{e.name}</strong>
                <small>
                  {e.ticker} · {e.kind}
                </small>
              </div>
              <div title={"Först noterad " + stamp(e.at)}>
                {e.checked ? (
                  <span className="gain">
                    <Check /> {e.checked}
                  </span>
                ) : e.local ? (
                  "Egen uppgift"
                ) : (
                  "Avanza"
                )}
                <small>{e.local ? e.source : "Noterat " + date(e.at, true)}</small>
              </div>
              {e.local && (
                <button
                  aria-label={"Ta bort " + e.kind + " för " + e.name}
                  disabled={busy}
                  onClick={() => void update("remove", { id: e.id })}
                >
                  <Trash2 />
                </button>
              )}
            </div>
          ))}
          {items.length > limit && (
            <button className="outline" onClick={() => more(limit + 50)}>
              Visa fler
            </button>
          )}
        </section>
      </div>
    </>
  );
}
function Score({
  v,
  update,
  busy,
  inspect,
}: {
  v: View;
  update: Update;
  busy: boolean;
  inspect: (s: string) => void;
}) {
  const { summary: s } = v;
  return (
    <>
      <div className="out-title">
        <div>
          <small>Framåttest · 60 handelsdagar</small>
          <h2>
            {v.complete
              ? "Provet är klart"
              : v.active
                ? "Modellerna följs upp"
                : v.started
                  ? "Provet är pausat"
                  : "Starta ett lokalt prov"}
          </h2>
        </div>
        <button
          className={v.active ? "outline" : "primary"}
          disabled={busy || v.changed || v.complete}
          onClick={() => void update("toggle", { active: !v.active })}
        >
          {v.active ? (
            <>
              <Pause />
              Pausa provet
            </>
          ) : (
            <>
              <Play />
              {v.started ? "Fortsätt provet" : "Starta 60 dagar"}
            </>
          )}
        </button>
      </div>
      <div className="out-panel progress9">
        <div className="out-tools">
          <h3>{s.done} av 60 utvärderade</h3>
          <small>
            {v.period
              ? v.period.first + " – " + v.period.end
              : "Samlar underlag · " + v.have + "/21 dagar"}
          </small>
        </div>
        <div className="out-days">
          {Array.from({ length: 60 }, (_, i) => {
            const d = v.history[v.history.length - 1 - i];
            return (
              <span
                key={i}
                title={d ? date(d.target) + " · " + status[d.state] : "Kommande"}
                className={d?.state}
              />
            );
          })}
        </div>
        <p>
          {v.progress === 1 ? "1 låst prognos" : v.progress + " låsta prognoser"} ·{" "}
          {v.lost === 1 ? "1 lucka" : v.lost + " luckor"} · {v.learner} observationer för inlärning
        </p>
      </div>
      <div className="out-pair">
        <section className="out-panel out-scroll">
          <header>Stora rörelser</header>
          <table>
            <thead>
              <tr>
                <th>Femlista</th>
                <th>Träffar</th>
                <th>Andel</th>
              </tr>
            </thead>
            <tbody>
              {["move", "volatility", "frequent", "absolute", "up", "down"].map((k) => {
                const r = s.moves[k];
                return (
                  <tr key={k}>
                    <td>{ranks[k]}</td>
                    <td>{r ? r.hits + " / " + r.n : "–"}</td>
                    <td>{r ? ratio(r.hits, r.n) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p>
            Träff betyder en av de fem största upp- eller nedgångarna. Topp fem och Botten fem
            kräver också rätt sida. Saknad kurs ger ingen träff.
          </p>
        </section>
        <section className="out-panel out-scroll">
          <header>Riktning på rörelsemodellens femma</header>
          <table>
            <thead>
              <tr>
                <th>Modell</th>
                <th>Rätt</th>
                <th>Fel</th>
                <th>Avstår</th>
                <th>Andel rätt</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(directions).map(([k, label]) => {
                const r = s.sides[k];
                return (
                  <tr key={k}>
                    <td>{label}</td>
                    <td>{r?.correct ?? "–"}</td>
                    <td>{r?.wrong ?? "–"}</td>
                    <td>{r?.skip ?? "–"}</td>
                    <td>{r ? ratio(r.correct, r.correct + r.wrong) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p>
            Andelen gäller endast avgjorda riktningar. Den lärande modellen avstår under sina första
            20 observationer. Jämför hur ofta modellerna avstår.
          </p>
          <details>
            <summary>Oförändrade och saknade kurser</summary>
            {Object.entries(directions).map(([k, label]) => (
              <p key={k}>
                {label} · {s.sides[k]?.flat ?? 0} oförändrade · {s.sides[k]?.missing ?? 0} saknas
              </p>
            ))}
          </details>
        </section>
      </div>
      <section className="out-panel out-scroll">
        <header>
          Dag för dag<small>Öppna en låst femlista för att granska utfallet</small>
        </header>
        {v.history.length ? (
          <table>
            <thead>
              <tr>
                <th>Börsdag</th>
                <th>Låst</th>
                <th>Träffar</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {v.history.map((d) => (
                <tr key={d.target}>
                  <td>
                    <button
                      className="text-link"
                      disabled={!d.digest}
                      onClick={() => inspect(d.target)}
                    >
                      {date(d.target)}
                      {d.digest && <ArrowUpRight />}
                    </button>
                  </td>
                  <td>{stamp(d.at)}</td>
                  <td>{d.hits == null ? "–" : d.hits + " / 5"}</td>
                  <td>{status[d.state]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>
            Den första prognosen låses när underlaget räcker och nästa handelsdag ännu inte har
            öppnat.
          </p>
        )}
      </section>
      <div className="out-note">
        <h3>Vad lär vi oss?</h3>
        <p>
          {s.done === 0
            ? "Första resultatet visas efter stängning när en ny dagsbild har kommit in."
            : "Rörelsemodellen hittade " +
              s.moves.move.hits +
              " av " +
              s.done * 10 +
              " faktiska topp- och bottenplaceringar, däribland " +
              s.firsts +
              " förstaplatser. Den återkommande femlistan hittade " +
              s.moves.frequent.hits +
              " och volatilitet " +
              s.moves.volatility.hits +
              "."}
        </p>
        <p>
          {s.paired.total
            ? "När båda modellerna angav en riktning och kursen ändrades hade den låsta modellen rätt " +
              s.paired.fixed +
              " gånger och den lärande " +
              s.paired.adaptive +
              " av " +
              s.paired.total +
              " gemensamma fall."
            : "Väntar på observationer där båda modellerna har angett riktning och kursen ändrades."}
        </p>
        <h3 style={{ marginTop: 16 }}>Spelregler</h3>
        <p>
          Håll appen öppen med publika uppdateringar på. Första giltiga ögonblicksbilden från 20
          minuter efter stängning till före 08.55 nästa handelsdag används för att låsa nästa
          prognos. Före utvärderingen räknas varje prognos om med sitt ursprungliga underlag. Vid en
          avvikelse stoppas utvärderingen. Saknade dagar förblir luckor även vid paus. En ny modell
          tränas lokalt efter avslutade dagar och jämförs med den låsta modellen. Den ersätter
          aldrig originalet automatiskt.
        </p>
        <p>
          Med känd händelse vid låsning · {s.byEvent.yes[1]} träffar av {s.byEvent.yes[0]} mätta.
          Utan känd händelse · {s.byEvent.no[1]} av {s.byEvent.no[0]}. Saknad kurs · {s.missing}.
          Antal träffar visar ingen vinst. Inga order eller externa AI-anrop.
        </p>
      </div>
    </>
  );
}
export function Outlook({
  mode,
  pane,
  fetched,
  open,
  running,
  toggle,
  error,
}: Switcher & {
  fetched?: number;
  open: (id: string) => void;
  running: boolean;
  toggle: () => void;
  error: boolean;
}) {
  const [v, set] = useState<View>(),
    [issue, note] = useState(""),
    [busy, wait] = useState(false),
    [archive, load] = useState<Day>();
  const seq = useRef(0);
  useEffect(() => {
    let active = true;
    const n = ++seq.current;
    read<View>("view", mode === 1 && running && !error && fetched ? { preview: true, fetched } : {})
      .then((x) => {
        if (active && n === seq.current && x?.calendar) {
          set(x);
          note("");
        }
      })
      .catch((e) => {
        if (active && n === seq.current) note(String(e));
      });
    return () => {
      active = false;
    };
  }, [fetched, mode, running, error]);
  async function update(action: string, args?: Record<string, unknown>) {
    if (busy) return false;
    wait(true);
    note("");
    seq.current++;
    try {
      const x = await read<View>(action, args);
      set(x);
      return true;
    } catch (e) {
      note(String(e));
      return false;
    } finally {
      wait(false);
    }
  }
  async function inspect(target: string) {
    try {
      const item = await read<Day>("day", { date: target });
      load(item);
      pane(1);
    } catch (e) {
      note(String(e));
    }
  }
  if (!v) return <p role="status">{issue || "Läser lokala mätningar…"}</p>;
  const day = archive ?? v.current;
  return (
    <div className="outlook">
      <div className="out-status">
        <span>
          <Clock3 />
          {!running
            ? "Publika uppdateringar pausade"
            : error
              ? "Källfel · senaste sparade uppgifter"
              : "Avanza · hämtad " + stamp(v.last)}
        </span>
        <span>
          {v.changed
            ? "Ny modellversion"
            : v.complete
              ? "Avslutat"
              : v.active && running
                ? "Provet är aktivt"
                : v.started
                  ? "Pausat"
                  : "Provet är avstängt"}{" "}
          · Endast lokalt
        </span>
        {!running && (
          <button className="text-link" onClick={toggle}>
            Fortsätt uppdatera
          </button>
        )}
      </div>
      {(issue || v.warn || v.changed) && (
        <p className="out-caution" role="alert">
          {issue ||
            (v.changed
              ? "Den sparade modellen har en annan version. Inga nya prognoser låses."
              : "En observation kunde inte sparas. Kontrollera datamappen.")}
        </p>
      )}
      {mode === 1 && (
        <>
          {archive && (
            <button className="text-link" onClick={() => load(undefined)}>
              <ChevronLeft />
              Till senaste prognosen
            </button>
          )}
          {!archive && day && day.target < v.today && (
            <p className="out-caution">
              Senaste tillgängliga prognos gäller {date(day.target)}. Se Modelltest för aktuell
              status.
            </p>
          )}
          {day ? (
            <Movement
              key={day.target}
              day={day}
              open={open}
              preliminary={
                !archive &&
                running &&
                !error &&
                !issue &&
                v.active &&
                !v.warn &&
                v.preliminary?.fetched === fetched &&
                day.target === v.today
                  ? v.preliminary
                  : null
              }
            />
          ) : (
            <Empty v={v} pane={pane} />
          )}
        </>
      )}
      {mode === 2 && <Agenda v={v} update={update} busy={busy} />}
      {mode === 3 && <Score v={v} update={update} busy={busy} inspect={inspect} />}
    </div>
  );
}
