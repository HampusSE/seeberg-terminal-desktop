import { useState, useRef, useMemo, useEffect, type ComponentProps } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bell,
  BellPlus,
  Check,
  ChevronDown,
  Calculator,
  FlaskConical,
  Plus,
  Search,
  Sparkles,
  Trash2,
  RotateCcw,
} from "lucide-react";
import { date, time, num, tone, pct, type Target, type Stock } from "./data";
import { Companies } from "./chat-context";
import { Workspace } from "./window";
import { localSearch, type Board, type Security } from "./stockholm";
import { price, estimate, listView, relatives, initial, captions } from "./workflow";
import { Follow, type Favorites } from "./favorites";
import "./desks.css";

const places: Record<string, string> = {
  XSTO: "Stockholmsbörsen",
  FNSE: "First North",
  XSAT: "Spotlight",
  XNGM: "NGM",
  NSME: "NGM Nordic Growth",
  XXXX: "Inofficiella",
};
export const deskTabs: Record<string, string[][]> = {
  watch: [
    ["list", "Min lista"],
    ["stocks", "Värdering"],
    ["reports", "Rapporter"],
    ["news", "Bolagsnyheter"],
    ["trial", "Historiskt test"],
    ["forward", "Framåttest"],
    ["live", "Realtidsprov"],
  ],
  studies: [
    ["study", "Bolagsstudie"],
    ["bredd", "Marknadsläge"],
    ["historik", "Månadsarkiv"],
    ["rapporter", "Rapportutfall"],
    ["agare", "Ägare och FI"],
    ["modell", "Momentum"],
    ["avslut", "Avslut"],
  ],
  index: [
    ["estimate", "Kalkyl"],
    ["home", "Övningskonton"],
    ["trade", "Köp och sälj"],
    ["lab", "Strategitest"],
    ["pass", "Automatik"],
    ["sources", "Källor"],
    ["connect", "Anslut"],
  ],
};
const stamp = (at: number | null) =>
  at ? date(at, true) + " kl. " + time(at, true) : "Kurstid saknas";
