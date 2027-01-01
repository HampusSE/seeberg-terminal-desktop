import { useState, useEffect } from "react";
import { ShieldCheck, LockKeyhole, RefreshCw, Sparkles } from "lucide-react";
import {
  Bar,
  Feedback,
  Head,
  Warning,
  Link,
  stamp,
  value,
  desk,
  useRead,
  Metric,
} from "./insights";
import { time, tone, pct, date, type Go } from "./data";
import { explain, type Detail } from "./quality-labels";
const labels: Record<string, string> = {
  volume: "Hög omsättning",
  trend: "Trend",
  fund: "Fundamenta",
  event: "Nyhet",
  reverse: "Motström",
  risk: "Trend med riskfilter",
  locked: "Låst regel",
  ai: "AI",
};
const rules: Record<string, string> = {
  volume: "Högst omsättning i kronor",
  trend: "Störst uppgång på sex listintervall",
  fund: "Flest av fyra kontroller, komplett underlag",
  event: "Senast mottagna bolagshändelse inom 48 timmar",
  reverse: "Lägst utveckling på sex listintervall",
  risk: "Positiv trend, dag över 0 till 5 %, spread högst 15 punkter och kurs yngre än 20 minuter",
  locked: "Oförändrat val från laboratoriet",
  ai: "Ett separat förhandsval efter godkännande",
};
const states: Record<string, string> = {
  accepted: "Svar låst",
  pending: "Väntar på svar",
  error: "Anropet misslyckades",
  interrupted: "Avbrutet försök",
  late: "Svar efter bryttiden",
  invalid: "Svaret klarade inte kontrollen",
};
type Item = {
  id: string;
  book: string;
  ticker: string;
  turnover: number;
  time: number;
  day: number;
  six: number;
  spread: number;
  quality: number | null;
  news: null | { title: string; id: string; seen: number };
};
type Mark = { from: number; to: number; moveBps: number };
type Round = {
  id: number;
  locked: number;
  anchor: number;
  due: number;
  cut: number;
  day: string;
  aiState: string | null;
  picks: Record<string, string | null>;
  receipt: string;
  items: Item[];
  model?: string;
  fetched: number;
  labels: Record<string, Mark | null> | null;
  explanation?: Record<string, Detail> | null;
  rule: string;
  total: number;
  spec: string;
  newsCoverage?: { direct: number; books: number; eligible: number; atLimit: boolean };
  received?: number;
};
function abstention(key: string, r: Round) {
  if (key === "fund") return "Nyckeltal saknas";
  if (key === "event")
    return r.newsCoverage?.direct === 0 ? "Inget färskt underlag" : "Ingen träff i urvalet";
  if (key === "ai")
    return r.aiState === "accepted" ? "Avstod" : r.aiState ? states[r.aiState] : "Ej tillfrågad";
  if (key === "risk") {
    const trend = r.items.find((x) => x.id === r.picks.trend);
    if (!trend) return "Trend saknas";
    if (!(trend.six > 0)) return "Ingen uppgång";
    if (!(trend.spread != null && trend.spread <= 15)) return "Spread utanför gränsen";
    if (!(trend.day > 0 && trend.day <= 5)) return "Dag utanför gränsen";
    if (r.cut - trend.time >= 1200000) return "För gammal kurs";
  }
  return "Avstod";
}
type Series = {
  runs: { run: number; n: number }[];
  run: number;
  now: number;
  settled: number;
  available: boolean;
  rounds: { id: number; locked: number; done: boolean; aiState: string | null }[];
  active: Round | null;
  ai: { used: boolean; running: boolean; models: { slug: string; label: string }[] };
  rows: {
    key: string;
    attempts: number;
    picks: number;
    n: number;
    days: number;
    pairs: number;
    green: number;
    move: number | null;
    matched: number;
    edge: number | null;
    vs: number | null;
    vsN: number;
  }[];
  paired: { key: string; n: number; wins: number; diff: number | null }[];
  study?: { state: string; rule: string; next: number | null };
  overlap: {
    key: string;
    both: number;
    same: number;
    different: number;
    n: number;
    missing: number;
    days: number;
    wins: number;
    losses: number;
    flat: number;
    diff: number | null;
  }[];
};
type Preview = { uid: string; expires: number; text: string };
function Basis({ r, go }: { r: Round; go: Go }) {
  const known = r.newsCoverage;
  const covered = r.items.filter((x) => x.news).length;
  const complete = r.items.filter((x) => x.quality != null).length;
  const event = r.items.find((x) => x.id === r.picks.event);
  return (
    <section className="i-foot i-coverage" aria-label="Underlag vid låsningen">
      <div>
        <b>Vid låsningen</b>
        <span>
          Bolagsnyheter · {covered} av {r.items.length}
        </span>
        <span>
          Kompletta nyckeltal · {complete} av {r.items.length}
        </span>
        <Link onClick={() => go("events", event?.book ?? "", event?.news?.id)}>
          Öppna händelsearkivet
        </Link>
      </div>
      {!known ? (
        <p>Den här omgången sparade bara uppgifter för de valda aktieslagen.</p>
      ) : known.direct === 0 ? (
        <p>
          Inga direktkopplade bolagshändelser från de senaste 48 timmarna fanns i terminalen. Det
          kan ändå ha publicerats nyheter.
        </p>
      ) : (
        <p>
          Direktkopplade händelser under 48 timmar · {known.direct} för {known.books} aktieslag.{" "}
          {known.eligible} av {r.total} aktieslag i det ursprungliga urvalet hade en sådan händelse.{" "}
          {known.atLimit && "Urvalet nådde gränsen på 2 000 händelser."}
        </p>
      )}
    </section>
  );
}
const bp = (n: number | null) => value(n, "", 1);
function Trial({
  r,
  ai,
  go,
  refresh,
  now,
}: {
  r: Round;
  ai: Series["ai"];
  go: Go;
  refresh: () => void;
  now: number;
}) {
  const [model, change] = useState(""),
    [preview, display] = useState<Preview>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const pick = ai.models.find((m) => m.slug === model) ?? ai.models[0];
  const can = now >= r.locked && now < r.anchor && !ai.used && !r.aiState;
  const left = Math.max(
    0,
    Math.floor((Math.min(preview?.expires ?? Infinity, r.anchor) - now) / 1000),
  );
  async function send() {
    wait(true);
    fail("");
    try {
      if (!preview) display(await desk<Preview>("prepare", { id: r.id, model: pick.slug }));
      else {
        await desk("ask", { uid: preview.uid });
        display(undefined);
        refresh();
      }
    } catch (e) {
      fail(String(e));
      display(undefined);
      refresh();
    } finally {
      wait(false);
    }
  }
  return (
    <section className="i-card i-context">
      <Head title="AI som jämförelse">
        <Sparkles />
      </Head>
      <div className="i-content">
        <b>
          {r.aiState
            ? states[r.aiState]
            : ai.used
              ? "Dagens försök är använt"
              : can
                ? "Öppet för förhandsval"
                : "Mätningen har börjat"}
        </b>
        {r.model && (
          <small>
            {r.model}
            {r.received ? " · " + time(r.received, true) : ""}
          </small>
        )}
        {can && pick && (
          <>
            <p>
              En fråga till din ChatGPT-plan kan använda kvot. Svaret måste komma före{" "}
              {time(r.anchor, true)}.
            </p>
            <label>
              Modell
              <select
                disabled={busy || !!preview}
                value={pick.slug}
                onChange={(e) => change(e.target.value)}
              >
                {ai.models.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            {preview && (
              <pre className="i-prompt" tabIndex={0}>
                {preview.text}
              </pre>
            )}
            <button className="primary" disabled={busy || ai.running || left <= 0} onClick={send}>
              {busy
                ? "Väntar…"
                : preview
                  ? "Skicka en fråga · " + left + " s kvar"
                  : "Granska AI-fråga"}
            </button>
            {preview && (
              <button className="outline" disabled={busy} onClick={() => display(undefined)}>
                Stäng förhandsvisning
              </button>
            )}
          </>
        )}
        {can && !pick && <Link onClick={() => go("analyse", "")}>Anslut ChatGPT</Link>}
        {error && <Warning>{error}</Warning>}
        <small>
          Högst ett manuellt försök per Stockholmsdag, även vid fel. Bara omgångens publika
          uppgifter skickas. Vid avstående sparas inget aktieval.
        </small>
      </div>
    </section>
  );
}
export default function ModelRounds({
  go,
  running,
  revision,
}: {
  go: Go;
  running: boolean;
  revision: number;
}) {
  const [id, choose] = useState<number>(),
    [run, load] = useState<number>(),
    [tab, pick] = useState(0);
  const {
    data: d,
    error,
    refresh,
  } = useRead<Series>("rounds", { id, run, explain: tab === 1 }, revision, true, 15000);
  const [now, tick] = useState(0);
  useEffect(() => {
    if (!d) return;
    const began = performance.now();
    tick(d.now);
    if (!d.active || d.now >= d.active.anchor) return;
    const handle = window.setInterval(() => tick(d.now + performance.now() - began), 1000);
    return () => window.clearInterval(handle);
  }, [d]);
  const r = d?.active;
  const name = (key: string) =>
    key === "locked" ? (r?.rule ?? d?.study?.rule ?? labels[key]) : labels[key];
  const methods = (
    <section className="i-card">
      <Head title="Så väljer modellerna">
        <ShieldCheck />
      </Head>
      <dl className="i-key">
        {Object.entries(rules).map(([k, v]) => (
          <div key={k}>
            <dt>{name(k)}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
  const item = (key: string) => r?.items.find((i) => i.id === r.picks[key]);
  const roundState = !r
    ? ""
    : r.labels
      ? "Uppföljd"
      : now < r.anchor
        ? "Låst · före mätning"
        : "Väntar på uppföljning";
  return (
    <main className="insight i-rounds">
      <Bar title="Jämför modeller" meta="En gemensam aktielista · Samma mätstart · Inga order">
        {d && d.runs.length > 1 && (
          <select
            aria-label="Välj strategiprov"
            value={d.run}
            onChange={(e) => {
              load(+e.target.value);
              choose(undefined);
            }}
          >
            {d.runs.map((v) => (
              <option value={v.run} key={v.run}>
                Prov {v.run} · {v.n} omgångar
              </option>
            ))}
          </select>
        )}
        <button className="outline" aria-label="Uppdatera modeller" onClick={refresh}>
          <RefreshCw />
        </button>
      </Bar>
      {!running && (
        <Warning>
          Flödet är pausat. Nya omgångar kräver att terminalen är öppen med publikt flöde.
        </Warning>
      )}
      {!d ? (
        <Feedback error={error} retry={refresh} />
      ) : !r ? (
        <div className="i-columns">
          {methods}
          <section className="i-card i-first">
            <LockKeyhole />
            <h3>
              {d.available ? "Väntar på första förhandsvalet" : "Inspelningen är inte tillgänglig"}
            </h3>
            {d.study && (
              <b>
                {d.study.rule} · {d.study.state}
                {d.study.state === "Planerat" ? " · " + stamp(d.study.next) : ""}
              </b>
            )}
            <p>
              När laboratoriet har ett godkänt beslut med tillräcklig uppföljningstid startar en
              separat jämförelse. Högst en ny omgång per halvtimme, bara när appen är igång.
              Arkivdagar får inga nya förhandsval.
            </p>
            <p>
              De sju lokala modellerna kräver ingen AI-kvot. ChatGPT deltar bara när du granskar och
              skickar en fråga före mätstart.
            </p>
            <Link onClick={() => go("lab")}>Kontrollera strategiprovet</Link>
          </section>
        </div>
      ) : (
        <>
          <div className="i-metrics">
            <Metric name="Omgångar" amount={d.settled + " / " + d.rounds.length} meta="uppföljda" />
            <Metric name="Vald omgång" amount={time(r.locked, true)} meta={roundState} />
            <Metric name="Mätstart" amount={time(r.anchor, true)} meta={date(r.day)} />
            <Metric
              name="Uppföljning"
              amount={time(r.due, true)}
              meta={r.labels ? "Avslutad" : "Tidigast"}
            />
          </div>
          <div className="i-subnav">
            {["Alla omgångar", "Val per omgång", "AI mot övriga", "Olika val"].map((s, i) => (
              <button key={i} aria-pressed={tab === i} onClick={() => pick(i)}>
                {s}
              </button>
            ))}
            <div className="push" />
            <select
              aria-label="Visa omgång"
              value={id ?? ""}
              onChange={(e) => {
                choose(+e.target.value || undefined);
                pick(1);
              }}
            >
              <option value="">Senaste omgången</option>
              {d.rounds.map((v) => (
                <option key={v.id} value={v.id}>
                  {stamp(v.locked)}
                  {v.done ? " · klar" : ""}
                  {v.aiState ? " · AI" : ""}
                </option>
              ))}
            </select>
          </div>
          {tab === 0 ? (
            <section className="i-card">
              <Head title="Uppmätta rörelser">
                <small>Bas­punkter · 100 punkter = 1 %</small>
              </Head>
              <div className="i-scroll">
                <table aria-label="Modellresultat">
                  <thead>
                    <tr>
                      <th>Modell</th>
                      <th>Val / möjliga</th>
                      <th>Mätbara</th>
                      <th>Dagar</th>
                      <th>Unika par</th>
                      <th>Rörelse</th>
                      <th>Mot snitt</th>
                      <th>Bättre än snitt</th>
                      <th>Mot omsättning</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.rows.map((m) => (
                      <tr key={m.key}>
                        <td title={rules[m.key]}>{name(m.key)}</td>
                        <td>
                          {m.picks} / {m.attempts}
                        </td>
                        <td>{m.n}</td>
                        <td>{m.days}</td>
                        <td>{m.pairs}</td>
                        <td className={tone(m.move)}>{bp(m.move)}</td>
                        <td className={tone(m.edge)}>{bp(m.edge)}</td>
                        <td>
                          {m.green} / {m.matched}
                        </td>
                        <td className={tone(m.vs)}>
                          {bp(m.vs)} <small>({m.vsN})</small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="i-foot">
                Snittet omfattar mätbara aktieslag i samma omgång, minst två. Jämförelsen med högst
                omsättning kräver två mätbara val. Samma par av avslut kan återkomma. Detta mäter
                kursrörelser före kostnader.
              </p>
            </section>
          ) : tab === 1 ? (
            <section className="i-card">
              <Head title={"Låst " + stamp(r.locked)}>
                <small>
                  {r.items.length} av {r.total} aktieslag
                </small>
              </Head>
              <div className="i-scroll">
                <table aria-label="Låsta modellval">
                  <thead>
                    <tr>
                      <th>Modell</th>
                      <th>Aktie</th>
                      <th>Kurstid</th>
                      <th>Dag</th>
                      <th>Sex intervall</th>
                      <th>Från</th>
                      <th>Till</th>
                      <th>Rörelse</th>
                      <th>Uppföljning</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.rows.map(({ key }) => {
                      const x = item(key),
                        m = x && r.labels?.[x.id],
                        detail = x && r.explanation?.[x.id];
                      return (
                        <tr key={key}>
                          <td>{name(key)}</td>
                          <td>
                            {x ? (
                              <button className="i-name" onClick={() => go("current", x.book)}>
                                {x.ticker}
                              </button>
                            ) : key === "ai" && r.aiState !== "accepted" ? (
                              "–"
                            ) : (
                              "Avstår"
                            )}
                          </td>
                          <td>{x ? time(x.time, true) : "–"}</td>
                          <td>{pct(x?.day)}</td>
                          <td>{pct(x?.six)}</td>
                          <td>{m ? time(m.from, true) : "–"}</td>
                          <td>{m ? time(m.to, true) : "–"}</td>
                          <td className={tone(m?.moveBps)}>{m ? bp(m.moveBps) : "–"}</td>
                          <td>
                            {!x
                              ? abstention(key, r)
                              : !r.labels
                                ? "Väntar"
                                : detail
                                  ? explain(detail, r.anchor)
                                  : m
                                    ? "Mätbar"
                                    : "Orsak okänd"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Basis r={r} go={go} />
              <p className="i-foot">
                Första avslutet ska ske inom 90 sekunder efter mätstart. Det andra ska ske 180–270
                sekunder efter det första. Bara avslut som syns i listorna räknas.
              </p>
              {r.explanation === null && (
                <Warning>Tiderna kunde inte kontrolleras mot de sparade listorna.</Warning>
              )}
              <small className="i-foot">
                Listtid {stamp(r.fetched)} · Bryttid {stamp(r.cut)} · {r.spec} · Kvitto {r.receipt}
              </small>
              <details className="i-guide">
                <summary>Underlag för alla {r.items.length} aktieslag</summary>
                {r.items.map((x) => (
                  <p key={x.id}>
                    <b>
                      {x.id} · {x.ticker}
                    </b>{" "}
                    · {value(x.turnover, " kr", 0)} omsatt · spread {bp(x.spread)} punkter ·{" "}
                    {x.quality == null ? "ofullständiga nyckeltal" : x.quality + " av 4 kontroller"}
                    {x.news && " · " + x.news.title + " (" + stamp(x.news.seen) + ")"}
                    {r.explanation?.[x.id] && " · " + explain(r.explanation[x.id], r.anchor)}
                  </p>
                ))}
              </details>
            </section>
          ) : tab === 3 ? (
            <section className="i-card">
              <Head title={"När modellen och " + r.rule + " väljer olika"}>
                <small>Före kostnader</small>
              </Head>
              <div className="i-scroll">
                <table aria-label="Överlapp mot låst regel">
                  <thead>
                    <tr>
                      <th>Modell</th>
                      <th>Samma / båda</th>
                      <th>Olika</th>
                      <th>Saknar utfall</th>
                      <th>Mätbara</th>
                      <th>Dagar</th>
                      <th>Högre / lika / lägre</th>
                      <th>Skillnad, punkter</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.overlap.map((v) => (
                      <tr key={v.key}>
                        <td>{name(v.key)}</td>
                        <td>
                          {v.same} / {v.both}
                        </td>
                        <td>{v.different}</td>
                        <td>{v.missing}</td>
                        <td>{v.n}</td>
                        <td>{v.days}</td>
                        <td>
                          {v.wins} / {v.flat} / {v.losses}
                        </td>
                        <td className={tone(v.diff)}>{bp(v.diff)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <small className="i-foot">
                Först räknas uppföljda omgångar där båda valde en aktie. Skillnaden är modellens
                genomsnittliga rörelse minus {r.rule} enbart när de valde olika och båda rörelserna
                kunde mätas. Flera omgångar samma dag kan hänga ihop.
              </small>
            </section>
          ) : (
            <section className="i-card">
              <Head title="AI:s merbidrag på samma omgångar" />
              <div className="i-scroll">
                <table aria-label="AI jämfört med övriga">
                  <thead>
                    <tr>
                      <th>Jämförelse</th>
                      <th>Mätbara par</th>
                      <th>AI högre</th>
                      <th>Skillnad, punkter</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.paired.map((p) => (
                      <tr key={p.key}>
                        <td>{name(p.key)}</td>
                        <td>{p.n}</td>
                        <td>{p.wins}</td>
                        <td className={tone(p.diff)}>{bp(p.diff)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <small className="i-foot">
                Endast när båda gjorde ett val i tid och båda utfallen gick att mäta. Ett uteblivet
                svar eller avstående räknas aldrig som noll i snittet. AI-försök görs på eget
                initiativ, så urvalet kan vara snedvridet.
              </small>
            </section>
          )}
          <div className="i-columns">
            {methods}
            <Trial key={r.id} ai={d.ai} r={r} now={now || d.now} go={go} refresh={refresh} />
          </div>
        </>
      )}
      <details className="i-guide">
        <summary>Urval, låsning och mätning</summary>
        <p>
          Första giltiga beslutet per halvtimme får upp till 12 aktieslag från det låsta provets
          urval. Den låsta regelns val och upp till två nyligen mottagna bolagshändelser får plats
          först. Övriga fylls på efter omsättning. Vid lika värden används högst omsättning, sedan
          lägst orderboks-id.
        </p>
        <p>
          Modellerna är fasta regler. En nyhet mäts efter när den blev känd och säger inget om
          riktningen. Grunddata och trend prövas här på ett kort intervall, separat från långsiktig
          värdering.
        </p>
        <p>
          Alla utfall börjar mätas tre minuter efter låsning. Första avslut inom 90 sekunder, sedan
          ett avslut 180–270 sekunder senare. Uppföljningen väntar ytterligare 20 minuter på
          fördröjda uppgifter. Saknade avslut förblir omätbara.
        </p>
      </details>
    </main>
  );
}
