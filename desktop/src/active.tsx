import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Clock3,
  Landmark,
  NotebookPen,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  TriangleAlert,
} from "lucide-react";
import { call, date, time, num, pct, tone, getData, type Go, type Market } from "./data";
import { dailyStudy, scenario } from "./analysis";
import "./active.css";

type Point = { at: number; open: number; close: number; fast: number | null; slow: number | null };
type Fill = {
  at: number;
  side: "buy" | "sell";
  quantity: number;
  priceSek: number;
  feeSek: number;
};
type Paper = {
  quantity: number;
  cashSek: number;
  equitySek: number;
  capitalSek: number;
  pnlSek: number;
  stopped: boolean;
  fills: Fill[];
  markedAt: number | null;
};
type Quote = {
  at: number;
  retrieved: number;
  last: number;
  changePct: number | null;
  bid: number | null;
  ask: number | null;
  pairAt: number | null;
  freshness: string;
  vwap: number | null;
  sma5: number | null;
  sma20: number | null;
  bars: number | null;
  gapCount: number | null;
  rsi14: number | null;
  atr14: number | null;
};
type Desk = {
  state: string;
  linked: boolean;
  running?: boolean;
  rejected?: boolean;
  expires?: number;
  token?: string;
  input?: { book: string; mode: string; minutes: number; capitalSek?: number };
  from?: number;
  until?: number;
  observations?: number;
  prelude?: number;
  complete?: boolean;
  missing?: number[];
  paper?: Paper;
  quote?: Quote;
  series?: Point[];
};
const states: Record<string, string> = {
  idle: "Klar för prov",
  preview: "Granska före BankID",
  starting: "Öppnar Chrome",
  login: "Logga in i Min Avanza",
  waiting: "Väntar på nya avslut",
  active: "Pass pågår",
  stopping: "Stänger passet",
  stopped: "Stoppat",
  closed: "Börsen stängd eller handelsstopp",
  error: "Avbrutet av Avanza MCP",
  interrupted: "Ingen kontakt med passet",
  unconfirmed: "Ingen bekräftad start",
  unresolved: "Slutstatus okänd",
  expired: "Tiden gick ut",
  finished: "Passet är slut",
  continuous: "Före auktion",
  historical: "Senaste minuterna",
  invalid: "Kontrollera active-watch.json",
};
const kr = (value?: number | null) => (value == null ? "–" : num(value) + " kr");
const hhmm = (n?: number) => (n ? time(n) : "–");
const delta = (x: number | null) => (x === null ? "–" : (x > 0 ? "+" : "") + num(x) + " pp");
const stamp = (x: number) => date(x) + " · " + time(x, true);
function Piece({
  label,
  value,
  sign,
  detail,
}: {
  label: string;
  value: string;
  sign?: number | null;
  detail?: string;
}) {
  return (
    <div className="piece">
      <small>{label}</small>
      <strong className={tone(sign)}>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}
function Curve({ points, minutes, fills }: { points: Point[]; minutes: boolean; fills: Fill[] }) {
  const [hover, mark] = useState<number>();
  const i = Math.min(hover ?? points.length - 1, points.length - 1);
  const p = points[i];
  const { width, x, y, high, padding, range, slow, fast, close } = useMemo(() => {
    const all = points.flatMap((t) => [
      t.close,
      t.fast ?? t.close,
      t.slow ?? t.close,
      ...fills.filter((f) => f.at === t.at).map((f) => f.priceSek),
    ]);
    const low = Math.min(...all),
      high = Math.max(...all);
    const width = 690,
      padding = Math.max(0.005, (high - low) * 0.1),
      range = high - low + 2 * padding;
    const x = (index: number) => 10 + (index * (width - 20)) / (points.length - 1);
    const y = (value: number) => 12 + ((high + padding - value) * 186) / range;
    const line = (key: "fast" | "slow" | "close") =>
      points
        .map((point, index) => {
          const v = point[key];
          return v === null
            ? ""
            : (index === 0 || points[index - 1][key] === null ? "M" : "L") + x(index) + "," + y(v);
        })
        .join(" ");

    return {
      width,
      x,
      y,
      high,
      padding,
      range,
      slow: line("slow"),
      fast: line("fast"),
      close: line("close"),
    };
  }, [points, fills]);
  const label = (t: number) => (minutes ? time(t) : date(t, true));
  return (
    <div
      className="price-curve"
      role="slider"
      aria-label="Kurs och glidande medelvärden"
      aria-valuemin={1}
      aria-valuemax={points.length}
      aria-valuenow={i + 1}
      aria-valuetext={label(p.at) + " " + kr(p.close)}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          mark(Math.min(points.length - 1, Math.max(0, i + (e.key === "ArrowLeft" ? -1 : 1))));
        }
        if (e.key === "End") mark(undefined);
        if (e.key === "Home") mark(0);
      }}
    >
      <div className="keyline">
        <b>{label(p.at)}</b>
        <span>{kr(p.close)}</span>
        <span>
          SMA 5 <b>{num(p.fast)}</b>
        </span>
        <span>
          SMA 20 <b>{num(p.slow)}</b>
        </span>
      </div>
      <svg
        viewBox="0 0 770 229"
        preserveAspectRatio="none"
        onPointerLeave={() => mark(undefined)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          mark(
            Math.max(
              0,
              Math.min(
                points.length - 1,
                Math.round(
                  ((((e.clientX - box.left) * 770) / box.width - 10) * (points.length - 1)) /
                    (width - 20),
                ),
              ),
            ),
          );
        }}
      >
        {[0, 1, 2, 3, 4].map((t) => (
          <g key={t}>
            <path
              d={"M10," + (12 + t * 46.5) + "h670"}
              stroke="var(--line)"
              strokeDasharray="3 4"
            />
            <text x="765" y={16 + t * 46.5} textAnchor="end">
              {num(high + padding - (t * range) / 4)}
            </text>
          </g>
        ))}
        {Array.from(
          new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((points.length - 1) * f))),
        ).map((j) => (
          <text
            key={j}
            x={x(j)}
            y="222"
            textAnchor={j === 0 ? "start" : j === points.length - 1 ? "end" : "middle"}
          >
            {label(points[j].at)}
          </text>
        ))}
        <path d={slow} stroke="var(--gold)" strokeWidth="1.5" strokeDasharray="5 4" fill="none" />
        <path d={fast} stroke="var(--green)" strokeWidth="1.6" fill="none" />
        <path d={close} stroke="var(--blue)" strokeWidth="2.3" fill="none" />
        <path d={"M" + x(i) + ",12v186"} stroke="var(--muted)" strokeDasharray="3 4" />
        <circle cx={x(i)} cy={y(p.close)} r={4.5} fill="var(--blue)" />
        {fills.map((f) => {
          const at = points.findIndex((t) => t.at === f.at);
          return at < 0 ? null : (
            <circle
              key={f.at}
              cx={x(at)}
              cy={y(f.priceSek)}
              r="5"
              stroke="var(--bg)"
              fill={f.side === "buy" ? "var(--green)" : "var(--red)"}
            />
          );
        })}
      </svg>
    </div>
  );
}

