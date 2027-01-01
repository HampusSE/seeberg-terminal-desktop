import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { date, time, num, tone } from "./data";
import { Feedback, Head, Metric, Warning, useRead } from "./insights";
import { RulePanel } from "./rule-panel";
type Stats = {
  total: number;
  done: number;
  pending: number;
  n: number;
  missing: number;
  move: number | null;
  control: number | null;
  edge: number | null;
  above: number;
};
type Session = {
  day: string;
  first: number | null;
  last: number | null;
  frames: number;
  finished: boolean;
  until: number;
  started: boolean;
  ended: boolean;
  partial: boolean;
  cancelled: boolean;
  late: boolean;
  short: boolean;
  gaps: number;
  all: Stats;
  spaced: Stats;
};
type Balance = {
  days: number;
  partial: number;
  points: number;
  done: number;
  beat: number;
  flat: number;
  move: number | null;
  control: number | null;
  edge: number | null;
  median: number | null;
  weighted: number | null;
  strongest: string | null;
  weakest: string | null;
  low: number | null;
  high: number | null;
};
type Result = {
  rule: string;
  from: number;
  now: number;
  planned: number;
  elapsed: number;
  stopped: boolean;
  rows: Session[];
  all: Balance;
  spaced: Balance;
};
const bp = (v: number | null) =>
  v == null ? "–" : (v >= 0.005 ? "+" : "") + num(Math.abs(v) < 0.005 ? 0 : v, 2) + " bp";
