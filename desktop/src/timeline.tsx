import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
  Search,
  X,
  ScanSearch,
} from "lucide-react";
import { date, pct, time, tone, readArticle, type Go } from "./data";
import { Companies } from "./chat-context";
import { stockholmMinute } from "./workflow";
import {
  Bar,
  Feedback,
  Head,
  Warning,
  budget,
  eventNames,
  stamp,
  useRead,
  value,
  type Fact,
  type Events,
  type ScreenProps,
  type EventStudy,
  type ReactionStats,
} from "./insights";

const periods = [
  ["m5", "5 min"],
  ["m30", "30 min"],
  ["d1", "1 dag"],
  ["d5", "5 dagar"],
] as const;
type Period = (typeof periods)[number][0];
function Study({
  data,
  period,
  setPeriod,
}: {
  data: EventStudy;
  period: Period;
  setPeriod: (key: Period) => void;
}) {
  const cells = (row: ReactionStats) => (
    <>
      <td>
        {row.n} / {row.total}
      </td>
      <td>{row.days}</td>
      <td className={tone(row.median)}>{pct(row.median)}</td>
      <td>
        <span className="gain">{row.up}</span> / {row.flat} /{" "}
        <span className="loss">{row.down}</span>
      </td>
      <td className={tone(row.relative)}>{value(row.relative, " pp")}</td>
      <td>
        {row.beat} / {row.paired}
      </td>
    </>
  );
  return (
    <section className="i-card i-study">
      <Head title="Kursreaktioner i urvalet">
        <div className="i-switch">
          {periods.map(([k, label]) => (
            <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>
              {label}
            </button>
          ))}
        </div>
      </Head>
      {!!data.n && (
        <div className="i-scroll">
          <table aria-label="Kursreaktioner per typ av händelse">
            <thead>
              <tr>
                <th>Händelse</th>
                <th>Använda / alla</th>
                <th>Dagar</th>
                <th>Median</th>
                <th>Upp / lika / ned</th>
                <th>Mot andra</th>
                <th>Högre / par</th>
              </tr>
            </thead>
            <tbody>
              {data.groups.length > 1 &&
                data.groups.map((row) => (
                  <tr key={row.kind}>
                    <td>{eventNames[row.kind]}</td>
                    {cells(row)}
                  </tr>
                ))}
              <tr>
                <td>
                  <b>Hela urvalet</b>
                </td>
                {cells(data)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <small className="i-foot">
        Alla sidor · Ingår {data.n} av {data.total} · Överlappar {data.overlap} · Utan mätbart
        utfall {data.missing}.
        {data.n
          ? " Rörelserna är ojusterade. Samvariation visar inget orsakssamband."
          : " Ett mätbart utfall kräver ett säkerställt aktieslag och två senare avslut."}
      </small>
      <details className="i-guide">
        <summary>Så räknas jämförelsen</summary>
        <p>
          För samma bolag räknas det första mätbara tidsfönstret. Senare fönster som börjar innan
          det tar slut hoppas över. Vid lika starttid avgör mottagningstid och sedan händelse-id.
          Dagar räknas på startkursens datum.
        </p>
        <p>
          Mot andra visar medianen av skillnaderna i procentenheter. Varje aktie jämförs med
          medianrörelsen för andra bolag på Stockholmsbörsen i samma två listor. Högre räknar hur
          ofta aktien gick bättre än den jämförelsen.
        </p>
        <p>
          Vi väljer ett aktieslag per annat bolag i kronor, högst omsättning vid start och sedan
          lägst orderboks-id. Båda avsluten får ligga högst 90 sekunder före aktiens respektive
          avslut. Minst 20 andra bolag och 60 % av starturvalet måste gå att följa. Det här är inget
          börsindex.
        </p>
      </details>
    </section>
  );
}
const lag = (a: number, b: number) => {
  const n = Math.floor((b - a) / 1000);
  return n < 60
    ? n + " s"
    : n < 3600
      ? Math.floor(n / 60) + " min"
      : n < 86400
        ? Math.floor(n / 3600) + " h " + (Math.floor(n / 60) % 60) + " min"
        : Math.floor(n / 86400) + " dygn";
};
function Detail({ e, go }: { e: Fact; go: Go }) {
  const start = e.rx.start;
  const article =
    e.url &&
    (!e.url.includes("www.avanza.se/") || /www\.avanza\.se\/(placera|nyheter)\//.test(e.url));
  return (
    <section className="i-card i-context">
      <div className="i-content">
        <small className="i-tag">
          {e.source} · {eventNames[e.kind]}
          {e.revision ? " · Rättelse eller uppdatering" : ""}
        </small>
        <h3>{e.title}</h3>
        {e.text && <p>{e.text}</p>}
        <dl className="i-key">
          <div>
            <dt>Publicerad</dt>
            <dd>{e.published ? stamp(e.published) : "Tid saknas"}</dd>
          </div>
          {e.changed && e.changed !== e.published && (
            <div>
              <dt>Uppdaterad</dt>
              <dd>{stamp(e.changed)}</dd>
            </div>
          )}
          <div>
            <dt>Först mottagen</dt>
            <dd>{stamp(e.seen)}</dd>
          </div>
          {e.changed && (
            <div>
              <dt>Fördröjning</dt>
              <dd>{lag(e.changed, e.seen)}</dd>
            </div>
          )}
        </dl>
        {e.nameHit && (
          <Warning>
            Namnträff i rubriken. Kontrollera avsändaren. Ingen automatisk kursjämförelse.
          </Warning>
        )}
        <div className="i-actions">
          {article && (
            <button className="outline" onClick={() => void readArticle(e.url!)}>
              Läs källa <ExternalLink />
            </button>
          )}
          {e.book && (
            <button className="outline" onClick={() => go("current", e.book!)}>
              Öppna aktien
            </button>
          )}
          {e.book && !e.nameHit && (
            <button
              className="outline"
              onClick={() =>
                go(
                  "analyse",
                  e.book!,
                  [e.source, e.title, "Mottagen " + new Date(e.seen).toISOString()].join(" · "),
                  "catalyst",
                )
              }
            >
              Till AI-chatten
            </button>
          )}
        </div>
      </div>
      {e.book && !e.nameHit && (
        <>
          <Head title="Efter mottagningen" />
          <div className="i-content">
            {start ? (
              <>
                <p>
                  Första observerade avslut {stamp(start.time)} på {budget(start.price)}. Mottaget{" "}
                  {stamp(start.received)}.
                </p>
                <dl className="i-key">
                  {periods.map(([k, label]) => {
                    const mark = e.rx[k];
                    return (
                      <div key={k}>
                        <dt>
                          {label}
                          {mark && <small> · {stamp(mark.time)}</small>}
                        </dt>
                        <dd className={tone(mark?.move)}>
                          {mark ? pct(mark.move) : "Ej uppmätt"}
                          {mark?.market && (
                            <small>
                              {" "}
                              · {value(mark.market.relative, " pp")} mot {mark.market.n} bolag
                            </small>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
                <small>
                  {e.rx.onePct
                    ? "Första observerade rörelsen på minst 1 % efter " +
                      lag(start.time, e.rx.onePct.time) +
                      "."
                    : "Ingen rörelse på minst 1 % observerad inom 30 minuter än."}
                </small>
              </>
            ) : (
              <p>
                Ingen godkänd startkurs. Första avslutet ska ligga inom fem minuter efter mottagning
                eller nästa öppning.
              </p>
            )}
            <small>Avslut kan vara fördröjda. Rörelsen visar inget orsakssamband.</small>
          </div>
        </>
      )}
      <small className="i-foot">Händelse {e.id}</small>
    </section>
  );
}
export default function Timeline({
  initial,
  initialId,
  board,
  go,
  favorites,
  revision,
  running,
}: ScreenProps & { initial: string; initialId?: string }) {
  const [book, pick] = useState(initial),
    [only, focus] = useState(initialId),
    [mine, follow] = useState(false);
  const [index, show] = useState(0),
    [chosen, select] = useState("");
  const [study, compare] = useState(false),
    [period, setPeriod] = useState<Period>("m30");
  const [query, search] = useState(""),
    [kind, type] = useState(""),
    [panel, open] = useState(false);
  const [when, until] = useState(""),
    [cut, freeze] = useState<number>(),
    [wrong, warn] = useState("");
  const row = board?.rows.find((r) => r.book === book);
  const args = only
    ? { id: only }
    : {
        cut,
        books: book ? [book] : mine ? favorites.ids : [],
        kind: kind || undefined,
        query,
        page: index,
        period: study ? period : undefined,
      };
  const { data, error, refresh } = useRead<Events>(
    "events",
    args,
    revision + "-" + board?.fetched,
    true,
    cut || only || index ? 0 : 30000,
  );
  const item = data?.rows.find((e) => e.id === chosen) ?? data?.rows[0];
  const reset = () => {
    show(0);
    focus(undefined);
    select("");
  };
  function apply() {
    const t = stockholmMinute(when);
    if (when && (!t || t > Date.now())) {
      warn("Välj en passerad och entydig minut i Stockholm.");
      return;
    }
    reset();
    warn("");
    freeze(t ?? undefined);
  }
  return (
    <main className="insight i-timeline">
      <Bar
        title="Händelsearkiv"
        meta={<>Lokalt sparade källor · Senast mottagna först{!running ? " · Flöde pausat" : ""}</>}
      >
        {!only && (
          <button className="outline" aria-pressed={study} onClick={() => compare(!study)}>
            Jämför reaktioner
          </button>
        )}
        <button className="outline" onClick={refresh}>
          Uppdatera
        </button>
      </Bar>
      {only ? (
        <div className="i-actions">
          <button
            className="outline"
            onClick={() => {
              reset();
              pick("");
            }}
          >
            <ChevronLeft /> Hela arkivet
          </button>
          {book && (
            <button className="outline" onClick={reset}>
              Alla för {row?.ticker ?? "aktien"}
            </button>
          )}
        </div>
      ) : (
        <div className="i-filter">
          <label className="i-search">
            <Search />
            <input
              placeholder="Sök rubrik eller källa"
              aria-label="Sök i arkivet"
              maxLength={80}
              value={query}
              onChange={(e) => {
                reset();
                search(e.target.value);
              }}
            />
          </label>
          <select
            aria-label="Typ av händelse"
            value={kind}
            onChange={(e) => {
              reset();
              type(e.target.value);
            }}
          >
            <option value="">Alla händelser</option>
            {Object.entries(eventNames).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
          <button className="outline" onClick={() => open(true)}>
            <ScanSearch />
            {book ? (row?.name ?? book) : "Välj bolag"}
          </button>
          {book ? (
            <button
              aria-label="Rensa valt bolag"
              className="outline"
              onClick={() => {
                reset();
                pick("");
              }}
            >
              <X />
            </button>
          ) : (
            <button
              className="outline"
              disabled={!favorites.ids.length}
              aria-pressed={mine}
              onClick={() => {
                reset();
                follow(!mine);
              }}
            >
              Min lista
            </button>
          )}
          <form
            className="i-actions"
            onSubmit={(e) => {
              e.preventDefault();
              apply();
            }}
          >
            <input
              aria-label="Bryttid i Stockholm"
              type="datetime-local"
              value={when}
              onChange={(e) => until(e.target.value)}
            />
            <button className="outline" disabled={!when}>
              <Clock3 />
              Visa då
            </button>
            {(cut || wrong) && (
              <button
                type="button"
                className="outline"
                onClick={() => {
                  reset();
                  warn("");
                  until("");
                  freeze(undefined);
                }}
              >
                Nu
              </button>
            )}
          </form>
        </div>
      )}
      {wrong && <Warning>{wrong}</Warning>}
      {cut && (
        <Warning>
          Visar bara vad terminalen visste {stamp(cut)}. Bolagssidan och en ny AI-fråga kan
          innehålla nyare uppgifter.
        </Warning>
      )}
      {panel && (
        <Companies
          allowPrevious
          title="Filtrera på aktieslag"
          book={book}
          rows={[]}
          board={board}
          close={() => open(false)}
          choose={(id) => {
            reset();
            pick(id);
            follow(false);
            open(false);
          }}
        />
      )}
      {study && data?.study && <Study data={data.study} period={period} setPeriod={setPeriod} />}
      {!data ? (
        <Feedback error={error} retry={refresh} />
      ) : (
        <div className="i-columns">
          <section className="i-card">
            <Head title={data.count === 1 ? "1 händelse" : data.count + " händelser"}>
              {data.count > data.limit && (
                <div className="i-actions">
                  <button
                    disabled={!index}
                    aria-label="Föregående händelser"
                    onClick={() => {
                      select("");
                      show(index - 1);
                    }}
                  >
                    <ChevronLeft />
                  </button>
                  <small>
                    {index + 1} / {Math.ceil(data.count / data.limit)}
                  </small>
                  <button
                    aria-label="Nästa händelser"
                    disabled={(index + 1) * data.limit >= data.count}
                    onClick={() => {
                      select("");
                      show(index + 1);
                    }}
                  >
                    <ChevronRight />
                  </button>
                </div>
              )}
            </Head>
            {data.rows.length ? (
              <div className="i-list">
                {data.rows.map((e) => (
                  <button
                    key={e.id}
                    className="i-story"
                    aria-pressed={e.id === item?.id}
                    onClick={() => select(e.id)}
                  >
                    <div>
                      <b>{time(e.seen, true)}</b>
                      <small>{date(e.seen, true)}</small>
                    </div>
                    <div>
                      <b>{e.title}</b>
                      <small>
                        {eventNames[e.kind]} · {e.ticker || e.source}
                        {e.revision ? " · Ändrad" : ""}
                      </small>
                    </div>
                    {e.rx[study ? period : "m30"] ? (
                      <span className={tone(e.rx[study ? period : "m30"]?.move)}>
                        {pct(e.rx[study ? period : "m30"]?.move)}
                        <small>
                          {study
                            ? data.study?.used.includes(e.id)
                              ? "Medräknad"
                              : "Överlappar"
                            : "30 min"}
                        </small>
                      </span>
                    ) : (
                      <ChevronRight />
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <p className="i-foot">
                Inga händelser i urvalet. Ändra filter eller öppna bolaget för att läsa nya
                rubriker.
              </p>
            )}
          </section>
          {item && <Detail e={item} go={go} />}
        </div>
      )}
      <details className="i-guide">
        <summary>Så samlas händelser och kurser in</summary>
        <p>
          Arkivet sparar upp till 100 000 poster i 365 dagar. Det bygger på lästa publika rubriker,
          rapportutdrag, börsmeddelanden och makrokällor. Undantag kan finnas för rättelser, saknade
          källor och tid då terminalen varit stängd. Rubriktyp är en automatisk tolkning.
        </p>
        <p>
          Avanzas blankningsandel jämförs när en ny lista kommer in. Hämta uppgifter från
          Finansinspektionen i Bolagsanalys. Varje registerutdrag är en ögonblicksbild.
        </p>
        <p>
          Kursen måste vara mottagen inom 20 minuter från avslutet. Efter första avslut godtas högst
          tre minuters avvikelse framåt för 5 och 30 minuter, och fem minuter vid samma klockslag
          efter 1 och 5 handelsdagar. Kurserna är ojusterade.
        </p>
      </details>
    </main>
  );
}