const money = (n: number) => num(n) + " kr";
const sign = (n: number) => (n > 0 ? "+" : "") + money(n);
type Props = ComponentProps<typeof Workspace> & {
  board?: Board;
  stocks: Stock[];
  running: boolean;
  favorites: Favorites;
  alarm: (row?: Security) => void;
};
type Tools = Props & {
  select: (id: string) => void;
  visit: (tool: string, book?: string) => void;
  choose: () => void;
};
function Tape({ row }: { row: Security }) {
  return (
    <span className="desk-tape">
      <strong>
        {price(row.price)} {row.currency}
      </strong>{" "}
      <b className={tone(row.day)}>{pct(row.day)}</b>
    </span>
  );
}
function Header({ row, tools }: { row: Security; tools: Tools }) {
  return (
    <div className="desk-asset">
      <Follow row={row} list={tools.favorites} />
      <div>
        <button className="desk-symbol" onClick={tools.choose} aria-label="Byt aktie">
          {row.name}
          <ChevronDown />
        </button>
        <small>
          {row.ticker} · {places[row.venue] ?? row.venue}
        </small>
      </div>
      <div className="desk-run">
        <Tape row={row} />
        <small>{stamp(row.time)}</small>
      </div>
    </div>
  );
}
function Options({ row, tools, evidence }: { row: Security; tools: Tools; evidence: string }) {
  const known = tools.stocks.some((s) => s.book === row.book);
  return (
    <div className="desk-actions">
      <button className="outline" onClick={() => tools.go("compare", row.book)}>
        Jämför med annan aktie
      </button>
      <button className="outline" onClick={() => tools.go("current", row.book)}>
        Öppna i Min Avanza
      </button>
      <button
        className="outline"
        onClick={() => tools.go("analyse", row.book, evidence, "company")}
      >
        <Sparkles />
        Ta jämförelsen till AI
      </button>
      {known && (
        <button className="outline" onClick={() => tools.go("reports", row.book)}>
          Rapporter
        </button>
      )}
    </div>
  );
}
function WatchList({ tools }: { tools: Tools }) {
  const { board, favorites, alarm } = tools;
  const [query, search] = useState(""),
    [cursor, at] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const rows = board?.rows ?? [];
  const info = useMemo(() => listView(favorites.ids, rows), [rows, favorites.ids]);
  const adding = !!query.trim();
  const found = adding ? localSearch(rows, query).slice(0, 12) : [];
  const suggestions = useMemo(() => initial(rows).slice(0, 6), [rows]);
  const entries = adding
    ? found.map((row) => ({ id: row.book, row }))
    : favorites.ids.length
      ? info.saved
      : suggestions.map((row) => ({ id: row.book, row }));
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(
    Date.now(),
  );
  const upcoming = info.visible
    .filter((s) => s.report && s.report >= today)
    .sort((a, b) => a.report!.localeCompare(b.report!) || Number(a.book) - Number(b.book))
    .slice(0, 5);
  function add(id: string) {
    if (!favorites.ids.includes(id)) favorites.toggle(id);
    search("");
    at(0);
    input.current?.focus();
  }
  return (
    <div className="desk-grid watch-home">
      <section className="desk-card desk-list">
        <div className="desk-cardtop">
          <div>
            <h2>
              Min lista <small>{favorites.ids.length}</small>
            </h2>
            <p>
              {favorites.ids.length ? (
                <>Sparad på den här datorn. Välj ett bolag för att jämföra det.</>
              ) : (
                <>Sök efter en aktie eller markera en stjärna i Marknad.</>
              )}
            </p>
          </div>
          <label className="desk-find">
            <Search />
            <input
              placeholder="Sök och lägg till"
              aria-label="Sök i svenska aktielistan"
              ref={input}
              value={query}
              onChange={(e) => {
                search(e.target.value);
                at(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") search("");
                if (e.key === "Enter" && found[cursor]) add(found[cursor].book);
                if (["ArrowDown", "ArrowUp"].includes(e.key)) {
                  e.preventDefault();
                  at(
                    Math.max(
                      0,
                      Math.min(found.length - 1, cursor + (e.key === "ArrowDown" ? 1 : -1)),
                    ),
                  );
                }
              }}
            />
          </label>
        </div>
        {favorites.unavailable && (
          <p role="alert">Den sparade listan går inte att läsa. Inga ändringar sparas.</p>
        )}
        {!!favorites.ids.length && !adding && (
          <div className="desk-count" role="status">
            <span>{date(info.stamp, true)} · din lista</span>
            <b className="gain">
              <ArrowUp />
              {info.up} upp
            </b>
            <b className="loss">
              <ArrowDown />
              {info.down} ned
            </b>
            <span>{info.unchanged} oförändrade</span>
            {info.missing > 0 && <span>{info.missing} utan dagsvärde</span>}
          </div>
        )}
        {(adding || !favorites.ids.length) && (
          <div className="desk-count">
            {adding
              ? "Sökträffar · Retur lägger till aktien"
              : "Mest omsatta i SEK · förslag att följa"}
          </div>
        )}
        <div className="desk-row desk-label">
          <span>Aktie</span>
          <span>Senast</span>
          <span>Dag</span>
          <span>1 mån</span>
          <span></span>
        </div>
        {entries.map(({ id, row }, i) =>
          row ? (
            <div key={id} className="desk-row" data-focus={adding && i === cursor}>
              <div>
                <Follow row={row} list={favorites} />
                <button
                  className="desk-company"
                  onClick={() => (adding ? add(id) : tools.go("study", id))}
                  title={(adding ? "Lägg till " : "Studera ") + row.name}
                >
                  <b>{row.name}</b>
                  <small>
                    {row.ticker} · {row.venue}
                  </small>
                </button>
              </div>
              <div title={stamp(row.time)}>
                {price(row.price)}
                <small>
                  {row.currency} · {date(row.time, true)}
                </small>
              </div>
              <b className={tone(info.fresh(row) ? row.day : null)}>
                {pct(info.fresh(row) ? row.day : null)}
              </b>
              <b className={tone(row.month)}>{pct(row.month)}</b>
              {adding ? (
                <button
                  className="desk-icon"
                  title={
                    (favorites.ids.includes(id) ? "Finns i Min lista · " : "Lägg till ") + row.name
                  }
                  onClick={() => add(id)}
                >
                  {favorites.ids.includes(id) ? <Check /> : <Plus />}
                </button>
              ) : (
                <button
                  className="desk-icon"
                  title={"Studera " + row.name}
                  onClick={() => tools.go("study", id)}
                >
                  <ArrowRight />
                </button>
              )}
            </div>
          ) : (
            <div key={id} className="desk-missing">
              <span>
                Orderbok {id} · {board ? "saknas i listan" : "väntar på kurslistan"}
              </span>
              <button aria-label={"Ta bort " + id} onClick={() => favorites.toggle(id)}>
                <Trash2 />
              </button>
            </div>
          ),
        )}
        {!entries.length && (
          <p className="desk-empty">
            {!board
              ? "Väntar på den publika aktielistan."
              : adding
                ? "Inga träffar. Prova namn eller kortnamn."
                : "Inga aktuella kurser att visa."}
          </p>
        )}
      </section>
      <aside className="desk-rail">
        <section className="desk-card">
          <h3>Kommande rapporter</h3>
          {upcoming.length ? (
            upcoming.map((r) => (
              <button key={r.book} className="desk-date" onClick={() => tools.go("study", r.book)}>
                <span>{date(r.report, true)}</span>
                {r.name}
                <ArrowRight />
              </button>
            ))
          ) : (
            <p>
              {favorites.ids.length
                ? "Inga kommande rapportdatum i listan just nu."
                : "När du följer bolag ser du deras nästa rapportdatum här."}
            </p>
          )}
        </section>
        <section className="desk-card">
          <h3>Kurslarm</h3>
          <p>
            Välj en prisgräns för en aktie på Stockholmsbörsen i SEK. Larmen följs medan appen är
            igång.
          </p>
          <button className="outline" onClick={() => alarm()}>
            <Bell />
            Hantera kurslarm
          </button>
        </section>
        <section className="desk-card">
          <h3>Fördjupa dig</h3>
          <p>Hämta rapportutdrag och sparade kursserier för de tio bolagen i värderingsmodellen.</p>
          <button className="desk-link" onClick={() => tools.visit("stocks")}>
            Till värdering <ArrowRight />
          </button>
        </section>
      </aside>
    </div>
  );
}
function Study({ row, tools }: { row: Security; tools: Tools }) {
  const comparison = useMemo(() => relatives(tools.board!, row), [row, tools.board]);
  const { rows } = comparison;
  const evidence = [
    "Bolagsstudie · Avanzas publika lista · " +
      date(tools.board!.fetched) +
      " kl. " +
      time(tools.board!.fetched, true) +
      " · " +
      (tools.board!.stale || !tools.running ? "tidigare lista" : "ej bekräftad realtid"),
    [row.name, row.ticker, row.book, row.venue, row.currency, comparison.stamp].join(" · "),
    "Medianen avser andra aktieslag på samma handelsplats i samma valuta, med avslut samma handelsdag. Saknade värden utelämnas.",
    ...rows.map(
      (v) =>
        captions[v.key] +
        " · aktie " +
        pct(v.value) +
        " · median " +
        pct(v.median) +
        " (" +
        v.count +
        " aktieslag)",
    ),
  ].join("\n");
  const scale = Math.max(
    0.01,
    ...rows.flatMap((r) => [Math.abs(r.value ?? 0), Math.abs(r.median ?? 0)]),
  );
  const calendar =
    row.report &&
    row.report >=
      new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(Date.now());
  const alarm = row.venue === "XSTO" && row.currency === "SEK";
  return (
    <div className="desk-grid">
      <article className="desk-card">
        <Header row={row} tools={tools} />
        <div className="desk-comp-head">
          <h2>Utveckling mot listan</h2>
          <p>
            {places[row.venue] ?? row.venue} · {row.currency} · {date(comparison.stamp)}
          </p>
        </div>
        {!comparison.included && (
          <p className="desk-caution">
            Senaste avslutet går inte att jämföra med listans senaste handelsdag.
          </p>
        )}
        <div className="desk-legend">
          <span>{row.ticker}</span>
          <span>Median för övriga aktieslag</span>
        </div>
        <div className="desk-compare">
          {rows.map((r) => (
            <div key={r.key} className="desk-pair">
              <div>
                <b>{captions[r.key]}</b>
                <small>{r.count} jämförbara</small>
              </div>
              <div className="desk-bars" aria-hidden="true">
                {[r.value, r.median].map((v, i) => (
                  <div key={i}>
                    {v !== null && (
                      <i
                        style={{
                          left: 50 + (Math.min(0, v) * 50) / scale + "%",
                          width: (Math.abs(v) * 50) / scale + "%",
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="desk-values">
                <b>{pct(r.value)}</b>
                <small>{pct(r.median)}</small>
              </div>
              <b className={tone(r.edge)} title="Skillnad i procentenheter">
                {r.edge === null ? "–" : (r.edge > 0 ? "+" : "") + num(r.edge) + " pp"}
              </b>
            </div>
          ))}
        </div>
        <details className="desk-explain">
          <summary>Hur läser jag jämförelsen?</summary>
          <p>
            Skillnaden visas i procentenheter (pp). Om aktien stiger 4 % och medianen stiger 1 % är
            skillnaden +3 pp.
          </p>
          <p>
            Av {comparison.total} aktieslag på samma handelsplats i samma valuta saknar{" "}
            {comparison.omitted} ett jämförbart avslut på senaste handelsdagen.{" "}
            {comparison.included ? "Den valda aktien räknas bort från medianen." : ""} Kvar finns{" "}
            {comparison.peers} möjliga jämförelser. För varje period utelämnas saknade värden. Varje
            aktieslag räknas separat.
          </p>
        </details>
        <Options row={row} tools={tools} evidence={evidence} />
      </article>
      <aside className="desk-rail">
        <section className="desk-card">
          <h3>Aktien i siffror</h3>
          <dl className="desk-def">
            <dt>P/E</dt>
            <dd>{num(row.pe, 1)}</dd>
            <dt>Direktavkastning</dt>
            <dd>{row.yield == null ? "–" : num(row.yield) + " %"}</dd>
            <dt>Omsättning</dt>
            <dd>{row.turnover == null ? "–" : num(row.turnover, 0) + " " + row.currency}</dd>
            <dt>Nästa rapport</dt>
            <dd>{calendar ? date(row.report) : "–"}</dd>
          </dl>
          {alarm && (
            <button className="desk-link" onClick={() => tools.alarm(row)}>
              <BellPlus />
              Sätt kurslarm
            </button>
          )}
        </section>
        <section className="desk-card">
          <h3>Vad händer med pengarna?</h3>
          <p>
            {row.currency === "SEK"
              ? "Testa antal, courtage och en möjlig kursrörelse med fiktiva pengar."
              : "Kalkylen stöder bara kurser i SEK."}
          </p>
          {row.currency === "SEK" && (
            <button className="primary" onClick={() => tools.go("estimate", row.book)}>
              <Calculator />
              Räkna på en affär
              <ArrowRight />
            </button>
          )}
        </section>
        <button className="desk-link" onClick={() => tools.go("list")}>
          Till min lista <ArrowRight />
        </button>
      </aside>
    </div>
  );
}
type Draft = { entry: string; at: number | null; capital: string; move: number; fee: string };
const quoted = (r: Security) =>
  r.currency === "SEK" && r.price && r.price > 0 && r.time
    ? {
        entry: r.price.toLocaleString("sv-SE", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 4,
          useGrouping: false,
        }),
        at: r.time,
      }
    : { entry: "", at: null };
function CalculatorView({ row, tools }: { row: Security; tools: Tools }) {
  const [drafts, set] = useState<Record<string, Draft>>({});
  const id = row.book;
  // Freeze each public reference when the calculation starts, even while the user changes tabs.
  const draft = drafts[id] ?? { ...quoted(row), capital: "1000", fee: "0", move: 5 };
  useEffect(() => {
    if (!drafts[id]) set((prev) => (prev[id] ? prev : { ...prev, [id]: draft }));
  }, [id]);
  function edit(changes: Partial<Draft>) {
    set((old) => ({ ...old, [id]: { ...draft, ...changes } }));
  }
  const result = estimate(draft);
  const native = tools.stocks.some((s) => s.book === id);
  return (
    <div className="desk-grid calc-home">
      <article className="desk-card">
        <Header row={row} tools={tools} />
        {row.currency !== "SEK" ? (
          <div className="desk-empty">
            <p>Kalkylen räknar i kronor. Välj en aktie i SEK.</p>
            <button className="outline" onClick={tools.choose}>
              Byt aktie
            </button>
          </div>
        ) : (
          <>
            <div className="desk-comp-head">
              <h2>Räkna på en affär</h2>
              <p>Fiktiva pengar. Inget köp genomförs.</p>
            </div>
            <div className="desk-form">
              {(
                [
                  ["capital", "Belopp"],
                  ["entry", "Köpkurs"],
                  ["fee", "Courtage per affär"],
                ] as const
              ).map(([field, label]) => (
                <label key={field}>
                  {label}
                  <span>
                    <input
                      aria-label={label}
                      type="text"
                      inputMode="decimal"
                      maxLength={14}
                      value={draft[field]}
                      onChange={(e) =>
                        edit({
                          [field]: e.target.value,
                          ...(field === "entry" ? { at: null } : {}),
                        })
                      }
                    />
                    kr
                  </span>
                </label>
              ))}
            </div>
            <div className="desk-minor">
              {draft.at ? "Köpkurs låst i kalkylen · " + stamp(draft.at) : "Egen köpkurs"}
              {quoted(row).entry && (
                <button className="desk-link" onClick={() => edit(quoted(row))}>
                  <RotateCcw />
                  Använd senaste kurs
                </button>
              )}
            </div>
            <div className="desk-slide">
              <label htmlFor="desk-move">Kursförändring</label>
              <strong className={tone(draft.move)}>{pct(draft.move, 0)}</strong>
            </div>
            <input
              type="range"
              className="desk-slider"
              id="desk-move"
              min="-50"
              max="50"
              step="1"
              value={draft.move}
              onChange={(e) => edit({ move: e.target.valueAsNumber })}
            />
            <div className="desk-range">
              {[-50, -25, 0, 25, 50].map((n) => (
                <button key={n} onClick={() => edit({ move: n })}>
                  {pct(n, 0)}
                </button>
              ))}
            </div>
            {"error" in result ? (
              <p className="desk-caution" role="status">
                {result.error}
              </p>
            ) : (
              <>
                <div className="desk-result" aria-live="polite">
                  <div>
                    <small>Resultat efter courtage</small>
                    <strong className={tone(result.result.profit)}>
                      {sign(result.result.profit)}
                    </strong>
                  </div>
                  <div>
                    <small>Vid säljkurs</small>
                    <b>{price(result.result.price)} kr</b>
                  </div>
                  <div>
                    <small>Efter försäljning</small>
                    <b>{money(result.result.balance)}</b>
                  </div>
                </div>
                <dl className="desk-def">
                  <dt>Hela aktier</dt>
                  <dd>{num(result.qty, 0)} st</dd>
                  <dt>Köpvärde</dt>
                  <dd>{money(result.gross)}</dd>
                  <dt>Kvar efter köp</dt>
                  <dd>{money(result.cash)}</dd>
                  <dt>Courtage för köp och sälj</dt>
                  <dd>{money(result.fees)}</dd>
                  <dt>Säljkurs för att gå jämnt upp</dt>
                  <dd>{price(result.breakEven)} kr</dd>
                </dl>
              </>
            )}
            <details className="desk-explain">
              <summary>Så räknar vi</summary>
              <p>
                Vi köper så många hela aktier som beloppet räcker till efter ett fast courtage. Hela
                innehavet säljs till den valda kursen med samma courtage igen. Noll kronor är ett
                redigerbart räkneexempel. Skatt, spread, prisglidning och utdelningar ingår inte.
              </p>
            </details>
          </>
        )}
      </article>
      <aside className="desk-rail">
        {row.currency === "SEK" && !("error" in result) && (
          <section className="desk-card">
            <h3>Om kursen ändras</h3>
            <p>Välj ett utfall för att uppdatera kalkylen.</p>
            <div className="desk-scenarios">
              {result.examples.map((e) => (
                <button
                  key={e.move}
                  aria-pressed={draft.move === e.move}
                  onClick={() => edit({ move: e.move })}
                >
                  <span>{pct(e.move, 0)}</span>
                  <b className={tone(e.profit)}>{sign(e.profit)}</b>
                </button>
              ))}
            </div>
          </section>
        )}
        <section className="desk-card">
          <h3>Öva köp och sälj</h3>
          <p>
            {native
              ? "Öppna samma aktie i övningskontot. Där är även kurserna påhittade. Du väljer antal själv."
              : "Övningskontot har tio andra aktier med påhittade priser."}
          </p>
          <button
            className="outline"
            onClick={() => tools.visit(native ? "trade" : "home", native ? id : undefined)}
          >
            {native ? "Öppna " + row.ticker : "Visa övningskonton"}
            <ArrowRight />
          </button>
        </section>
        <button className="desk-link" onClick={() => tools.go("study", id)}>
          Till bolagsstudien <ArrowRight />
        </button>
      </aside>
    </div>
  );
}
export function Desk(props: Props) {
  const { active, file, title, route, stocks, favorites, board, running } = props;
  const choices = deskTabs[file],
    primary = choices[0][0];
  const [mode, show] = useState(primary),
    [frame, send] = useState<Target>(),
    [book, select] = useState(""),
    [picking, pick] = useState(false);
  const serial = useRef(0),
    last = useRef(-1),
    content = useRef<HTMLDivElement>(null);
  const native = mode === primary;
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active)
      menu.current
        ?.querySelector('[aria-current="page"]')
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, mode]);
  const rows = board?.rows ?? [];
  const row = rows.find((r) => r.book === book);
  const pool = useMemo(() => initial(rows), [rows]);
  const draw = useMemo(() => {
    const followed = favorites.ids
      .map((id) => rows.find((r) => r.book === id))
      .filter((r): r is Security => !!r && (file !== "index" || r.currency === "SEK"));
    return (followed.length ? followed : pool).slice(0, 6);
  }, [favorites.ids, rows, pool, file]);
  const known = stocks.some((r) => r.book === book) ? book : "";
  const legacyBook = useRef("");
  function visit(tool: string, requested?: string) {
    if (tool === primary) {
      if (requested && file !== "watch") select(requested);
      show(primary);
      content.current?.scrollTo(0, 0);
      return;
    }
    const exact = requested && stocks.some((s) => s.book === requested) ? requested : "";
    const target = exact || (native ? known : "") || legacyBook.current || stocks[0]?.book || "";
    if (target) legacyBook.current = target;
    send({ tool, book: target, n: ++serial.current });
    show(tool);
  }
  useEffect(() => {
    if (!active || last.current === route.n) return;
    last.current = route.n;
    if (route.tool === "resume") {
      if (!native && frame) send({ tool: "resume", book: legacyBook.current, n: ++serial.current });
      return;
    }
    if (route.tool === primary || route.tool === file) {
      visit(primary, route.book);
      return;
    }
    if (route.tool === "watch") {
      visit("stocks", route.book);
      return;
    }
    visit(route.tool, route.book);
  }, [active, route.n]);
  function pane(name: string, id?: string) {
    if (id && stocks.some((s) => s.book === id)) legacyBook.current = id;
    if (choices.some(([key]) => key === name))
      show((current) => (current === primary ? current : name));
  }
  const tools: Tools = { ...props, select, visit, choose: () => pick(true) };
  const Icon = file === "index" ? Calculator : file === "watch" ? Bell : FlaskConical;
  const separate = !!book && !known && ["agare", "trade", "sources", "lab", "pass"].includes(mode);
  const warning = !running
    ? "Uppdatering pausad"
    : !board
      ? "Väntar på kurslistan"
      : board.stale
        ? "Visar tidigare lista"
        : "";
  return (
    <section className="work-desk" aria-label={title} hidden={!active}>
      <header className="desk-top">
        <h1>
          <Icon />
          {title}
        </h1>
        <div ref={menu} role="navigation" aria-label={"Vyer i " + title}>
          {choices.map(([key, label]) => (
            <button
              key={key}
              aria-current={key === mode ? "page" : undefined}
              onClick={() => visit(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      <div hidden={!native} ref={content} className="desk-body">
        <div className="desk-status">
          <span className={warning ? "desk-caution" : ""}>
            {warning ||
              (file === "index" ? "Räkneexempel · ingen order" : "Avanza · publika uppgifter")}
          </span>
          <span>
            {board ? "Lista hämtad " + time(board.fetched, true) + " · realtid ej bekräftad" : ""}
          </span>
        </div>
        {file === "watch" ? (
          <WatchList tools={tools} />
        ) : row ? (
          file === "studies" ? (
            <Study row={row} tools={tools} />
          ) : (
            <CalculatorView row={row} tools={tools} />
          )
        ) : (
          <section className="desk-card desk-intro">
            <h2>
              {file === "index"
                ? "Vad skulle en affär ge?"
                : "Hur går aktien jämfört med resten av listan?"}
            </h2>
            <p>
              {book
                ? "Aktien finns inte i den inlästa listan. Välj ett annat aktieslag."
                : file === "index"
                  ? "Välj en aktie och prova hur belopp, courtage och kursrörelser påverkar resultatet."
                  : "Se hur en aktie har utvecklats jämfört med andra aktier på samma handelsplats."}
            </p>
            <button className="primary" onClick={tools.choose}>
              <Search />
              Sök aktie
            </button>
            {draw.length > 0 && (
              <div className="desk-picks">
                <h3>
                  {favorites.ids.includes(draw[0].book) ? "Från min lista" : "Mest omsatta i SEK"}
                </h3>
                {draw.map((r) => (
                  <button key={r.book} onClick={() => select(r.book)}>
                    <span>
                      {r.name}
                      <small>{r.ticker}</small>
                    </span>
                    <Tape row={r} />
                    <ArrowRight />
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
        {picking && active && (
          <Companies
            title="Välj aktie"
            allowPrevious
            board={board}
            rows={stocks}
            book={book}
            choose={(id) => {
              select(id);
              pick(false);
            }}
            close={() => pick(false)}
          />
        )}
      </div>
      {separate && (
        <p className="desk-scope">
          Den här funktionen gäller ett separat urval på tio aktier. {row?.name} ingår inte.
        </p>
      )}
      {frame && <Workspace {...props} route={frame} active={active && !native} section={pane} />}
    </section>
  );
}