function Calculator({ entry, asOf }: { entry: number; asOf: string }) {
  const [values, set] = useState(["10000", "2", "4", "1", "5"]);
  const [budget, down, up, fee, bps] = values.map((v) =>
    v.trim() === "" ? NaN : Number(v.replace(",", ".")),
  );
  const plan = scenario(entry, budget, down, up, fee, bps);
  return (
    <section className="panel apanel calc">
      <div className="atitle">
        <h2>Räkna på en affär</h2>
        <button title="Återställ kalkyl" onClick={() => set(["10000", "2", "4", "1", "5"])}>
          <RotateCcw />
        </button>
      </div>
      <p>
        Fristående räkneexempel vid {kr(entry)} · {asOf}
      </p>
      <div className="afields">
        {["Budget, kr", "Fall, %", "Uppgång, %", "Avgift, kr", "Påslag, bp"].map((s, i) => (
          <label key={s}>
            {s}
            <input
              inputMode="decimal"
              maxLength={10}
              value={values[i]}
              onChange={(e) => set(values.map((v, j) => (j === i ? e.target.value : v)))}
            />
          </label>
        ))}
      </div>
      {plan ? (
        <>
          <div className="counter">
            <div>
              <small>{plan.qty} aktier</small>
              <b>{kr(plan.paid)}</b>
            </div>
            <div>
              <small>Nollresultat vid</small>
              <b>{kr(plan.breakEven)}</b>
            </div>
          </div>
          <dl>
            <dt>Fall till {num(plan.lower)}</dt>
            <dd className="loss">{kr(plan.loss)}</dd>
            <dt>Oförändrad kurs</dt>
            <dd className={tone(plan.flat)}>{kr(plan.flat)}</dd>
            <dt>Uppgång till {num(plan.upper)}</dt>
            <dd className={tone(plan.gain)}>{kr(plan.gain)}</dd>
          </dl>
        </>
      ) : (
        <p className="warn">
          Kontrollera beloppen. Budgeten måste räcka till minst en aktie inklusive avgift.
        </p>
      )}
      <small>
        Avgift och påslag räknas vid både köp och sälj. 5 bp är 0,05 %. Fallen är exempel, inga
        stopporder.
      </small>
    </section>
  );
}

