import { useState } from "react";
import {
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  Pin,
  RefreshCw,
  Star,
} from "lucide-react";
import { date, pct, time, tone } from "./data";
import { setting, remember } from "./library";
import { alignedDay, price } from "./workflow";
import type { Security } from "./stockholm";
import {
  Bar,
  Feedback,
  Head,
  Link,
  Warning,
  eventNames,
  stamp,
  today,
  useRead,
  type Events,
  type ScreenProps,
} from "./insights";
type Home = {
  now: number;
  last: number | null;
  started: number;
  warning: boolean;
  prior: Pick<Security, "book" | "ticker" | "price" | "time" | "companyId" | "report">[];
  lastPrices: number | null;
  global: Events;
  mine: Events | null;
  cases: {
    book: string;
    companyId: string | null;
    name: string;
    ticker: string;
    reviewOn: string;
    at: number;
  }[];
  study?: {
    id: number;
    state: string;
    days: number;
    planned: number;
    next: number | null;
    decisionUntil: number | null;
    followUntil: number | null;
    rule: string;
    frames: number;
    steps: number;
    done: number;
    sample?: { day: string; done: number; measured: number; pending: number } | null;
    last: number | null;
  };
  current: { n: number; done: number };
  lastModel?: { day: string; state: string };
  brief?: {
    lastAI: number | null;
    report: { paired: number; chosen: number; pending: number; done: number; missing: number };
  };
};

