import { useState, useEffect, useRef } from "react";
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FlaskConical,
  LockKeyhole,
  Pause,
  Play,
  Plus,
  Search,
  X,
  Square,
} from "lucide-react";
import { call, date, time, num, tone } from "./data";
import "./strategy-lab.css";

type Stat = {
  count?: number;
  locked?: boolean;
  id: string;
  n: number;
  won: number;
  move: number | null;
  control: number | null;
  edge: number | null;
};
type Day = {
  day: string;
  open: number;
  until: number;
  frames: number;
  steps: number;
  done: number;
  latest: number | null;
  stats: Stat;
};
type Status =
  | "scheduled"
  | "collecting"
  | "settling"
  | "finished"
  | "paused"
  | "stopped"
  | "archive";
type Row = {
  at: number;
  day: string;
  book: string;
  ticker: string;
  distinct: number;
  pending: boolean;
  from: number | null;
  to: number | null;
  move: number | null;
  control: number | null;
  edge: number | null;
};
type Run = {
  grouped: boolean;
  pages: number;
  representative: string;
  entries: number;
  breadth?: BreadthReport | null;
  id: number;
  state: Status;
  rule: string;
  dates: Day[];
  day: string;
  from: number;
  until: number;
  frames: number;
  steps: number;
  done: number;
  choices: number;
  latest: number | null;
  selected: Stat;
  rank: number | null;
  page: number;
  ranking: Stat[];
  recent: Row[];
  covered: number;
  matched: number;
  ruleInfo: {
    lag: number;
    trend: number;
    recent: number;
    day: number;
    turnover: number;
    flow: number;
    tight: number;
  };
  audit?: { possible: number; measured: number; excessBps: number | null };
  cut?: number;
};
type Model = {
  now: number;
  active: number | null;
  feed: boolean;
  warning: boolean;
  runs: { id: number; state: Status; rule: string; dates: string[] }[];
  run?: Run;
};
type Plan = { dates: string[]; rule: string; token: string; from: number; until: number };
type Filter = { id?: number; day?: string; rule?: string; page?: number };
const states = {
  scheduled: "Planerat",
  collecting: "Samlar data",
  settling: "Följer upp",
  paused: "Pausat",
  stopped: "Stoppat",
  finished: "Avslutat",
  archive: "Arkivprov",
};
const bp = (v: number | null) => (v == null ? "–" : (v > 0 ? "+" : "") + num(v));
const idFor = (v: string) => "S" + v.toUpperCase().replace(/^S/, "").padStart(5, "0");
const label = (v: number | null) => (v == null ? "–" : bp(v) + " bp");
function Rule({ run: r }: { run: Run }) {
  const [cost, setCost] = useState(10);
  const a = r.selected,
    p = r.ruleInfo,
    net = a.move == null ? null : a.move - cost;
  return (
    <section className="lab-card lab-focus">
      <div className="lab-head">
        <h3>Regel {a.id}</h3>
        {r.rule === a.id && (
          <small>
            <LockKeyhole /> Låst
          </small>
        )}
      </div>
      <p>
        {p.trend < 0 ? "Söker tidigare nedgång" : "Söker tidigare uppgång"} över {p.lag} intervall
        och {p.recent < 0 ? "fall" : "uppgång"} i det senaste intervallet.
      </p>
      <div className="lab-weights">
        {[
          ["Dagens rörelse", p.day],
          ["Omsättning", p.turnover],
          ["Omsättningsökning", p.flow],
          ["Liten spread", p.tight],
        ].map(([k, v]) => (
          <div key={k}>
            <span>{k}</span>
            <b>
              {Number(v) > 0 ? "+" : ""}
              {v}
            </b>
          </div>
        ))}
      </div>
      <small>
        En positiv vikt ger fler poäng för ett högt värde. Noll innebär att egenskapen saknar
        betydelse.
      </small>
      <div className="lab-cost">
        <div className="lab-head">
          <h3>Kostnadstest</h3>
          <select
            value={cost}
            aria-label="Kostnad tur och retur"
            onChange={(e) => setCost(+e.target.value)}
          >
            {[0, 10, 25, 50, 100].map((v) => (
              <option key={v} value={v}>
                {v} bp
              </option>
            ))}
          </select>
        </div>
        <dl>
          {[
            ["Genomsnittlig rörelse", a.move],
            ["Jämförelsegrupp", a.control],
            ["Skillnad mot gruppen", a.edge],
            ["Efter antagen kostnad", net],
          ].map(([k, v]) => (
            <div key={String(k)}>
              <dt>{k}</dt>
              <dd className={tone(v as number | null)}>{label(v as number | null)}</dd>
            </div>
          ))}
        </dl>
        <small>
          Valets rörelse minus {cost} bp för köp och sälj tillsammans. 1 bp är 0,01 procentenhet.
          Ett räkneexempel utan verkliga avslut i din portfölj.
        </small>
      </div>
    </section>
  );
}
function Days({ run: r, now, choose }: { run: Run; now: number; choose: (day?: string) => void }) {
  const scale = Math.max(1, ...r.dates.map((x) => Math.abs(x.stats.edge ?? 0)));
  const d = r.dates.find((x) => x.day === r.day);
  return (
    <section className="lab-card lab-days">
      <div className="lab-head">
        <h3>{d ? date(d.day) : "Handelsdagar"}</h3>
        <select
          aria-label="Visa handelsdag"
          value={r.day}
          onChange={(e) => choose(e.target.value || undefined)}
        >
          <option value="">Hela perioden</option>
          {r.dates.map((x) => (
            <option key={x.day} value={x.day}>
              {date(x.day)}
            </option>
          ))}
        </select>
      </div>
      <div className="lab-calendar" aria-label="Välj dag för att se besluten">
        {r.dates.map((x, i) => {
          const value = x.stats.edge,
            flag =
              x.day === r.day
                ? "chosen"
                : x.open > now
                  ? "future"
                  : x.until < now && !x.frames
                    ? "lost"
                    : x.until >= now
                      ? "today"
                      : "past";
          const text =
            date(x.day) +
            " · " +
            (value === null
              ? x.frames
                ? num(x.frames, 0) + " bilder"
                : flag === "lost"
                  ? "Utan data"
                  : "Inga utfall"
              : label(value));
          return (
            <button
              key={x.day}
              className={flag}
              aria-label={text}
              title={text}
              aria-pressed={x.day === r.day}
              onClick={() => choose(x.day === r.day ? undefined : x.day)}
            >
              <span>
                {i === 0 || x.day.slice(0, 7) !== r.dates[i - 1].day.slice(0, 7)
                  ? date(x.day, true)
                  : x.day.slice(-2)}
              </span>
              <div>
                {value == null ? (
                  <i>{flag === "lost" ? "×" : x.frames ? "·" : "–"}</i>
                ) : (
                  <b
                    className={value < 0 ? "minus" : "plus"}
                    style={{ height: Math.max(2, (Math.abs(value) / scale) * 45) + "%" }}
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>
      <div className="lab-legend">
        <small>Skillnad mot gruppen per dag · bp</small>
        <small>
          {r.dates.filter((x) => x.frames > 0).length} av {r.dates.length} dagar med data
        </small>
      </div>
    </section>
  );
}

function Choices({ run: r, open }: { run: Run; open: (id: string) => void }) {
  return (
    <div className="lab-scroll">
      <table aria-label="Beslut och utfall">
        <thead>
          <tr>
            {["Beslut", "Aktie", "Första", "Andra", "Rörelse", "Grupp", "Skillnad"].map((s) => (
              <th key={s}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.recent.map((v) => (
            <tr key={v.at}>
              <td>
                {!r.day && r.dates.length > 1 && <small>{date(v.day, true)} </small>}
                {time(v.at, true)}
                {r.cut && v.at >= r.cut && <small className="lab-audited">Efter låsning</small>}
              </td>
              <td>
                <button
                  className="lab-stock"
                  title={"Öppna i Min Avanza · " + v.book}
                  onClick={() => open(v.book)}
                >
                  {v.ticker || v.book}
                  <ArrowUpRight />
                </button>
              </td>
              {v.pending ? (
                <td colSpan={5}>Inväntar senare avslut</td>
              ) : (
                <>
                  <td>{v.from ? time(v.from, true) : "–"}</td>
                  <td>{v.to ? time(v.to, true) : "–"}</td>
                  <td>{bp(v.move)}</td>
                  <td>{bp(v.control)}</td>
                  <td className={tone(v.edge)}>{v.edge === null ? "Saknas" : bp(v.edge)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Results({
  r,
  select,
  page,
}: {
  r: Run;
  select: (rule: string) => void;
  page: (n: number) => void;
}) {
  return (
    <>
      <div className="lab-scroll">
        <table aria-label="Jämför regler">
          <thead>
            <tr>
              {[
                "Plats",
                "Regel",
                ...(r.grouped ? ["Antal regler"] : []),
                "Mätta",
                "Över grupp",
                "Rörelse",
                "Grupp",
                "Skillnad",
              ].map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.ranking.map((s, i) => (
              <tr key={s.id} data-selected={s.id === r.representative}>
                <td>{s.n ? num(r.page * 10 + i + 1, 0) : "–"}</td>
                <td>
                  <button className="lab-stock" onClick={() => select(s.id)}>
                    {s.id}
                    {(r.rule === s.id || s.locked) && (
                      <LockKeyhole aria-label={"Inkluderar låsta " + r.rule} />
                    )}
                  </button>
                </td>
                {r.grouped && <td>{num(s.count, 0)}</td>}
                <td>{s.n}</td>
                <td>{s.n ? s.won + " / " + s.n : "–"}</td>
                <td>{bp(s.move)}</td>
                <td>{bp(s.control)}</td>
                <td className={tone(s.edge)}>{bp(s.edge)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lab-pager">
        <small>
          {num(r.matched, 0)} med utfall · {num(r.covered, 0)} med full täckning
        </small>
        <button
          className="outline"
          aria-label="Föregående sida"
          disabled={!r.page}
          onClick={() => page(r.page - 1)}
        >
          <ChevronLeft />
        </button>
        <span>
          {num(r.page + 1, 0)} / {num(r.pages, 0)}
        </span>
        <button
          className="outline"
          aria-label="Nästa sida"
          disabled={r.page + 1 >= r.pages}
          onClick={() => page(r.page + 1)}
        >
          <ChevronRight />
        </button>
      </div>
    </>
  );
}
type Coverage = { id: string; total: number; settled: number; measured: number };
type BreadthReport = {
  decisions: number;
  done: number;
  complete: boolean;
  distinct: number | null;
  identical: number | null;
  topShare: number | null;
  groups: Coverage[];
  lanes: (Coverage & {
    paired: number;
    excess: number;
    last: { at: number; book: string; ticker: string } | null;
  })[];
};
const samples = ["Valda av reglerna", "Utan röster", "Över 249 kr", "Glesare avslut"];
function Breadth({ run: r, open }: { run: Run; open: (id: string) => void }) {
  const b = r.breadth;
  if (b === undefined) return <p role="status">Läser breddprovet…</p>;
  if (!b) return <p role="alert">Breddprovet kunde inte läsas. Originalprovet visas separat.</p>;
  const sum = (key: "measured" | "settled" | "total") => b.groups.reduce((n, x) => n + x[key], 0);
  const measured = sum("measured"),
    total = sum("total"),
    settled = sum("settled");
  const extra = measured - b.groups[0].measured;
  return (
    <section className="lab-breadth">
      {!b.complete && (
        <div className="lab-note" role="alert">
          Delvis underlag. Breddprovet täcker {num(b.decisions, 0)} av {num(r.steps, 0)} beslut.
          Endast sparade utfall visas.
        </div>
      )}
      <div className="lab-breakdown">
        <div>
          <small>Olika valserier</small>
          <strong>{num(b.distinct, 0)}</strong>
          <small>av 10 000 regler</small>
        </div>
        <div>
          <small>Samma serie som {r.selected.id}</small>
          <strong>{num(b.identical, 0)}</strong>
          <small>inklusive vald regel</small>
        </div>
        <div>
          <small>Populäraste valet</small>
          <strong>{b.topShare == null ? "–" : num(b.topShare, 1) + " %"}</strong>
          <small>av rösterna i snitt</small>
        </div>
      </div>
      {b.decisions === 0 ? (
        <p>
          Här ser du hur ofta regler väljer samma aktie. Vid varje beslut följer vi även aktier som
          hamnar utanför de 10 000 reglernas val.
        </p>
      ) : (
        <p>
          {num(measured, 0)} mätbara av {num(total, 0)} unika observationer.{" "}
          <b>{num(extra, 0)} tillkom</b> utöver reglernas val. {num(total - settled, 0)} väntar och{" "}
          {num(settled - measured, 0)} saknar utfall.
        </p>
      )}
      <div className="lab-scroll">
        <table aria-label="Bredd per grupp">
          <thead>
            <tr>
              <th>Aktier</th>
              <th aria-label="Andel mätbara av avgjorda">Täckning</th>
              <th>Totalt</th>
              <th>Väntar</th>
              <th>Saknas</th>
              <th>Mätbara</th>
            </tr>
          </thead>
          <tbody>
            {b.groups.map((g, i) => (
              <tr key={g.id}>
                <td>{samples[i]}</td>
                <td>
                  <span className="lab-meter">
                    <i>
                      <b style={{ width: (100 * g.measured) / (g.settled || 1) + "%" }} />
                    </i>
                    {g.settled ? num((100 * g.measured) / g.settled, 0) + " %" : "–"}
                  </span>
                </td>
                <td>{num(g.total, 0)}</td>
                <td>{num(g.total - g.settled, 0)}</td>
                <td>{num(g.settled - g.measured, 0)}</td>
                <td>{num(g.measured, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>
        En aktie räknas en gång per beslut. Täckningen gäller avgjorda observationer. En valserie är
        en regels alla val i tidsordning under vald period.
      </small>
      <h3>Sex kompletterande regler</h3>
      <p>
        För varje extra grupp följer vi den största uppgången och nedgången över sex intervall.
        Samma aktie kan bara väljas en gång per beslut.
      </p>
      <div className="lab-scroll">
        <table aria-label="Kompletterande regler">
          <thead>
            <tr>
              <th>Regel</th>
              <th>Grupp</th>
              <th>Senaste val</th>
              <th>Val</th>
              <th>Mätbara</th>
              <th>Jämförda</th>
              <th>Mot grupp</th>
            </tr>
          </thead>
          <tbody>
            {b.lanes.map((x, i) => {
              const edge = x.paired ? x.excess / x.paired : null;
              return (
                <tr key={x.id}>
                  <td>
                    {x.id} · {i % 2 ? "Ned" : "Upp"}
                  </td>
                  <td>{samples[1 + Math.floor(i / 2)]}</td>
                  <td>
                    {x.last ? (
                      <button
                        className="lab-stock"
                        onClick={() => open(x.last!.book)}
                        title={
                          new Date(x.last.at).toLocaleString("sv-SE", {
                            timeZone: "Europe/Stockholm",
                          }) + " · Öppna i Min Avanza"
                        }
                      >
                        {x.last.ticker || x.last.book} <ArrowUpRight size={12} />
                        <small className="lab-last">
                          {date(x.last.at, true)} · {time(x.last.at, true)}
                        </small>
                      </button>
                    ) : (
                      "–"
                    )}
                  </td>
                  <td>{num(x.total, 0)}</td>
                  <td>{num(x.measured, 0)}</td>
                  <td>{num(x.paired, 0)}</td>
                  <td className={tone(edge)}>{label(edge)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <details>
        <summary>Urval och jämförelse</summary>
        <p>
          Utan röster betyder valbar men förbisedd. Över 249 kr har ett högre säljbud och ett nytt
          avslut i senaste intervallet. Glesare avslut har ett nytt avslut över sex intervall men
          inget i det senaste, oavsett pris. Övriga grundkrav är desamma.
        </p>
        <p>
          Vid lika rörelse väljs lägst orderboks-id. Finns ingen rörelse i rätt riktning avstår
          regeln. Skillnaden i baspunkter jämför varje mätbart val med snittet i sin egen grupp vid
          samma beslut. Minst två mätbara aktier krävs. Alla jämförelser väger lika. Kostnader ingår
          inte.
        </p>
        <p>
          Fler observationer kan överlappa i tid. De är inte oberoende försök. Huvudprovet och den
          låsta regeln påverkas inte.
        </p>
      </details>
    </section>
  );
}
export default function StrategyLab({
  play,
  inspectDay,
  running,
  resume,
  revision,
  open,
}: {
  running: boolean;
  resume: () => void;
  play: (run: number, day: string, rule: string) => void;
  inspectDay: (run: number, day: string) => void;
  revision: number;
  open: (id: string) => void;
}) {
  const [model, set] = useState<Model>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [grouped, group] = useState(true);
  const [filter, filterBy] = useState<Filter>({}),
    [tab, toggle] = useState<"decisions" | "rules" | "breadth">("decisions");
  const [input, type] = useState(""),
    [days, period] = useState(20),
    [rule, lock] = useState("S05000"),
    [plan, show] = useState<Plan>();
  const [stop, stopping] = useState(false),
    [reload, retry] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null),
    serial = useRef(0);
  const r = model?.run,
    active = !!(model?.active && model.active === r?.id);
  useEffect(() => {
    let mounted = true;
    async function refresh() {
      const seq = ++serial.current;
      try {
        const response = await call<Model>("lab/view", {
          ...filter,
          breadth: tab === "breadth",
          grouped: tab === "rules" && grouped,
        });
        if (mounted && seq === serial.current) {
          set(response);
          fail("");
        }
      } catch (e) {
        if (mounted && seq === serial.current) fail(String(e));
      }
    }
    void refresh();
    const timer = setInterval(refresh, 15000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [filter, running, reload, revision, tab, grouped]);
  function change(p: Filter) {
    type("");
    filterBy(p);
  }
  function select(id: string) {
    change({ id: r?.id, rule: id, day: r?.day || undefined });
  }
  function prompt(end = false) {
    stopping(end);
    show(undefined);
    lock(r?.selected.id ?? "S05000");
    fail("");
    dialog.current?.showModal();
  }
  async function act(cmd: string, params: Record<string, unknown> = {}) {
    if (busy) return;
    ++serial.current;
    wait(true);
    fail("");
    try {
      if (cmd === "preview") show(await call<Plan>("lab/preview", { days, rule: idFor(rule) }));
      else {
        const resp = await call<{ id: number }>("lab/" + cmd, params);
        dialog.current?.close();
        show(undefined);
        change({ id: resp.id });
        toggle("decisions");
      }
    } catch (e) {
      fail(String(e));
      if (cmd === "start") show(undefined);
    } finally {
      wait(false);
    }
  }
  const s = r?.selected;
  const next = r?.dates.find((d) => model && d.until > model.now);
  const activeRun = model?.runs.find((x) => x.id === model.active);
  const archive = model?.runs.find((x) => x.state === "archive");
  return (
    <main className="lab-view">
      <div className="lab-title">
        <div>
          <h2>Strategilaboratorium</h2>
          <p>Stockholm · 10 000 regler · Fördröjda marknadsdata</p>
        </div>
        <div className="lab-actions">
          {model && model.runs.length > 1 && (
            <select
              aria-label="Välj prov"
              value={r?.id}
              onChange={(e) => {
                change({ id: +e.target.value });
                toggle("decisions");
              }}
            >
              {model.runs.map((x) => (
                <option key={x.id} value={x.id}>
                  {states[x.state]} · {date(x.dates[0], true)} · {x.rule}
                </option>
              ))}
            </select>
          )}
          {active && r ? (
            <>
              <button
                className="outline"
                disabled={busy}
                onClick={() => act(r.state === "paused" ? "resume" : "pause", { id: r.id })}
              >
                {r.state === "paused" ? (
                  <>
                    <Play />
                    Fortsätt
                  </>
                ) : (
                  <>
                    <Pause />
                    Pausa prov
                  </>
                )}
              </button>
              <button
                className="outline lab-stop"
                title="Avsluta prov"
                aria-label="Avsluta prov"
                onClick={() => prompt(true)}
              >
                <Square />
              </button>
            </>
          ) : model?.active ? (
            <button className="primary" onClick={() => change({ id: model.active! })}>
              Till {activeRun?.rule}
            </button>
          ) : (
            model && (
              <button className="primary" onClick={() => prompt()}>
                <Plus />
                Nytt prov
              </button>
            )
          )}
        </div>
      </div>
      {error && !dialog.current?.open && (
        <div className="lab-note" role="alert">
          {error}
          <button onClick={() => retry((n) => n + 1)}>Försök igen</button>
        </div>
      )}
      {!model && !error && <p role="status">Läser sparade prov…</p>}
      {model && !r && (
        <section className="lab-card lab-blank">
          <FlaskConical />
          <h2>Vilken regel håller över tid?</h2>
          <p>
            Välj en regel före start. Följ den mot samma aktier som de andra reglerna kan välja. En
            kurs räknas bara när båda avsluten har skett efter beslutet.
          </p>
          <button className="primary" onClick={() => prompt()}>
            Planera första provet
          </button>
          <small>Lokalt på datorn · Inget BankID · Inga order</small>
        </section>
      )}
      {r && s && model && (
        <>
          {active && !running && (
            <div className="lab-note">
              Marknadsflödet är pausat.<button onClick={resume}>Återuppta flödet</button>
            </div>
          )}
          {active && model.warning && (
            <div role="alert" className="lab-note">
              Senaste hämtningen misslyckades. Vi försöker igen vid nästa kontroll.
            </div>
          )}
          <section className="lab-card lab-summary">
            <div className="lab-context">
              <span className={"lab-indicator " + r.state}>
                <Activity />
                {active && !running ? "Flöde pausat" : states[r.state]}
              </span>
              <span>
                {date(r.dates[0].day, true)}
                {r.dates.length > 1 ? " – " + date(r.dates.at(-1)!.day) : ""}
              </span>
              <button onClick={() => select(r.rule)} title="Visa den låsta regeln">
                <LockKeyhole />
                {r.rule}
              </button>
              <span className="lab-agenda">
                <Clock3 />
                {active && r.state === "scheduled" && next
                  ? "Nästa start " + date(next.day, true) + " " + time(next.open)
                  : active && r.state === "paused"
                    ? "Pausat tills du fortsätter"
                    : r.latest
                      ? "Senaste bild " + time(r.latest, true)
                      : "Inväntar första bilden"}
              </span>
            </div>
            <div className="lab-stats">
              <div>
                <small>Marknadsbilder</small>
                <strong>{num(r.frames, 0)}</strong>
                <small>{num(r.steps, 0)} beslutstillfällen</small>
              </div>
              <div>
                <small>Regelval totalt</small>
                <strong>{num(10000 * r.steps, 0)}</strong>
                <small>{num(r.choices, 0)} unika val över tid</small>
              </div>
              <div>
                <small>{s.id} · mätbara val</small>
                <strong>
                  {num(s.n, 0)} <span>/ {num(r.done, 0)}</span>
                </strong>
                <small>
                  {num(r.steps - r.done, 0)} väntar · {num(r.done - s.n, 0)} saknas
                </small>
              </div>
              <div>
                <small>Skillnad mot gruppen</small>
                <strong className={tone(s.edge)}>{label(s.edge)}</strong>
                <small>
                  {s.n ? s.won + " av " + s.n + " över gruppen" : "Inga mätbara val ännu"}
                </small>
              </div>
            </div>
          </section>
          {r.audit && (
            <div className="lab-note">
              <span>
                Arkivet visar hela urvalet. Efter låsningen av {r.rule} gick {r.audit.measured} av{" "}
                {r.audit.possible} val att mäta ({label(r.audit.excessBps)} mot gruppen). Arkivet
                räknas separat.
              </span>
            </div>
          )}
          <div className="lab-layout">
            <div className="lab-left">
              {r.dates.length > 1 && (
                <Days
                  run={r}
                  now={model.now}
                  choose={(day) => change({ id: r.id, rule: s.id, day })}
                />
              )}
              <section className="lab-card lab-table">
                <div className="lab-head">
                  <div className="lab-select">
                    <button aria-pressed={tab === "decisions"} onClick={() => toggle("decisions")}>
                      Beslut
                    </button>
                    <button
                      aria-pressed={tab === "rules"}
                      onClick={() => {
                        toggle("rules");
                        filterBy((prev) => ({ ...prev, page: 0 }));
                      }}
                    >
                      Jämför regler
                    </button>
                    <button aria-pressed={tab === "breadth"} onClick={() => toggle("breadth")}>
                      Breddprov
                    </button>
                  </div>
                  <form
                    className="lab-search"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (input) select(idFor(input));
                    }}
                  >
                    <input
                      aria-label="Sök regel"
                      title="Ange 1–10 000 eller ett regel-id"
                      value={input}
                      placeholder={s.id}
                      maxLength={6}
                      onChange={(e) => type(e.target.value.toUpperCase())}
                    />
                    <button
                      aria-label="Visa regel"
                      disabled={
                        !/^S?\d{1,5}$/.test(input) ||
                        Number(idFor(input).slice(1)) < 1 ||
                        Number(idFor(input).slice(1)) > 10000
                      }
                    >
                      <Search />
                    </button>
                  </form>
                </div>
                {r.dates.some(
                  (d) => d.frames && d.until <= model.now && (!r.day || d.day === r.day),
                ) && (
                  <button
                    className="outline lab-play"
                    onClick={() =>
                      play(
                        r.id,
                        r.day ||
                          r.dates.filter((d) => d.frames && d.until <= model.now).at(-1)!.day,
                        s.id,
                      )
                    }
                  >
                    <Play />
                    Spela upp {s.id}
                  </button>
                )}
                {tab === "breadth" ? (
                  <Breadth run={r} open={open} />
                ) : tab === "rules" ? (
                  <>
                    <p>
                      {r.matched
                        ? "Flest mätbara val först, sedan störst skillnad i bp och lägst regelnummer."
                        : "Reglerna visas i nummerordning tills det finns mätbara utfall."}{" "}
                      Att visa en annan regel ändrar inte provet.
                    </p>
                    <div className="lab-head lab-group">
                      <select
                        value={grouped ? "series" : "all"}
                        aria-label="Visa regler"
                        onChange={(e) => {
                          group(e.target.value === "series");
                          filterBy((prev) => ({ ...prev, page: 0 }));
                        }}
                      >
                        <option value="series">En rad per valserie</option>
                        <option value="all">Alla 10 000 regler</option>
                      </select>
                      <small>
                        {r.grouped
                          ? num(r.entries, 0) + " valserier · lägsta regel-id visas"
                          : grouped
                            ? r.steps
                              ? "Avvaktar fullständiga valserier"
                              : "Grupperas efter första beslutet"
                            : "Alla regler visas"}
                      </small>
                    </div>
                    {r.grouped && r.representative !== r.selected.id && (
                      <p className="lab-alias">
                        {r.selected.id} gjorde samma val som {r.representative} under vald period.
                      </p>
                    )}
                    <Results
                      r={r}
                      page={(n) => filterBy((prev) => ({ ...prev, page: n }))}
                      select={select}
                    />
                  </>
                ) : r.recent.length ? (
                  <>
                    <p>
                      {s.id} · {num(r.recent.length, 0)} senaste beslut · Stockholmstid · Baspunkter
                    </p>
                    <Choices run={r} open={open} />
                  </>
                ) : (
                  <div className="lab-wait">
                    <Clock3 />
                    <h3>
                      {r.day
                        ? "Inga beslut den här dagen"
                        : r.state === "scheduled"
                          ? "Redo för nästa handelsdag"
                          : "Här visas besluten"}
                    </h3>
                    <p>
                      Första valet kräver sju sammanhängande bilder och minst två valbara aktier.
                      Därefter väntar vi på avslut som skett efter valet.
                    </p>
                    {archive && r.id !== archive.id && (
                      <button className="outline" onClick={() => change({ id: archive.id })}>
                        Öppna arkivprovet {date(archive.dates[0], true)} <ArrowUpRight />
                      </button>
                    )}
                  </div>
                )}
              </section>
            </div>
            <div className="lab-side">
              <Rule run={r} />
              {r.frames > 0 && (
                <button
                  className="outline"
                  onClick={() =>
                    inspectDay(r.id, r.day || r.dates.filter((d) => d.frames > 0).at(-1)!.day)
                  }
                >
                  Granska data för {r.rule} <ArrowUpRight />
                </button>
              )}
              <details className="lab-card">
                <summary>Så räknas resultatet</summary>
                <p>
                  Vi följer den första synliga kursen inom 90 sekunder efter beslutet och nästa
                  180–270 sekunder senare. Båda måste föregå stängningsauktionen.
                </p>
                <p>
                  Antalet unika val räknar en aktie en gång per beslutstillfälle, även om många
                  regler valde den.
                </p>
                <p>
                  Varje mätning jämförs med medelvärdet för minst två mätbara aktieslag i samma
                  urval. Besluten väger lika. Många regler väljer samma aktie. Värden kan saknas och
                  överlappande perioder är beroende av varandra.
                </p>
                <p>
                  Uppföljningen kan ta 26 minuter. Programmet behöver vara öppet. Missad tid går
                  inte att spela tillbaka.
                </p>
              </details>
            </div>
          </div>
        </>
      )}
      <dialog
        className="lab-dialog"
        ref={dialog}
        onClose={() => {
          show(undefined);
          fail("");
        }}
      >
        <div className="lab-head">
          <h2>{stop ? "Avsluta provet?" : plan ? "Granska provet" : "Nytt framåttest"}</h2>
          <button aria-label="Stäng" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {stop ? (
          <p>
            Insamlingen stannar. Omätbara beslut får inget resultat och tidigare mätningar finns
            kvar. Du kan också pausa från översikten.
          </p>
        ) : plan ? (
          <>
            <p>
              <strong>{plan.rule}</strong> låses för {plan.dates.length} handelsdagar. Vi jämför den
              med 9 999 andra regler.
            </p>
            <div className="lab-review">
              {date(plan.dates[0])} kl. {time(plan.from)} – {date(plan.dates.at(-1)!)} kl.{" "}
              {time(plan.until)}
            </div>
            <p>
              Den publika listan hämtas ungefär en gång i minuten under handel och upp till 20
              minuter efter stängning. Kurser och resultat sparas lokalt på datorn.
            </p>
          </>
        ) : (
          <>
            <p>Följ samma regel genom hela perioden. Du kan granska andra regler längs vägen.</p>
            <label>
              Regelnummer eller id
              <input
                value={rule}
                maxLength={6}
                onChange={(e) => lock(e.target.value.toUpperCase())}
              />
            </label>
            <div className="lab-select">
              {[1, 5, 20].map((v) => (
                <button key={v} aria-pressed={days === v} onClick={() => period(v)}>
                  {v === 1 ? "1 handelsdag" : v + " dagar"}
                </button>
              ))}
            </div>
          </>
        )}
        {!stop && (
          <small>
            Ha terminalen öppen och marknadsflödet på. Inga bankorder, inga AI-anrop och ingen
            tillgång till konton.
          </small>
        )}
        <div className="lab-actions">
          <button
            className="outline"
            onClick={() => (plan ? show(undefined) : dialog.current?.close())}
          >
            {plan ? "Tillbaka" : "Avbryt"}
          </button>
          <button
            className="primary"
            disabled={busy || (!plan && !stop && !/^S?\d{1,5}$/.test(rule))}
            onClick={() =>
              stop
                ? act("stop", { id: r?.id })
                : plan
                  ? act("start", { token: plan.token })
                  : act("preview")
            }
          >
            {stop ? (
              "Avsluta prov"
            ) : plan ? (
              <>
                <Check />
                Aktivera prov
              </>
            ) : (
              "Granska prov"
            )}
          </button>
        </div>
      </dialog>
    </main>
  );
}