function Outcome({ r }: { r: Desk }) {
  const p = r.paper;
  if (!r.input) return null;
  return (
    <section className="panel apanel outcome">
      <div className="atitle">
        <h2>{r.from ? "Historiskt prov" : "Pass med BankID"}</h2>
        <span className="atime">{states[r.state]}</span>
      </div>
      {r.from && (
        <p>
          {date(r.from)} · {hhmm(r.from)}–{hhmm(r.until)} · {r.observations} av {r.input.minutes}{" "}
          minuter{r.prelude != null ? " · " + r.prelude + " av 21 minuter före provet" : ""}
        </p>
      )}
      {r.complete === false && (
        <p className="warn">
          Resultatet är dolt.{" "}
          {r.missing?.length
            ? "Staplar saknas kl. " +
              r.missing.slice(0, 8).map(hhmm).join(", ") +
              (r.missing.length > 8 ? " och " + (r.missing.length - 8) + " till." : ".")
            : "Serien har luckor. Under auktionen kan det gå flera minuter utan avslut."}
        </p>
      )}
      {r.state === "unresolved" && (
        <p className="warn">
          Ingen bekräftelse efter 45 minuter. Kontrollera att det separata Chrome-fönstret är stängt
          innan du börjar om.
        </p>
      )}
      {r.rejected && (
        <p className="warn">Uppgifterna gick inte att verifiera. Kurs och resultat är dolda.</p>
      )}
      {r.state === "error" && (
        <p className="warn">
          Inloggning eller hämtning avbröts. Kontrollera Chrome och anslutningen före ett nytt
          försök.
        </p>
      )}
      {r.quote && (
        <>
          <div className="measures">
            <Piece label="Senaste avslut" value={kr(r.quote.last)} detail={stamp(r.quote.at)} />
            <Piece label="Volymvägt pris" value={num(r.quote.vwap)} />
            <Piece label="RSI 14" value={num(r.quote.rsi14, 1)} />
            <Piece label="ATR 14" value={num(r.quote.atr14)} />
          </div>
          <p>
            Hämtat {stamp(r.quote.retrieved)}. {r.quote.bars ?? "–"} minutstaplar ·{" "}
            {r.quote.gapCount ?? "–"} luckor · SMA 5 {num(r.quote.sma5)} · SMA 20{" "}
            {num(r.quote.sma20)}. Sista stapeln kan vara pågående.
          </p>
        </>
      )}
      {p && (
        <>
          <div className="measures">
            <Piece label="Fiktivt värde" value={kr(p.equitySek)} />
            <Piece label="Resultat" sign={p.pnlSek} value={kr(p.pnlSek)} />
            <Piece label="Kassa" value={kr(p.cashSek)} />
            <Piece label="Öppet antal" value={String(p.quantity)} />
          </div>
          {p.fills.length ? (
            <table>
              <thead>
                <tr>
                  <th>Tid</th>
                  <th>Sida</th>
                  <th>Antal</th>
                  <th>Pris</th>
                  <th>Avgift</th>
                </tr>
              </thead>
              <tbody>
                {p.fills.map((f) => (
                  <tr key={f.at}>
                    <td>{time(f.at, true)}</td>
                    <td>{f.side === "buy" ? "Köp" : "Sälj"}</td>
                    <td>{f.quantity}</td>
                    <td>{num(f.priceSek)}</td>
                    <td>{kr(f.feeSek)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>Inga simulerade avslut under perioden.</p>
          )}
          <small>
            {p.stopped ? "Riskgränsen stoppade provet. " : ""}
            {p.quantity
              ? "Öppen position värderad vid sista observationen. Säljkostnaden återstår. "
              : ""}
            {p.markedAt ? "Värderat " + stamp(p.markedAt) + ". " : ""}Ingen hänsyn till orderdjup.
          </small>
        </>
      )}
    </section>
  );
}

export default function Active({
  book,
  go,
  active,
  revision,
  report,
}: {
  book: string;
  go: Go;
  active: boolean;
  revision: number;
  report: (b: boolean) => void;
}) {
  const [market, load] = useState<Market>(),
    [result, save] = useState<Desk>({ state: "idle", linked: false });
  const [now, tick] = useState(Date.now()),
    [period, range] = useState(30),
    [amount, capital] = useState(10000),
    [auction, include] = useState(false);
  const [history, show] = useState(false),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [lost, offline] = useState(false);
  const lock = useRef(false);
  const stopQueued = useRef(false);
  const stock = market?.rows.find((s) => s.book === book);
  const other = result.input && market?.rows.find((s) => s.book === result.input?.book);
  const same = result.input?.book === book;
  const daily = useMemo(
    () =>
      market && stock?.prices ? dailyStudy(stock.prices.values, market.dates, market.basket) : null,
    [market, stock],
  );
  const preview = result.state === "preview" && !!result.token,
    running = !!result.running;
  const blocked = busy || !result.linked || running || lost;
  const minutes = history && same && result.series;
  const points = minutes || daily?.series;
  const quote = same ? result.quote : undefined;
  async function request(cmd: string, args: Record<string, unknown> = {}) {
    if (lock.current) {
      if (cmd === "stop") stopQueued.current = true;
      return;
    }
    lock.current = true;
    if (cmd !== "view") wait(true);
    try {
      const next = await call<Desk>("active/" + cmd, args);
      save(next);
      fail("");
      offline(false);
      report(!!next.running);
      if (cmd !== "view") show(!!next.series);
    } catch (e) {
      if (cmd === "start" || cmd === "stop" || cmd === "view") offline(true);
      fail(String(e));
    } finally {
      lock.current = false;
      wait(false);
      if (stopQueued.current) {
        stopQueued.current = false;
        if (cmd !== "stop") void request("stop");
      }
    }
  }
  useEffect(() => {
    if (!active) return;
    let stale = false;
    getData(12)
      .then((r) => {
        if (!stale) load(r.market);
      })
      .catch((e) => {
        if (!stale) fail(String(e));
      });
    request("view");
    return () => {
      stale = true;
    };
  }, [revision, active]);
  useEffect(() => {
    if (!active && !running) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active, running]);
  useEffect(() => {
    if (!running || lost) return;
    const timer = setInterval(() => request("view"), 2500);
    return () => clearInterval(timer);
  }, [running, lost]);
  useEffect(() => {
    if (preview && result.expires && now >= result.expires) request("view");
  }, [preview, result.expires, now]);
  const s = stock;
  if (!s) return active ? <p className="opening">{error || "Läser lokala kurser…"}</p> : null;
  const bar = minutes ? minutes.at(-1) : undefined;
  const entry = bar?.close ?? quote?.last ?? daily?.last ?? s.card?.last;
  const priceAt = bar
    ? "Minutstapel " + date(bar.at) + " · " + hhmm(bar.at)
    : quote
      ? "Avslut " + stamp(quote.at)
      : date(daily?.asOf ?? s.card?.quoteAt);
  const label = result.input?.mode === "paper" ? "Fiktiv handel" : "Läsprov";
  const run = (cmd: string) =>
    request(cmd, {
      book,
      minutes: period,
      mode: "paper",
      capitalSek: amount,
    });
  const d = daily;
  const excerpt = [
    "Seeberg Terminal · " +
      s.name +
      " (" +
      s.id +
      ") · XSTO · SEK. Underlag för granskning, ingen prognos.",
    d
      ? "Sparade dagskurser via Avanza MCP t.o.m. " +
        d.asOf +
        ". Stängning " +
        kr(d.last) +
        ". 5 handelsdagar " +
        pct(d.pct5) +
        ", 20 handelsdagar " +
        pct(d.pct20) +
        ", relativt tiobolagskorgen " +
        delta(d.relative20) +
        " över 20 dagar. Daglig standardavvikelse " +
        num(d.volatility) +
        " %. Ingen separat utdelning."
      : "",
    d?.history
      ? "Följande fem handelsdagar i " +
        d.history.size +
        " historiska, separata perioder med samma relation mellan SMA 5 och SMA 20. " +
        d.history.positive +
        " positiva, median " +
        pct(d.history.median) +
        ", sämst " +
        pct(d.history.worst) +
        ". Urval från upp till ett års data, utan kostnader."
      : "",
    quote
      ? "Avanza MCP · BankID · sparad observation " +
        new Date(quote.at).toISOString() +
        " · " +
        kr(quote.last) +
        " · aldrig ett besked om realtid nu."
      : "",
    same && result.from && result.complete && result.paper
      ? "Historisk simulering SMA 5/20, " +
        new Date(result.from).toISOString() +
        " till " +
        new Date(result.until!).toISOString() +
        ". Fiktiv kassa " +
        kr(result.paper.capitalSek) +
        ", " +
        result.paper.fills.length +
        " avslut, resultat " +
        kr(result.paper.pnlSek) +
        ", öppet antal " +
        result.paper.quantity +
        ". 10 bp avgift, minst 1 kr, 5 bp påslag per sida. Ingen hänsyn till orderdjup."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  const historyReady = same && !!result.series;
  return (
    <main className="active-desk" hidden={!active}>
      <div className="active-top">
        <Activity />
        <h1>Aktiv handel</h1>
        <select
          aria-label="Aktivt bolag"
          value={book}
          onChange={(e) => go("focus", e.target.value)}
        >
          {market?.rows.map((r) => (
            <option key={r.book} value={r.book}>
              {r.name}
            </option>
          ))}
        </select>
        <span className="ticker">{s.id}</span>
        <div className="push" />
        <button className="outline" onClick={() => go("idea", book, excerpt)}>
          <NotebookPen />
          Ny idé
        </button>
        <button className="primary" onClick={() => go("analyse", book, excerpt, "intraday")}>
          <Sparkles />
          Granska i AI-chatten
        </button>
      </div>
      <div className="agrid">
        <div className="acol">
          <section className="panel apanel pricebox">
            <div className="atitle">
              <div>
                <small>
                  {minutes
                    ? "Historiska minutkurser · " + date(result.from)
                    : "Sparad stängning · " + date(d?.asOf)}
                </small>
                <div className="anumber">
                  <b>{kr(minutes ? minutes.at(-1)?.close : d?.last)}</b>
                  {d && !minutes && <span className={tone(d.pct5)}>{pct(d.pct5)} · 5 dagar</span>}
                </div>
              </div>
              <div className="aswitch">
                <button aria-pressed={!minutes} onClick={() => show(false)}>
                  Dagar
                </button>
                <button
                  disabled={!historyReady}
                  title="Kör ett historiskt prov före auktion"
                  aria-pressed={!!minutes}
                  onClick={() => show(true)}
                >
                  Minuter
                </button>
              </div>
            </div>
            {points && points.length >= 2 ? (
              <Curve
                key={s.book + (minutes ? "minutes" : "daily")}
                points={points}
                minutes={!!minutes}
                fills={minutes ? (result.paper?.fills ?? []) : []}
              />
            ) : (
              <div className="empty-chart">
                <BookOpen />
                <p>
                  Hämta dagskurser i Bevakning eller kör ett historiskt prov för att se minuter.
                </p>
                <button className="outline" onClick={() => go("watch", book)}>
                  Bevakning <ChevronRight />
                </button>
              </div>
            )}
          </section>
          {same && !preview && <Outcome r={result} />}
          <section className="panel apanel">
            <div className="atitle">
              <h2>Dagsanalys</h2>
              <small>{d ? date(market?.dates[0]) + " – " + date(d.asOf) : "Serien saknas"}</small>
            </div>
            {d ? (
              <>
                <div className="measures">
                  <Piece label="20 handelsdagar" value={pct(d.pct20)} sign={d.pct20} />
                  <Piece
                    label="Mot korgen · 20 d"
                    value={delta(d.relative20)}
                    sign={d.relative20}
                  />
                  <Piece label="Från toppen · 20 d" value={pct(d.fromPeak)} sign={d.fromPeak} />
                  <Piece
                    label="Daglig spridning"
                    value={d.volatility === null ? "–" : num(d.volatility) + " %"}
                  />
                </div>
                <div className="acomment">
                  <div>
                    <small>Trend · stängningar</small>
                    <h3>
                      {d.slow === null || d.fast === null
                        ? "För kort serie"
                        : d.fast > d.slow
                          ? "SMA 5 över SMA 20"
                          : d.fast === d.slow
                            ? "Samma medelvärde"
                            : "SMA 5 under SMA 20"}
                    </h3>
                    <p>
                      {num(d.fast)} respektive {num(d.slow)} kr. Intervallet över 20 stängningar är{" "}
                      {num(d.trough)}–{num(d.peak)} kr.
                    </p>
                  </div>
                  <div>
                    <small>Fem dagar efter liknande lägen</small>
                    {d.history ? (
                      <>
                        <h3>
                          {d.history.positive} av {d.history.size} perioder steg
                        </h3>
                        <p>
                          Median {pct(d.history.median)} · sämst {pct(d.history.worst)}. Före
                          kostnader.
                        </p>
                      </>
                    ) : (
                      <p>{d.size} jämförbara perioder. Minst tio krävs för en sammanställning.</p>
                    )}
                  </div>
                </div>
                <details>
                  <summary>Så räknas jämförelsen</summary>
                  <p>
                    Fem handelsdagar i taget efter de första 20 stängningarna. Bara perioder med
                    samma utgångsläge för SMA 5 mot SMA 20 räknas. Lika räknas ihop med under.
                    Korgen startar med samma vikt i tio bolag. Daglig spridning är
                    standardavvikelsen för 20 dagsförändringar. Små urval, inga prognoser.
                  </p>
                </details>
              </>
            ) : (
              <p>För en dagsanalys krävs sparad historik från Avanza MCP.</p>
            )}
          </section>
        </div>
        <div className="acol">
          <section className="panel apanel acontrol">
            <div className="atitle">
              <h2>
                <Landmark /> Avanza MCP
              </h2>
              <small className={result.linked && !lost ? "gain" : "warn"}>
                {lost ? "Okänd status" : result.linked ? "Konfigurerad" : "Saknas"}
              </small>
            </div>
            {error && (
              <div role="status" className="warn">
                <TriangleAlert />
                {error}
              </div>
            )}
            {lost ? (
              <>
                <p>Kontrollera status före nästa åtgärd. Ingen automatisk omstart.</p>
                <button className="outline" onClick={() => request("view")}>
                  Läs status igen
                </button>
              </>
            ) : running || preview ? (
              <div className="asession">
                <strong>
                  {states[result.state]} · {other?.name}
                </strong>
                <p>
                  {label} · {result.input?.minutes} min{" "}
                  {result.input?.capitalSek && "· " + kr(result.input.capitalSek)}
                </p>
                {!same && other && (
                  <button className="outline" onClick={() => go("focus", other.book)}>
                    Visa {other.name}
                  </button>
                )}
                <p>För nya pass, öppna aktien i Min Avanza.</p>
                <button className="outline" disabled={busy} onClick={() => request("stop")}>
                  <Square />
                  {preview ? "Avbryt" : "Stoppa pass"}
                </button>
              </div>
            ) : (
              <>
                <button className="outline" disabled={busy} onClick={() => go("current", book)}>
                  Följ i Min Avanza <ArrowRight />
                </button>
                <small>Använd samma BankID-session för dagsgraf och automatiska övningspass.</small>
                <label>
                  Historiskt prov
                  <select
                    disabled={busy}
                    value={Number(auction)}
                    onChange={(e) => include(e.target.value === "1")}
                  >
                    <option value="0">Före stängningsauktion</option>
                    <option value="1">Senaste minuter inkl. auktion</option>
                  </select>
                </label>
                <div className="afields">
                  <label>
                    Period
                    <select disabled={busy} value={period} onChange={(e) => range(+e.target.value)}>
                      {[2, 10, 30].map((m) => (
                        <option key={m} value={m}>
                          {m} min
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Fiktiv kassa
                    <select
                      value={amount}
                      disabled={busy}
                      onChange={(e) => capital(+e.target.value)}
                    >
                      {[1000, 10000, 50000, 100000].map((n) => (
                        <option key={n} value={n}>
                          {num(n, 0)} kr
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p>
                  {auction
                    ? "Historiskt MCP-prov. Luckor vid auktionen kan göra resultatet ofullständigt."
                    : "Sista avslutade minuterna fram till senast fem minuter före stängning. Publika data."}
                </p>
                <button
                  className="primary runbutton"
                  disabled={blocked}
                  onClick={() => run(auction ? "replay" : "continuous")}
                >
                  {busy ? "Kontrollerar…" : "Kör historiskt prov"}
                  <ArrowRight />
                </button>
                {!result.linked && (
                  <button className="outline" onClick={() => go("connect", book)}>
                    Kontrollera anslutning
                  </button>
                )}
              </>
            )}
            <small>
              <ShieldCheck /> Endast simulering. Inga bankorder.
            </small>
            <details>
              <summary>Regler och antaganden</summary>
              <p>
                Minutmedelvärden för 5 och 20 staplar. Historiska korsningar ger tidigast avslut vid
                nästa öppning. BankID-provet använder senast verifierade avslut och hämtar normalt
                en ny kursbild per minut. Högst 25 % av startkapitalet, 10 bp courtage (minst 1 kr)
                och 5 bp påslag per sida. Högst tio avslut. Förlustregeln på 1 % är ingen garanti.
                Stäng inte appen under passet.
              </p>
            </details>
          </section>
          {entry != null && <Calculator entry={entry} asOf={priceAt} />}
          <p className="anote">
            <Clock3 /> Alla tider visas i Stockholmstid.
          </p>
        </div>
      </div>
    </main>
  );
}