export default function DayHome({
  showExample,
  resume,
  inspectDay,
  board,
  favorites,
  go,
  running,
  revision,
  online,
  listError,
  sourcesFailed,
}: ScreenProps & {
  showExample: () => void;
  resume: () => void;
  inspectDay: (run: number, day: string) => void;
  online?: boolean;
  listError: boolean;
  sourcesFailed: boolean;
}) {
  const [first, select] = useState(setting("startPage") !== "market");
  const [saveError, fail] = useState(false);
  const {
    data: d,
    error,
    refresh,
  } = useRead<Home>(
    "day",
    { books: favorites.ids },
    revision + "-" + board?.fetched,
    !!online,
    30000,
  );
  const all = board?.rows ?? [],
    byBook = new Map(all.map((r) => [r.book, r]));
  const xsto = all.filter((r) => r.venue === "XSTO");
  const aligned = alignedDay(xsto);
  const valid = xsto.filter((r) => aligned.fresh(r) && r.day != null);
  const up = valid.filter((r) => r.day! > 0).length,
    down = valid.filter((r) => r.day! < 0).length;
  const now = d?.now ?? Date.now(),
    day = today(now);
  const saved = favorites.ids.flatMap((b) => (byBook.has(b) ? [byBook.get(b)!] : []));
  const last = new Map(d?.prior.map((r) => [r.book, r]));
  const marked = saved
    .map((row) => {
      const old = last.get(row.book);
      const delta =
        old &&
        old.ticker === row.ticker &&
        old.companyId === row.companyId &&
        old.price &&
        row.price &&
        row.time &&
        old.time &&
        row.time >= old.time
          ? 100 * (row.price / old.price - 1)
          : null;
      return { row, delta };
    })
    .sort(
      (a, b) =>
        Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0) || Number(a.row.book) - Number(b.row.book),
    );
  const reports = (favorites.ids.length ? saved : xsto).filter((r) => r.report && r.report >= day);
  const agenda = [
    ...(d?.cases ?? []).map((r) => ({
      book: r.book,
      name: r.name,
      when: r.reviewOn,
      review: true,
      turnover: 0,
      tool: "deep",
      label: "Följ upp tes",
    })),
    ...reports.map((r) => ({
      book: r.book,
      name: r.name,
      when: r.report!,
      review: false,
      turnover: r.turnover ?? 0,
      tool: r.venue === "XSTO" && r.currency === "SEK" ? "deep" : "current",
      label:
        last.get(r.book)?.report && last.get(r.book)?.report !== r.report
          ? "Rapport · nytt datum"
          : "Rapport",
    })),
  ].sort(
    (a, b) =>
      a.when.localeCompare(b.when) ||
      Number(b.review) - Number(a.review) ||
      b.turnover - a.turnover ||
      Number(a.book) - Number(b.book),
  );
  const news = [
    ...new Map(
      [...(d?.mine?.rows ?? []), ...(d?.global.rows ?? [])].map((e) => [e.id, e]),
    ).values(),
  ];
  const check = d?.cases.filter((r) => r.reviewOn <= day) ?? [];
  const study = d?.study;
  const system = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return (
    <main className="insight i-home">
      <Bar
        title="Min dag"
        meta={
          <>
            {system.format(now)} · {d?.last ? "Sedan " + stamp(d.last) : "Senaste dygnet"}
          </>
        }
      >
        <button className="outline" onClick={showExample}>
          Räkneexempel
        </button>
        {!running && online && (
          <button className="primary" onClick={resume}>
            Starta flödet
          </button>
        )}
        <button
          className="i-pin"
          title="Växla mellan Min dag och Marknad vid start"
          aria-pressed={first}
          onClick={() => {
            const ok = remember("startPage", first ? "market" : "day");
            if (ok) select(!first);
            fail(!ok);
          }}
        >
          {first ? <Check /> : <Pin />}
          {first ? "Öppnas vid start" : "Använd som startsida"}
        </button>
        <button className="outline" aria-label="Uppdatera Min dag" onClick={refresh}>
          <RefreshCw />
        </button>
      </Bar>
      {(saveError || d?.warning) && (
        <Warning>
          {saveError
            ? "Startvyn kunde inte sparas."
            : "Alla observationer kunde inte sparas. Kontrollera datamappen innan du tolkar utfallet."}
        </Warning>
      )}
      {(!running || board?.stale || listError || online === false) && (
        <Warning>
          {online === false
            ? "Den lokala tjänsten är inte tillgänglig."
            : !running
              ? "Flödet är pausat. Du kan fortsätta arbeta med sparade uppgifter."
              : board
                ? "Listan gick inte att uppdatera. Senast sparade siffror visas."
                : "Marknadslistan kunde inte hämtas."}
        </Warning>
      )}
      {running && online && sourcesFailed && (
        <Warning>Minst en nyhetskälla saknar en ny uppdatering. Läs källstatus i Nyheter.</Warning>
      )}
      <section className="i-strip">
        <div className="i-wide-stat">
          <div>
            <b>Stockholmsbörsen</b>
            <small>
              {aligned.stamp
                ? date(aligned.stamp, true) +
                  " · " +
                  valid.length +
                  " av " +
                  xsto.length +
                  " aktieslag"
                : listError
                  ? "Saknar lista"
                  : "Inväntar lista"}
            </small>
          </div>
          <div className="i-gauge">
            <i style={{ width: (100 * up) / (valid.length || 1) + "%" }} />
            <b style={{ width: (100 * down) / (valid.length || 1) + "%" }} />
          </div>
          <div>
            <span className="gain">{valid.length ? up : "–"} upp</span>
            <small>{valid.length ? valid.length - up - down : "–"} oförändrade</small>
            <span className="loss">{valid.length ? down : "–"} ned</span>
          </div>
        </div>
        <button onClick={() => go("events", "")}>
          <small>Nyinkommet</small>
          <strong>{d?.global.count ?? "–"}</strong>
          <small>{d ? (d.mine?.count ?? 0) : "–"} för din lista</small>
        </button>
        <button onClick={() => go("deep", check[0]?.book ?? "")}>
          <small>Teser att följa upp</small>
          <strong>{d ? check.length : "–"}</strong>
          <small>
            {d?.cases.length === 1 ? "1 sparat bolag" : (d?.cases.length ?? "–") + " sparade bolag"}
          </small>
        </button>
        <button onClick={() => go("rounds")}>
          <small>Modelltest</small>
          <strong>{d ? d.current.done + " / " + d.current.n : "–"}</strong>
          <small>omgångar avslutade</small>
        </button>
      </section>
      {!d && !!online && <Feedback error={error} retry={refresh} />}
      <div className="i-columns">
        <div className="i-stack">
          <section className="i-card">
            <Head title="Min lista">
              <Link onClick={() => go("list", "")}>Redigera lista</Link>
            </Head>
            {marked.length ? (
              <>
                <div className="i-scroll">
                  <table aria-label="Sedan senaste besöket">
                    <thead>
                      <tr>
                        <th>Aktie</th>
                        <th>Senast</th>
                        <th>Dag</th>
                        <th>Sedan sist</th>
                        <th>Avslut</th>
                      </tr>
                    </thead>
                    <tbody>
                      {marked.slice(0, 8).map(({ row: r, delta }) => (
                        <tr key={r.book}>
                          <td>
                            <button className="i-name" onClick={() => go("current", r.book)}>
                              {r.name}
                            </button>
                          </td>
                          <td>
                            {price(r.price)} <small>{r.currency}</small>
                          </td>
                          <td className={tone(r.day)}>{pct(r.day)}</td>
                          <td className={tone(delta)}>{pct(delta)}</td>
                          <td>
                            <small>
                              {r.time
                                ? today(r.time) === day
                                  ? time(r.time)
                                  : date(r.time, true)
                                : "–"}
                            </small>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <small className="i-foot">
                  {d?.lastPrices
                    ? "Sedan sist jämför med listan från " +
                      stamp(d.lastPrices) +
                      ". Kurserna är ojusterade."
                    : "Förändring sedan sist visas efter nästa besök."}
                </small>
              </>
            ) : favorites.ids.length ? (
              <p className="i-foot">
                {board
                  ? "Ingen match i den inlästa listan."
                  : "Inväntar kurser för dina sparade aktier."}
              </p>
            ) : (
              <div className="i-empty">
                <Star />
                <p>
                  Stjärnmärk aktier i Marknad för att se kursförändringar, nyheter och rapportdatum
                  här.
                </p>
                <Link onClick={() => go("browse", "")}>Hitta aktier</Link>
              </div>
            )}
            {board && favorites.ids.length > saved.length && (
              <small className="i-foot">
                {favorites.ids.length - saved.length} saknas i den svenska listan.
              </small>
            )}
          </section>
          <section className="i-card">
            <Head title="Sedan sist">
              <Link onClick={() => go("events", "")}>Hela arkivet</Link>
            </Head>
            {news.slice(0, 6).map((e) => (
              <button
                key={e.id}
                className="i-story"
                onClick={() => go("events", e.book ?? "", e.id)}
              >
                <div>
                  <small>{stamp(e.seen)}</small>
                  <span className="i-tag">{eventNames[e.kind]}</span>
                </div>
                <div>
                  <b>{e.title}</b>
                  <small>
                    {e.source}
                    {e.book && favorites.ids.includes(e.book) ? " · Min lista" : ""}
                    {e.revision ? " · Uppdaterad" : ""}
                  </small>
                </div>
                <ChevronRight />
              </button>
            ))}
            {d && !news.length && (
              <div className="i-empty">
                <Bell />
                <p>
                  Inga nya rubriker har registrerats sedan förra besöket. Tidigare händelser finns i
                  arkivet.
                </p>
              </div>
            )}
          </section>
        </div>
        <div className="i-stack">
          <section className="i-card">
            <Head title="Nästa hållpunkter">
              <CalendarDays />
            </Head>
            {agenda.slice(0, 5).map((r) => (
              <button
                className="i-row"
                key={r.book + (r.review ? "t" : "r")}
                onClick={() => go(r.tool, r.book)}
              >
                <span>
                  {r.name}
                  <small>{r.label}</small>
                </span>
                <b className={r.review && r.when <= day ? "warn" : ""}>{date(r.when, true)}</b>
              </button>
            ))}
            {d && board && !agenda.length && (
              <p className="i-foot">Inga kommande datum i det inlästa urvalet.</p>
            )}
            <small className="i-foot">
              {favorites.ids.length
                ? "Rapportdatum för din lista"
                : "Kommande rapporter på Stockholmsbörsen"}{" "}
              · preliminärt
            </small>
          </section>
          <section className="i-card">
            <Head title="Strategiprovet">
              <Link onClick={() => go("lab")}>Laboratorium</Link>
            </Head>
            {study ? (
              <div className="i-content">
                <div className="i-line">
                  <b>{study.rule}</b>
                  <span>
                    {study.followUntil && !running ? "Uppdateringar pausade" : study.state}
                  </span>
                </div>
                <progress
                  value={study.days}
                  max={study.planned}
                  aria-label="Dagar med observationer"
                />
                <p>
                  {study.planned === 1
                    ? study.days
                      ? "Data från en handelsdag."
                      : "Väntar på första handelsdagen."
                    : study.days + " av " + study.planned + " dagar har data."}{" "}
                  {study.done} av {study.steps} beslut är uppföljda.
                </p>
                <small>
                  {study.state === "Planerat" && study.next
                    ? "Nästa start " + stamp(study.next)
                    : "Senaste lista " + stamp(study.last)}
                </small>
                {study.followUntil && study.decisionUntil && (
                  <p className="i-session-hours">
                    {now <= study.decisionUntil
                      ? "Nya beslut till " + time(study.decisionUntil) + ". "
                      : "Dagens beslut är låsta. "}
                    Håll appen öppen med publika uppdateringar till {time(study.followUntil)}.
                  </p>
                )}
                {study.followUntil && !running ? (
                  <Warning>Fortsätt uppdatera i Marknad för att få med kommande listor.</Warning>
                ) : (
                  study.followUntil &&
                  (!study.last || now - study.last > 150000) && (
                    <Warning>
                      Senaste listan i strategiprovet saknas eller är äldre än 2½ minut.
                    </Warning>
                  )
                )}
              </div>
            ) : (
              <p className="i-foot">
                {d ? "Lås en regel och följ kommande handelsdagar." : "Provet har inte lästs in."}
              </p>
            )}
            {study?.sample && (
              <button className="i-row" onClick={() => inspectDay(study.id, study.sample!.day)}>
                <span>
                  Datakvalitet · {date(study.sample.day, true)}
                  <small>
                    {study.sample.done
                      ? study.sample.measured +
                        " av " +
                        study.sample.done +
                        " uppföljda val är mätbara"
                      : "Väntar på första utfallet"}
                  </small>
                </span>
                <ArrowRight />
              </button>
            )}
            <button className="i-row" onClick={() => go("replay")}>
              <span>Spela upp en handelsdag</span>
              <ArrowRight />
            </button>
          </section>
          <section className="i-card">
            <Head title="AI och uppföljning">
              <Link onClick={() => go("rounds")}>Jämför modeller</Link>
            </Head>
            <div className="i-content">
              <p>
                {d?.brief?.report.paired
                  ? d.brief.report.chosen +
                    " av " +
                    d.brief.report.paired +
                    " mätbara rörelser valdes i briefen."
                  : "Inga färdiga jämförelser från startbriefen ännu."}
              </p>
              <small>
                {d?.lastModel
                  ? "Senaste modellförsöket " +
                    date(d.lastModel.day) +
                    " · " +
                    (d.lastModel.state === "accepted" ? "svar i tid" : "inget godkänt svar")
                  : "Modelltestet använder AI först när du väljer det."}
              </small>
            </div>
          </section>
        </div>
      </div>
      <div className="i-small-line">
        <Clock3 />
        Publik lista {stamp(board?.fetched)} · Realtid ej bekräftad · Hämtning kräver öppen
        terminal.
      </div>
    </main>
  );
}