function status(d: Session) {
  if (d.cancelled) return "Avbrutet";
  if (!d.started) return "Planerad";
  if (d.ended && d.all.pending) return "Väntar på kontroll";
  if (!d.ended) return "Preliminär";
  if (!d.frames) return "Inga listor";
  if (!d.all.total) return "Inga beslut";
  if (d.partial) return "Del av dagen";
  return "Uppföljd";
}
export function Forward({
  run,
  revision,
  open,
}: {
  run: number;
  revision: string;
  open: (day: string) => void;
}) {
  const { data: d, error, refresh } = useRead<Result>("report", { run }, revision, true, 90000);
  const [sparse, pick] = useState(false),
    [future, show] = useState(false);
  if (!d) return <Feedback error={error} retry={refresh} />;
  const method = sparse ? "spaced" : "all";
  const b = d[method],
    opposite = sparse ? d.all : d.spaced;
  const next = d.rows.find((r) => !r.ended && !r.cancelled),
    remaining = d.rows.filter((r) => !r.started && !r.cancelled);
  const visible = [
    ...d.rows.filter((r) => r.started && !r.cancelled).reverse(),
    ...(future ? remaining : []),
  ];
  const complete = d.rows.filter((r) => r.finished);
  const noEvidence = complete.filter((r) => r[method].n === 0).length;
  const inFlight = d.rows.filter((r) => !r.finished && r.started && r[method].pending > 0).length;
  const signFlip =
    b.days >= 2 &&
    b.edge != null &&
    b.low != null &&
    b.high != null &&
    ((b.edge > 0 && b.low <= 0) || (b.edge < 0 && b.high >= 0));
  return (
    <>
      <div className="i-line q-filters">
        <div>
          <h3>Låst regel · {d.rule}</h3>
          <small>
            {date(d.from)}–{date(d.rows.at(-1)?.day)} · {d.elapsed} av {d.planned} dagar har
            passerat
          </small>
        </div>
        <div className="i-switch" role="group" aria-label="Beslut som räknas">
          <button aria-pressed={!sparse} onClick={() => pick(false)}>
            Alla beslut
          </button>
          <button aria-pressed={sparse} onClick={() => pick(true)}>
            Minst 6 min emellan
          </button>
        </div>
      </div>
      {d.stopped && (
        <Warning>
          Provet avslutades i förtid. Planerade dagar utan observationer kan inte återskapas.
        </Warning>
      )}
      {b.days > 0 ? (
        <div className="i-metrics">
          <Metric
            name="Över gruppen"
            amount={b.beat + " av " + b.days}
            meta={"dagar med mätbara val"}
          />
          <Metric name="Valets rörelse" amount={bp(b.move)} meta="före kostnader" />
          <Metric name="Jämförelsegrupp" amount={bp(b.control)} meta="samma beslut" />
          <Metric name="Skillnad mot gruppen" amount={bp(b.edge)} meta="lika vikt per dag" />
        </div>
      ) : (
        <section className="i-card q-early">
          <Head title="Inga färdiga dagar med mätbara val ännu" />
          <div className="i-content">
            <p>
              {next?.started && !d.stopped
                ? "Dagens siffror är preliminära tills alla beslut har följts upp, tidigast kl. " +
                  time(next.until) +
                  "."
                : "Dagssnittet kräver minst en avslutad dag med mätbara val."}{" "}
              Tabellen nedan visar vad som finns hittills.
            </p>
          </div>
        </section>
      )}
      <section className="i-card">
        <Head title="Dag för dag">
          <small>Före kostnader · 100 bp = 1 %</small>
        </Head>
        <div className="i-scroll">
          <table aria-label="Dag för dag">
            <thead>
              <tr>
                <th>Dag</th>
                <th>Status</th>
                <th>Mätbara av uppföljda</th>
                <th>Väntar</th>
                <th>{d.rule}</th>
                <th>Grupp</th>
                <th>Skillnad</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => {
                const a = s[method];
                return (
                  <tr key={s.day}>
                    <td>
                      {s.frames ? (
                        <button
                          className="i-name q-open"
                          onClick={() => open(s.day)}
                          aria-label={"Granska " + date(s.day)}
                        >
                          {date(s.day, true)} <ArrowUpRight />
                        </button>
                      ) : (
                        date(s.day, true)
                      )}
                    </td>
                    <td>
                      {status(s)}
                      {s.partial && !s.ended ? " · del av dagen" : ""}
                    </td>
                    <td>{a.done ? num(a.n, 0) + " av " + num(a.done, 0) : "–"}</td>
                    <td>{a.total ? a.pending : "–"}</td>
                    <td className={tone(a.move)}>{bp(a.move)}</td>
                    <td>{bp(a.control)}</td>
                    <td>{bp(a.edge)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!!remaining.length && (
          <button className="i-row" aria-expanded={future} onClick={() => show(!future)}>
            {future
              ? "Dölj kommande dagar"
              : "Visa " +
                remaining.length +
                " kommande " +
                (remaining.length === 1 ? "dag" : "dagar")}
            <span>
              {date(remaining[0].day, true)}–{date(remaining.at(-1)?.day, true)}
            </span>
          </button>
        )}
        <p className="i-foot">
          Välj datum för att granska de sparade avsluten. Tabellen använder bara{" "}
          {sparse
            ? "det första beslutet och därefter nästa minst sex minuter senare, även om något val inte gick att mäta."
            : "valen från den regel som låstes före provstart."}{" "}
          Väntande beslut ingår inte i mätbarheten.
        </p>
      </section>
      <RulePanel run={run} key={run} />
      <div className="i-columns">
        <section className="i-card">
          <Head title="Hur känsligt är resultatet?" />
          {b.days ? (
            <dl className="i-key">
              <div>
                <dt>Skillnad när alla dagar väger lika</dt>
                <dd>{bp(b.edge)}</dd>
              </div>
              <div>
                <dt>Median av dagarnas skillnader</dt>
                <dd>{bp(b.median)}</dd>
              </div>
              <div>
                <dt>Om varje mätbart beslut väger lika</dt>
                <dd>{bp(b.weighted)}</dd>
              </div>
              <div>
                <dt>
                  {sparse ? "Med alla beslut" : "Med minst sex minuter mellan beslut"} ·{" "}
                  {opposite.days} {opposite.days === 1 ? "dag" : "dagar"}
                </dt>
                <dd>{bp(opposite.edge)}</dd>
              </div>
              {b.days >= 2 && (
                <>
                  <div>
                    <dt>Utan bästa dagen · {date(b.strongest, true)}</dt>
                    <dd>{bp(b.low)}</dd>
                  </div>
                  <div>
                    <dt>Utan sämsta dagen · {date(b.weakest, true)}</dt>
                    <dd>{bp(b.high)}</dd>
                  </div>
                </>
              )}
            </dl>
          ) : (
            <div className="i-content">
              <p>
                När en dag är klar jämför vi mätningar med olika avstånd i tid. Efter två dagar kan
                du också se vad som händer om bästa eller sämsta dagen tas bort.
              </p>
            </div>
          )}
          {signFlip && (
            <Warning>
              Skillnaden kan byta tecken eller försvinna om en enskild dag tas bort.
            </Warning>
          )}
          {b.days === 1 && <p className="i-foot">En enda dag ger ingen jämförelse mellan dagar.</p>}
        </section>
        <section className="i-card">
          <Head title="Vilka dagar räknas?" />
          <dl className="i-key">
            <div>
              <dt>Mätbara val på färdiga dagar</dt>
              <dd>{b.done ? num(b.points, 0) + " av " + num(b.done, 0) : "–"}</dd>
            </div>
            <div>
              <dt>Ofullständiga dagar i snittet</dt>
              <dd>{b.days ? b.partial + " av " + b.days : "–"}</dd>
            </div>
            <div>
              <dt>Färdiga dagar utan mätvärde</dt>
              <dd>{noEvidence}</dd>
            </div>
            <div>
              <dt>Dagar som väntar på utfall</dt>
              <dd>{inFlight}</dd>
            </div>
          </dl>
          <p className="i-foot">
            Sen start, tidigt slut eller en lucka på över 90 sekunder markeras. En dag med mätvärden
            väger lika mycket även om bara delar av dagen finns med.
          </p>
        </section>
      </div>
      <details className="i-guide">
        <summary>Så räknar vi</summary>
        <p>
          För varje beslut jämför vi den valda aktiens rörelse med snittet av alla mätbara aktieslag
          i samma urval, inklusive valet. Minst två behövs. Vi tar först medelvärdet för varje
          avslutad dag och sedan snittet av dessa dagar. Dagar utan mätvärde blir aldrig nollor.
        </p>
        <p>
          Högst och lägst skillnad mot gruppen avgör vilken dag som prövas bort. Tidigaste datum
          avgör vid lika värden. Sexminutersurvalet görs om för varje dag före kontroll av utfall.
          Det kan omfatta andra dagar än huvudresultatet.
        </p>
        <p>
          Alla värden gäller observerade avslut i publika listor. En positiv skillnad kan uppstå
          även om den valda aktien har fallit. Courtage, spread och möjligheten att genomföra
          affären återstår att pröva.
        </p>
      </details>
    </>
  );
}
