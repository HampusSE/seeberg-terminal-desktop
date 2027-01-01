import { useState } from "react";
import { ChevronRight, RefreshCw } from "lucide-react";
import { desk, Head, Warning, Metric } from "./insights";
import { date, time, num } from "./data";
type Breadth = {
  actual: number | null;
  expected: number | null;
  difference: number | null;
  n: number;
};
type Panel = { now: number; end: number; day: string; rule: string; planned: number } & (
  | {
      state: "learning" | "empty";
    }
  | ({
      state: "ready";
      training: number;
      group: { rule: string; gain: number }[];
      days: number;
      rows: ({
        finished: boolean;
        day: string;
        over: number;
        equal: number;
        under: number;
      } & Breadth)[];
    } & Breadth)
);
const diff = (n: number | null) =>
  n === null ? "–" : (n >= 0.005 ? "+" : "") + num(Math.abs(n) < 0.005 ? 0 : n, 2);
export function RulePanel({ run }: { run: number }) {
  const [result, set] = useState<Panel>();
  const [failed, note] = useState("");
  const [busy, wait] = useState(false);
  const [show, expand] = useState(false);
  async function read() {
    if (busy) return;
    expand(true);
    wait(true);
    note("");
    try {
      set(await desk<Panel>("panel", { run }));
    } catch (e) {
      set(undefined);
      note(typeof e === "string" ? e : "Regelvalen kunde inte kontrolleras.");
    } finally {
      wait(false);
    }
  }
  return (
    <section className="i-card q-panel" aria-label="Spridning för tolv regler">
      <button
        className="i-row"
        aria-expanded={show}
        onClick={() => (show ? expand(false) : void read())}
      >
        <span>
          <b>Hur många olika aktier väljer tolv regler?</b>
          <small>Jämför ett fast urval med lottade grupper · Bara aktieval</small>
        </span>
        <ChevronRight className={show ? "q-turn" : ""} />
      </button>
      {show && (
        <>
          {busy && (
            <p className="i-content" role="status">
              Räknar om regelvalen lokalt…
            </p>
          )}
          {failed && <Warning>{failed}</Warning>}
          {!busy && result && (
            <>
              <Head title={"Första dagen · " + date(result.day)}>
                <small>
                  Beräknad {date(result.now, true)} kl. {time(result.now)}
                </small>
                <button className="outline" aria-label="Uppdatera regelgruppen" onClick={read}>
                  <RefreshCw />
                </button>
              </Head>
              {result.state === "learning" ? (
                <p className="i-foot">
                  Första dagen används för att välja tolv regler. Gruppen kan räknas ut från kl.{" "}
                  {time(result.end)} den {date(result.day, true)}. Inga utfall behövs.
                </p>
              ) : result.state === "empty" ? (
                <p className="i-foot">
                  Det saknas beslut från första dagen. Ingen annan dag får ta dess plats i
                  efterhand.
                </p>
              ) : (
                result.state === "ready" && (
                  <>
                    <div className="i-content">
                      <p>
                        Gruppen börjar med {result.rule}. Varje ny regel valdes för att den
                        tillförde ett annat aktieslag vid så många av de första {result.training}{" "}
                        besluten som möjligt.
                      </p>
                      <div className="q-rules" aria-label="Valda regel-id">
                        {result.group.map(({ rule, gain }) => (
                          <span key={rule}>
                            {rule} <small>+{gain}</small>
                          </span>
                        ))}
                      </div>
                      <small>
                        Plustecknet visar vid hur många beslut regeln tillförde en aktie under
                        första dagen. Vid lika antal väljs lägst regel-id. Utfallet mäts först från
                        dag två.
                      </small>
                    </div>
                    {result.days > 0 && (
                      <div className="i-metrics">
                        <Metric
                          name="Gruppen"
                          amount={num(result.actual)}
                          meta="olika aktier per beslut"
                        />
                        <Metric
                          name="Lottning"
                          amount={num(result.expected)}
                          meta="förväntat antal"
                        />
                        <Metric
                          name="Skillnad"
                          amount={diff(result.difference)}
                          meta="lika vikt per dag"
                        />
                        <Metric
                          name="Jämförda dagar"
                          amount={result.days}
                          meta={num(result.n, 0) + " beslut"}
                        />
                      </div>
                    )}
                    {result.rows.length > 0 ? (
                      <div className="i-scroll">
                        <table aria-label="Regelgruppens bredd per dag">
                          <thead>
                            <tr>
                              <th>Dag</th>
                              <th>Beslut</th>
                              <th>Grupp</th>
                              <th>Lottning</th>
                              <th>Skillnad</th>
                              <th>Över / lika / under</th>
                            </tr>
                          </thead>
                          <tbody>
                            {result.rows
                              .slice()
                              .reverse()
                              .map((x) => (
                                <tr key={x.day}>
                                  <td>
                                    {date(x.day, true)}
                                    {!x.finished && " · Pågår"}
                                  </td>
                                  <td>{x.n}</td>
                                  <td>{num(x.actual)}</td>
                                  <td>{num(x.expected)}</td>
                                  <td>{diff(x.difference)}</td>
                                  <td>
                                    {x.over} / {x.equal} / {x.under}
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="i-foot">
                        {result.planned === 1
                          ? "Endagsprovet har ingen separat jämförelsedag."
                          : "Ingen senare handelsdag har börjat ännu."}
                      </p>
                    )}
                    <p className="i-foot">
                      Varje grupp har {result.rule} och elva andra regler. Vi räknar ut den exakta
                      förväntan för elva dragningar utan återläggning. Alla beslut ingår, oavsett om
                      kursen gick att följa upp. Snittet utgår från avslutade dagar med beslut, även
                      delar av dagar. Bredden säger inget om avkastning eller risk.
                    </p>
                  </>
                )
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
