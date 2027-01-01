import { useState, useEffect, useRef, useCallback, memo } from "react";
import { Pause, Play, SkipBack, SkipForward, RotateCcw, ListFilter, Settings2 } from "lucide-react";
import {
  Bar,
  Feedback,
  Head,
  Warning,
  budget,
  value,
  stamp,
  Link,
  Metric,
  useRead,
} from "./insights";
import { CostControls, standard, type Costs, assumptions } from "./execution";
import { time, tone, date, num, type Go } from "./data";
import "./playback.css";
import { ReplaySummary, type LedgerSummary } from "./replay-summary";

type Initial = { run: number; day: string; rule: string };
type Day = Initial & {
  frames: number;
  steps: number;
  first: number;
  last: number;
  ended: boolean;
  archive: boolean;
  cut: number | null;
};
type Plan = Initial &
  Costs & {
    mode: "strict" | "exercise";
    stress: string;
    size: number;
    capital: number;
    afterLock: boolean;
  };
type Fill = {
  book: string;
  ticker: string;
  price: number;
  side: string;
  qty: number;
  at: number;
  signalAt: number;
  delayMs: number;
  fee: number;
  spread: number;
  slippage: number;
  result?: number;
  lastTrade?: number;
};
type Tick = {
  at: number;
  gap: boolean;
  cash: number;
  net: number;
  fetched: number;
  note?: string;
  stress?: string;
  pending?: string;
  position?: { ticker: string; qty: number; markedAt: number };
  fill?: Fill;
  declined?: { signalAt: number; reason: string };
  signal?: {
    at: number;
    book: string;
    ticker: string;
    same: number;
    distinct: number;
    age: number | null;
    bid?: number;
    ask?: number;
    roundTrip: number | null;
    reason: string;
    queued: boolean;
  };
  reports: {
    from: number;
    to: number;
    signal: number;
    book: string;
    ticker: string;
    move: number;
  }[];
};
type Recording = {
  plan: Plan;
  frames: Tick[];
  ledgers: LedgerSummary[];
  lockedRule: string;
  cut: number;
  archive: boolean;
  close: number;
};
const stressNames: Record<string, string> = {
  recorded: "Sparade observationer",
  gap: "Datalucka i två minuter",
  halt: "Handelsstopp i tre minuter",
  shock: "Ett prisfall på 5 %",
};
const key = (r: Initial) => r.run + "/" + r.day;
const speeds = [1, 10, 100];
function Tape({ plan, go }: { plan: Plan; go: Go }) {
  const { data, error, refresh } = useRead<Recording>("replay", plan, 0);
  const frames = data?.frames ?? [];
  const [offset, set] = useState(0),
    [speed, rate] = useState(100),
    [playing, start] = useState(false);
  const elapsed = useRef(offset);
  const first = frames[0]?.at ?? 0,
    last = frames.at(-1)?.at ?? 0;
  const length = last - first;
  const seek = useCallback(
    (v: number) => {
      elapsed.current = Math.max(0, Math.min(v, length));
      set(elapsed.current);
    },
    [length],
  );
  const jump = useCallback(
    (at: number) => {
      start(false);
      seek(at - first);
    },
    [seek, first],
  );
  const goTo = (i: number) => {
    start(false);
    seek(frames[i].at - first);
  };
  useEffect(() => {
    if (!playing || !length) return;
    const began = window.performance.now(),
      base = elapsed.current;
    const handle = window.setInterval(() => {
      const moment = base + (window.performance.now() - began) * speed;
      seek(moment);
      if (moment >= length) start(false);
    }, 100);
    return () => window.clearInterval(handle);
  }, [playing, speed, length]);
  if (!data) return <Feedback error={error} retry={refresh} />;
  let index = 0;
  while (index + 1 < frames.length && frames[index + 1].at <= first + offset) index++;
  const point = frames[index],
    next = frames[index + 1];
  const action = (n: number) => {
    if (n >= 0 && n < frames.length) goTo(n);
  };
  return (
    <>
      <section className="i-card i-player">
        <div className="i-transport">
          <div className="i-actions">
            <button title="Till början" aria-label="Till början" onClick={() => goTo(0)}>
              <RotateCcw />
            </button>
            <button
              disabled={!index}
              aria-label="Föregående observation"
              onClick={() => action(index - 1)}
            >
              <SkipBack />
            </button>
            <button
              className="primary"
              aria-label={playing ? "Pausa återspelning" : "Spela upp"}
              disabled={!length}
              onClick={() => {
                if (offset >= length) seek(0);
                start(!playing);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <button
              disabled={!next}
              aria-label="Nästa observation"
              onClick={() => action(index + 1)}
            >
              <SkipForward />
            </button>
          </div>
          <div className="i-playtime">
            <strong>{time(first + offset, true)}</strong>
            <small>
              {" "}
              / {time(last, true)} · {index + 1} av {frames.length}
            </small>
          </div>
          <div className="i-switch">
            {speeds.map((x) => (
              <button key={x} aria-pressed={x === speed} onClick={() => rate(x)}>
                {x}×
              </button>
            ))}
          </div>
          <button className="outline" disabled={!next} onClick={() => goTo(frames.length - 1)}>
            Till slutet
          </button>
        </div>
        <div className="i-track">
          <input
            aria-label="Spola i handelsdagen"
            type="range"
            min={0}
            max={length}
            step={1}
            value={offset}
            onChange={(e) => {
              start(false);
              seek(+e.target.value);
            }}
          />
          <Marks frames={frames} index={index} first={first} length={length} />
        </div>
        <div className="i-line">
          <small>
            {time(first, true)} · {data.archive ? "Arkiv" : "Inspelat prov"}
          </small>
          <small>
            {!plan.afterLock && data.archive
              ? "Även urvalsperioden ingår"
              : plan.rule === data.lockedRule
                ? "Låst regel"
                : "Vald i efterhand"}{" "}
            · {plan.rule}
          </small>
          <small>
            {!next
              ? "Slut på inspelningen"
              : point.at >= data.close
                ? "Endast uppföljning"
                : "Nästa mätning " + time(next.at, true)}
          </small>
        </div>
      </section>
      <Ledger
        frames={frames}
        index={index}
        plan={plan}
        go={go}
        jump={jump}
        summary={next ? undefined : data.ledgers}
      />
    </>
  );
}

const Marks = memo(function Marks({
  frames,
  index,
  first,
  length,
}: {
  frames: Tick[];
  index: number;
  first: number;
  length: number;
}) {
  return (
    <>
      {frames
        .slice(0, index + 1)
        .filter((f) => f.signal || f.fill || f.gap)
        .map((f) => (
          <i
            key={f.at}
            data-kind={f.fill?.side ?? (f.gap ? "gap" : "decision")}
            style={{ left: (100 * (f.at - first)) / (length || 1) + "%" }}
          />
        ))}
    </>
  );
});

// Only the clock needs sub-second renders. The ledger can only change when
// a new observation is reached. Derive every row from that visible prefix.
const Ledger = memo(function Ledger({
  frames,
  summary,
  index,
  plan,
  go,
  jump,
}: {
  frames: Tick[];
  summary?: LedgerSummary[];
  index: number;
  plan: Plan;
  go: Go;
  jump: (at: number) => void;
}) {
  const [filter, limit] = useState("all");
  const point = frames[index],
    visible = frames.slice(0, index + 1).reverse();
  const signals = visible.flatMap((f) => (f.signal ? [f.signal] : [])),
    fills = visible.flatMap((f) => (f.fill ? [f.fill] : []));
  const paid = fills.reduce((s, f) => s + f.fee, 0),
    slip = fills.reduce((s, f) => s + f.slippage, 0);
  const outcomes = new Map(
    visible.flatMap((f) =>
      f.reports.map((r) => [r.signal, { ...r, received: f.fetched }] as const),
    ),
  );
  const lastSignal = signals[0];
  const full = plan.mode === "exercise";
  const logs = visible.filter((f) =>
    filter === "signals"
      ? !!f.signal
      : filter === "fills"
        ? !!f.fill
        : filter === "gaps"
          ? f.gap || f.stress
          : !!(f.signal || f.gap || f.stress || f.note || f.fill || f.reports.length),
  );
  const bought = new Set(fills.filter((f) => f.side === "buy").map((f) => f.signalAt));
  const declined = new Map(
    visible.flatMap((f) => (f.declined ? [[f.declined.signalAt, f.declined.reason] as const] : [])),
  );
  const missed = signals.flatMap((signal) => {
    const mark = outcomes.get(signal.at);
    if (!mark || bought.has(signal.at)) return [];
    return [{ signal, mark, reason: declined.get(signal.at) ?? signal.reason }];
  });
  const positive = missed.filter((r) => r.mark.move > 0).length;
  const negative = missed.filter((r) => r.mark.move < 0).length;
  return (
    <>
      {full ? (
        <Warning>
          Övning med obekräftade listpriser. Pris och volym vid ett verkligt köp är okända.
          {!summary && plan.stress === "recorded" && " Välj Till slutet för att jämföra kostnader."}
        </Warning>
      ) : (
        <p className="i-note">
          Strikt läge. Publika listor saknar bekräftad realtid och budtid. Du kan granska val och
          senare avslut här.{" "}
          <Link onClick={() => go("practice", "")}>Öva med verifierade kurser</Link>
        </p>
      )}
      <div className="i-metrics">
        <Metric
          name={full ? "Tillgänglig kassa" : "Fiktivt startkapital"}
          amount={budget(point.cash)}
          meta={
            point.position
              ? point.position.qty + " " + point.position.ticker
              : point.pending
                ? "Väntar på " + point.pending
                : "Inga öppna positioner"
          }
        />
        <Metric
          name={point.position ? "Preliminärt netto" : "Simulerat netto"}
          amount={full ? budget(point.net) : "–"}
          style={tone(point.net)}
          meta={full ? fills.length + " köp och sälj" : "Inga verifierade affärer"}
        />
        <Metric
          name="Mätbara val"
          amount={outcomes.size + " / " + signals.length}
          meta="Två senare avslut"
        />
        <Metric
          name="Utan simulerat köp"
          amount={missed.length}
          meta={
            missed.length ? (
              <button className="i-link" onClick={() => limit("missed")}>
                {positive} upp · {negative} ned · Visa
              </button>
            ) : (
              "Bland mätbara val"
            )
          }
        />
      </div>
      {full && summary && <ReplaySummary rows={summary} jump={jump} />}
      <div className="i-columns">
        <section className="i-card">
          <Head title="Beslut och utfall">
            <div className="i-actions">
              <ListFilter />
              <select
                aria-label="Filtrera uppspelning"
                value={filter}
                onChange={(e) => limit(e.target.value)}
              >
                <option value="all">Alla händelser</option>
                <option value="signals">Aktieval</option>
                <option value="missed">Utan simulerat köp</option>
                <option value="fills">Köp och sälj</option>
                <option value="gaps">Luckor och stresstest</option>
              </select>
            </div>
          </Head>
          <div className="i-replay-log">
            {filter === "missed" ? (
              <>
                <small className="i-foot">
                  {positive} upp · {negative} ned · {missed.length - positive - negative}{" "}
                  oförändrade. Kursrörelse mellan två senare avslut. Varken pris för ett möjligt köp
                  eller utebliven vinst går att fastställa.
                </small>
                {missed.map(({ signal: s, mark: r, reason }) => (
                  <div key={s.at} className="i-logitem">
                    <button
                      onClick={() => {
                        limit("signals");
                        jump(s.at);
                      }}
                      title="Gå till beslutet"
                    >
                      {time(s.at, true)}
                    </button>
                    <div>
                      <span>
                        <b>{s.ticker}</b> ·{" "}
                        <b className={tone(r.move)}>{value(r.move, " punkter", 1)}</b>
                      </span>
                      <span>{reason}</span>
                      <small>
                        Avslut {time(r.from, true)}–{time(r.to, true)} · mottaget{" "}
                        {time(r.received, true)}
                      </small>
                    </div>
                  </div>
                ))}
                {!missed.length && (
                  <p className="i-foot">Inga mätbara val utan köp vid den här tidpunkten.</p>
                )}
              </>
            ) : (
              <>
                {logs.slice(0, 100).map((f) => (
                  <div key={f.at} className="i-logitem">
                    <button onClick={() => jump(f.at)} title="Visa tidpunkt">
                      {time(f.at, true)}
                    </button>
                    <div>
                      {f.gap && (
                        <small className="warn">Mer än 90 sekunder sedan förra mätningen</small>
                      )}
                      {f.stress && (
                        <small className="warn">Konstruerat · {stressNames[f.stress]}</small>
                      )}
                      {f.fill && (
                        <b className="i-tag">
                          {f.fill.side === "buy" ? "Köp" : "Sälj"} {f.fill.qty} {f.fill.ticker} à{" "}
                          {budget(f.fill.price)}
                          {f.fill.result != null && " · netto " + budget(f.fill.result)}
                        </b>
                      )}
                      {f.note && <span>{f.note}</span>}
                      {f.fill && (
                        <small>
                          Avgift {budget(f.fill.fee)} · glidning {budget(f.fill.slippage)} · väntan{" "}
                          {Math.round(f.fill.delayMs / 1000)} s
                          {f.fill.lastTrade != null &&
                            " · Senaste avslut " +
                              time(f.fill.lastTrade, true) +
                              (f.fill.lastTrade <= f.fill.signalAt
                                ? " (inte senare än signalen)"
                                : "")}
                        </small>
                      )}
                      {f.signal && (
                        <span>
                          <b>{f.signal.ticker}</b> · {f.signal.reason}
                        </span>
                      )}
                      {f.reports.map((r) => (
                        <span key={r.signal}>
                          {r.ticker} · val {time(r.signal, true)} ·{" "}
                          <b className={tone(r.move)}>{value(r.move, " punkter", 1)}</b>
                          <small>
                            Avslut {time(r.from, true)}–{time(r.to, true)} · mottaget{" "}
                            {time(f.fetched, true)}
                          </small>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
                {!logs.length && (
                  <p className="i-foot">
                    Inga händelser här ännu. Starta uppspelningen eller välj en annan tid.
                  </p>
                )}
                {logs.length > 100 && (
                  <small className="i-foot">
                    Visar de 100 senaste. Spola bakåt för tidigare händelser.
                  </small>
                )}
              </>
            )}
          </div>
        </section>
        <div className="i-stack">
          <section className="i-card">
            <Head title="Senaste aktieval">
              {lastSignal && <small>{time(lastSignal.at, true)}</small>}
            </Head>
            {lastSignal ? (
              <div className="i-content">
                <div className="i-line">
                  <b>{lastSignal.ticker}</b>
                  <small>Id {lastSignal.book}</small>
                </div>
                <p>
                  {num(lastSignal.same, 0)} av 10 000 regler valde samma aktie. Totalt{" "}
                  {lastSignal.distinct} olika aktier.
                </p>
                <dl className="i-key">
                  <div>
                    <dt>Köpbud / säljbud</dt>
                    <dd>
                      {num(lastSignal.bid)} / {num(lastSignal.ask)}
                    </dd>
                  </div>
                  <div>
                    <dt>Avslutets ålder</dt>
                    <dd>
                      {lastSignal.age != null ? Math.floor(lastSignal.age / 1000) + " s" : "–"}
                    </dd>
                  </div>
                  <div>
                    <dt>Direkt tur och retur</dt>
                    <dd>{budget(lastSignal.roundTrip)}</dd>
                  </div>
                </dl>
                <small>
                  Kostnad vid köp och omedelbar försäljning, för helt antal inom budget. Aktiens
                  likviditet kan ha ändrats.
                </small>
                <Link onClick={() => go("deep", lastSignal.book)}>Bolaget i dag</Link>
              </div>
            ) : (
              <p className="i-foot">Väntar på första beslutet i inspelningen.</p>
            )}
          </section>
          {full && (
            <section className="i-card">
              <Head title="Kostnader hittills" />
              <dl className="i-key">
                <div>
                  <dt>Courtage</dt>
                  <dd>{budget(paid)}</dd>
                </div>
                <div>
                  <dt>Prisglidning</dt>
                  <dd>{budget(slip)}</dd>
                </div>
              </dl>
              <small className="i-foot">
                Spreaden ingår i priserna.{" "}
                {point.position
                  ? "Senaste värdering " + stamp(point.position.markedAt) + ". Positionen är öppen."
                  : ""}
              </small>
            </section>
          )}
        </div>
      </div>
      <details className="i-guide">
        <summary>Så räknas uppspelningen</summary>
        <p>
          Ett val får köpa tidigast vid en senare observation. Prisparet måste gå att läsa, spread
          högst 0,30 %, omsättning minst en miljon, positiv dag upp till 5 %, pris minst 5 kr. Ett
          köp förfaller efter 150 sekunder.
        </p>
        <p>
          En position i taget. Säljsignal efter tre minuter, vid 1,5 % förlust i positionen, vid 1 %
          förlust i kassan eller nära stängning. Saknas en senare användbar kurs kan positionen vara
          kvar. Full kostnad och årstakt kan inte bedömas med ett kort prov.
        </p>
        <p>
          Stresstest ändrar bara övningskassan. Luckan börjar efter första godkända signal, stopp
          och prisfall efter första köp. Uppmätta avslut avser alltid originalet. Saknas en
          utlösande händelse ändras inget.
        </p>
        <p>
          {assumptions(plan)}. Försäljning räknas vid första godkända mätning efter eventuell extra
          väntan. Marknadslistan ger ingen information om köplats eller tillgänglig volym.
        </p>
      </details>
    </>
  );
});

function Studio({ days, initial, go }: { days: Day[]; initial?: Initial; go: Go }) {
  const first = (initial && days.find((d) => key(d) === key(initial))) ?? days[0];
  const [day, pick] = useState(first),
    [rule, change] = useState(initial?.rule ?? first.rule);
  const [costs, adjust] = useState<Costs>(standard);
  const [mode, select] = useState<Plan["mode"]>("strict"),
    [stress, test] = useState("recorded");
  const [capital, set] = useState(1000),
    [size, limit] = useState(25),
    [after, lock] = useState(true);
  const valid =
    /^S?\d{1,5}$/.test(rule) &&
    Number(rule.replace("S", "")) >= 1 &&
    Number(rule.replace("S", "")) <= 10000;
  const formatted = "S" + rule.replace("S", "").padStart(5, "0");
  const afterLock = !!(after && day.cut && formatted === day.rule);
  const plan: Plan = {
    ...costs,
    mode,
    run: day.run,
    day: day.day,
    rule: formatted,
    capital,
    size,
    stress: mode === "exercise" ? stress : "recorded",
    afterLock,
  };
  return (
    <>
      <div className="i-filter i-plan">
        <label>
          Inspelad dag
          <select
            aria-label="Inspelad dag"
            value={key(day)}
            onChange={(e) => {
              const item = days.find((d) => key(d) === e.target.value)!;
              pick(item);
              change(item.rule);
              lock(true);
            }}
          >
            {days.map((d) => (
              <option key={key(d)} value={key(d)}>
                {date(d.day)} · {d.steps} val · {d.archive ? "arkiv" : "prov " + d.run}
              </option>
            ))}
          </select>
        </label>
        <label>
          Regel
          <input
            aria-label="Regel för återspelning"
            maxLength={6}
            value={rule}
            onChange={(e) => change(e.target.value.toUpperCase())}
          />
        </label>
        <div className="i-switch">
          <button aria-pressed={mode === "strict"} onClick={() => select("strict")}>
            Strikt
          </button>
          <button aria-pressed={mode === "exercise"} onClick={() => select("exercise")}>
            Övning
          </button>
        </div>
        {day.archive && formatted === day.rule && day.cut ? (
          <label className="i-flag">
            <input type="checkbox" checked={after} onChange={(e) => lock(e.target.checked)} />
            Bara efter låsning
          </label>
        ) : (
          formatted !== day.rule && (
            <button className="i-link" onClick={() => change(day.rule)}>
              Till {day.rule}
            </button>
          )
        )}
      </div>
      {mode === "exercise" && (
        <div className="i-card i-config">
          <div className="i-filter">
            <Settings2 />
            <label>
              Kassa
              <select
                aria-label="Kassa för återspelning"
                value={capital}
                onChange={(e) => set(+e.target.value)}
              >
                {[500, 1000, 10000].map((c) => (
                  <option key={c} value={c}>
                    {num(c, 0)} kr
                  </option>
                ))}
              </select>
            </label>
            <label>
              Max per köp
              <select value={size} onChange={(e) => limit(+e.target.value)}>
                {[10, 25, 50].map((n) => (
                  <option key={n} value={n}>
                    {n} %
                  </option>
                ))}
              </select>
            </label>
            <label>
              Stresstest
              <select aria-label="Stresstest" value={stress} onChange={(e) => test(e.target.value)}>
                {Object.entries(stressNames).map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <CostControls value={costs} change={adjust} />
        </div>
      )}
      {!valid ? (
        <Warning>Ange ett regel-id mellan S00001 och S10000.</Warning>
      ) : (
        <Tape key={JSON.stringify(plan)} plan={plan} go={go} />
      )}
    </>
  );
}
export default function Playback({
  initial,
  go,
  revision,
}: {
  initial?: Initial;
  go: Go;
  revision: number;
}) {
  const { data, error, refresh } = useRead<Day[]>("days", {}, revision);
  const days = data?.filter((d) => d.ended && d.frames) ?? [];
  return (
    <main className="insight i-replay">
      <Bar title="Återspelning" meta="Sparade handelsdagar · Fristående från det låsta provet" />
      {!data ? (
        <Feedback error={error} retry={refresh} />
      ) : !days.length ? (
        <section className="i-card i-first">
          <RotateCcw />
          <h3>Ingen avslutad dag ännu</h3>
          <p>
            Inspelningar öppnas tjugo minuter efter börsens stängning. Följ dagens insamling i
            laboratoriet.
          </p>
          <Link onClick={() => go("lab")}>Till laboratoriet</Link>
        </section>
      ) : (
        <Studio days={days} initial={initial} go={go} />
      )}
    </main>
  );
}
