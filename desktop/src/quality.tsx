import { useState, useRef } from "react";
import {
  ArrowRight,
  ChevronRight,
  ClipboardList,
  RefreshCw,
  Rewind,
  FileDown,
  FolderOpen,
} from "lucide-react";
import { date, time, num, type Go } from "./data";
import { Bar, Head, Warning, Feedback, Metric, Link, value, useRead, desk } from "./insights";
import {
  type Detail,
  type Reason,
  type Missing,
  explain,
  reasons,
  elapsed,
  clock,
} from "./quality-labels";
import "./quality.css";
import { Forward } from "./forward";
type Key = { day: string; run: number; rule: string };
type Tape = Key & { archive: boolean; ended: boolean; last: number; frames: number };
type Pick = { book: string; ticker: string; advances: number; measured: boolean | null };
type Row = Detail & {
  at: number;
  due: number;
  book: string;
  ticker: string;
  ageMs: number;
  shared: number;
  choices: number;
  eligible: number;
  separate: boolean;
  volume: Pick;
  activity: Pick;
};
type Pair = {
  n: number;
  done: number;
  pending: number;
  same: number;
  both: number;
  activityOnly: number;
  volumeOnly: number;
  neither: number;
  difference: number | null;
};
type Period = { slot: number; total: number; measured: number; missing: number; pending: number };
type Readout = Tape & {
  cut: number;
  now: number;
  first: number;
  close: number;
  gaps: { before: number; after: number }[];
  rows: Row[];
  periods: Period[];
  reasons: Record<Missing, number>;
  total: number;
  done: number;
  measured: number;
  pending: number;
  missing: number;
  next: number | null;
  nonOverlapping: number;
  medianAge: number | null;
  medianLag: number | null;
  coverage: number | null;
  diversity: {
    paths: number;
    chosen: number;
    settledChoices: number;
    votes: number;
    withPair: number;
    printPairs: number;
    topShare: number | null;
    matchedVotes: number;
    avgShared: number | null;
  };
  comparison: { version: string; all: Pair; spaced: Pair };
};
type Filter = Reason | "all" | "missing" | "separate";
type Play = (run: number, day: string, rule: string) => void;
const key = (d: { run: number; day: string }) => d.run + "@" + d.day;
const count = (n: number) => num(n, 0);
const names: Record<Filter, string> = {
  all: "Alla",
  ok: "Mätbara",
  missing: "Saknas",
  pending: "Väntar",
  separate: "Utan överlapp",
  ...reasons,
};
const half = 1800000;
const ratio = (n: number, total: number) => (total ? value((100 * n) / total, " %", 1) : "–");
const options = (q: Readout): Record<Filter, number> => ({
  all: q.total,
  ok: q.measured,
  missing: q.missing,
  pending: q.pending,
  separate: q.nonOverlapping,
  ...q.reasons,
});
const periodLabel = (slot: number) => time(slot) + "–" + time(slot + half);
const inGroup = (r: Row, f: Filter) =>
  f === "all" ||
  (f === "separate"
    ? r.separate
    : f === "missing"
      ? !["pending", "ok"].includes(r.reason)
      : r.reason === f);

function Overview({ q, inspect }: { q: Readout; inspect: (f: Filter, slot?: number) => void }) {
  const v = q.diversity;
  const ranked = (Object.keys(q.reasons) as Missing[]).sort((a, b) => q.reasons[b] - q.reasons[a]);
  return (
    <>
      <div className="i-columns">
        <section className="i-card">
          <Head title="Beslut under dagen">
            <Link onClick={() => inspect("all")}>Beslutslogg</Link>
          </Head>
          <div className="q-key">
            {(["ok", "missing", "pending"] as const).map((f) => (
              <button key={f} onClick={() => inspect(f)}>
                <i className={"q-dot q-" + f} />
                {names[f]} <b>{options(q)[f]}</b>
              </button>
            ))}
          </div>
          <div className="q-periods">
            {q.periods.map((p) => (
              <button
                key={p.slot}
                className="q-period"
                onClick={() => inspect("all", p.slot)}
                aria-label={
                  periodLabel(p.slot) +
                  ", " +
                  p.measured +
                  " mätbara, " +
                  p.missing +
                  " saknas, " +
                  p.pending +
                  " väntar"
                }
              >
                <span>{periodLabel(p.slot)}</span>
                <span className="q-track">
                  <i className="q-ok" style={{ width: (100 * p.measured) / p.total + "%" }} />
                  <i className="q-missing" style={{ width: (100 * p.missing) / p.total + "%" }} />
                  <i className="q-pending" style={{ width: (100 * p.pending) / p.total + "%" }} />
                </span>
                <strong>
                  {p.measured} <small>av {p.total}</small>
                </strong>
                <ChevronRight />
              </button>
            ))}
          </div>
          <p className="i-foot">
            Varje rad visar mätbara val av alla beslut under en halvtimme, inklusive dem som
            fortfarande väntar. Välj en rad för att granska avsluten.
          </p>
        </section>
        <section className="i-card">
          <Head title="Varför saknas utfall?">
            <small>
              {q.missing} av {q.done} uppföljda
            </small>
          </Head>
          {q.missing ? (
            ranked
              .filter((code) => q.reasons[code])
              .map((code) => (
                <button key={code} className="i-row q-reason" onClick={() => inspect(code)}>
                  <span>{reasons[code]}</span>
                  <b>{q.reasons[code]}</b>
                  <ChevronRight />
                </button>
              ))
          ) : (
            <p className="i-content">
              {q.done ? "Alla uppföljda val gick att mäta." : "Inget beslut har följts upp ännu."}
            </p>
          )}
          <p className="i-foot">
            Vi behöver ett avslut inom 90 sekunder efter beslutet, ett till 180–270 sekunder senare
            och minst en annan mätbar aktie. Ett saknat utfall räknas aldrig som noll.
          </p>
        </section>
      </div>
      <div className="i-columns">
        <section className="i-card">
          <Head title="Hur olika är de 10 000 reglerna?" />
          <dl className="i-key">
            <div>
              <dt>Olika följder av val under dagen</dt>
              <dd>{count(v.paths)} av 10 000</dd>
            </div>
            <div>
              <dt>Aktieslag valda per beslut i snitt</dt>
              <dd>{num(v.chosen / q.total, 1)}</dd>
            </div>
            <div>
              <dt>Andel som valde den vanligaste aktien i snitt</dt>
              <dd>{value(v.topShare, " %", 1)}</dd>
            </div>
            <div>
              <dt>Mätbara aktieval efter att dubbletter räknats bort</dt>
              <dd>
                {v.settledChoices ? count(v.withPair) + " av " + count(v.settledChoices) : "–"}
              </dd>
            </div>
            <div>
              <dt>Unika par av avslut</dt>
              <dd>{count(v.printPairs)}</dd>
            </div>
          </dl>
          <p className="i-foot">
            Först räknas samma aktie en gång per beslut. Sedan räknas samma två avslut i den aktien
            bara en gång under dagen. Flera regler kan bygga på samma prisrörelse.
          </p>
        </section>
        <section className="i-card">
          <Head title="Publika kurslistor">
            <small>{count(q.frames)} st</small>
          </Head>
          <dl className="i-key">
            <div>
              <dt>Första listan</dt>
              <dd>{clock(q.first)}</dd>
            </div>
            <div>
              <dt>Senaste listan</dt>
              <dd>{clock(q.last)}</dd>
            </div>
            <div>
              <dt>Luckor över 90 sekunder</dt>
              <dd>{q.gaps.length}</dd>
            </div>
            <div>
              <dt>Fördröjning i median</dt>
              <dd>{elapsed(q.medianLag)}</dd>
            </div>
          </dl>
          <p className="i-foot">
            Fördröjningen mäts från första avslutets tid tills det syntes i en hämtad lista. Även
            sena första avslut ingår. Kurserna är inte verifierad realtid.
          </p>
        </section>
      </div>
    </>
  );
}

function Log({
  q,
  filter,
  slot,
  change,
  go,
}: {
  q: Readout;
  filter: Filter;
  slot?: number;
  change: (f: Filter, slot?: number) => void;
  go: Go;
}) {
  const [id, select] = useState<number>();
  const [limit, more] = useState(40);
  const filtered = q.rows
    .filter((r) => inGroup(r, filter) && (slot == null || (r.at >= slot && r.at < slot + half)))
    .reverse();
  const shown = filtered.slice(0, limit);
  const counts = options(q);
  const active = shown.find((r) => r.at === id);
  return (
    <section className="i-card">
      <div className="i-head q-filters">
        <h3>
          {filtered.length} av {q.total} beslut
        </h3>
        <div className="i-actions">
          <select
            aria-label="Tidsintervall"
            value={slot ?? ""}
            onChange={(e) => change(filter, +e.target.value || undefined)}
          >
            <option value="">Hela dagen</option>
            {q.periods.map((p) => (
              <option key={p.slot} value={p.slot}>
                {periodLabel(p.slot)}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrera beslut"
            value={filter}
            onChange={(e) => change(e.target.value as Filter, slot)}
          >
            {Object.entries(counts)
              .filter(([f, n]) => n || f === filter || f === "all")
              .map(([f]) => (
                <option key={f} value={f}>
                  {names[f as Filter]}
                </option>
              ))}
          </select>
          {(slot || filter !== "all") && (
            <button className="outline" onClick={() => change("all")}>
              Rensa
            </button>
          )}
        </div>
      </div>
      {active && (
        <div className="q-detail">
          <div className="i-line">
            <h3>
              {active.ticker} · {clock(active.at)}
            </h3>
            <button className="outline" onClick={() => select(undefined)}>
              Stäng detaljer
            </button>
          </div>
          <div className="q-times">
            <span>
              <small>Kursens ålder vid valet</small>
              {elapsed(active.ageMs)}
            </span>
            <span>
              <small>Första avslutet syntes</small>
              {clock(active.firstSeen)}
            </span>
            <span>
              <small>Andra avslutet syntes</small>
              {clock(active.secondSeen)}
            </span>
            <span>
              <small>Uppföljning tidigast</small>
              {clock(active.due)}
            </span>
          </div>
          <p>
            Av {active.eligible} möjliga aktier valde reglerna {active.choices} olika.{" "}
            {count(active.shared)} av 10 000 valde {active.ticker} som har orderboks-id{" "}
            {active.book}.{" "}
            {active.reason === "ok" &&
              (active.separate
                ? "Tidsintervallet räknas även i urvalet utan överlapp."
                : "Tidsintervallet överlappar ett tidigare mätbart val.")}
          </p>
        </div>
      )}
      {shown.length ? (
        <div className="i-scroll">
          <table aria-label="Beslutslogg">
            <thead>
              <tr>
                <th>Beslut</th>
                <th>Aktie</th>
                <th>Första avslut</th>
                <th>Andra avslut</th>
                <th>Uppföljning</th>
                <th>Detaljer</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.at} className={r.at === active?.at ? "q-current" : ""}>
                  <td>{clock(r.at)}</td>
                  <td>
                    <button className="i-name" onClick={() => go("current", r.book)}>
                      {r.ticker || r.book}
                    </button>
                  </td>
                  <td>{clock(r.first)}</td>
                  <td>{clock(r.second)}</td>
                  <td
                    className={
                      r.reason === "ok" ? "q-good" : r.reason === "pending" ? "q-wait" : "q-absent"
                    }
                  >
                    {r.reason === "pending"
                      ? q.now >= r.due
                        ? "Väntar på kontroll"
                        : "Tidigast " + clock(r.due)
                      : explain(r, r.at)}
                  </td>
                  <td>
                    <button
                      className="i-name"
                      aria-pressed={r.at === active?.at}
                      aria-label={"Detaljer " + clock(r.at)}
                      onClick={(e) => {
                        select(r.at === id ? undefined : r.at);
                        e.currentTarget.closest(".i-card")?.scrollIntoView({ block: "start" });
                      }}
                    >
                      {r.at === active?.at ? "Dölj" : "Visa"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="i-content">Inga beslut matchar filtren.</p>
      )}
      {filtered.length > limit && (
        <button className="i-row" onClick={() => more(limit + 40)}>
          Visa {Math.min(40, filtered.length - limit)} till <ArrowRight />
        </button>
      )}
      <p className="i-foot">
        Avslutstiderna gäller börsen. Välj Visa för att se när respektive avslut syntes i
        terminalen. En full uppföljning tar minst 26 minuter. Det kan saknas avslut mellan listorna.
      </p>
    </section>
  );
}
function Comparison({ q }: { q: Readout }) {
  const [spaced, set] = useState(false);
  const c = spaced ? q.comparison.spaced : q.comparison.all;
  let last = -Infinity;
  const rows = q.rows.filter((r) => {
    if (spaced && r.at - last < 360000) return false;
    last = r.at;
    return true;
  });
  const difference =
    c.difference == null
      ? "–"
      : (c.difference > 0 ? "+" : "") + num(c.difference, 1) + " procentenheter";
  const [showAll, expand] = useState(false);
  const display = rows
    .slice()
    .reverse()
    .slice(0, showAll ? undefined : 12);
  const mark = (x: Pick) => (x.measured === null ? "Väntar" : x.measured ? "Mätbar" : "Saknas");
  return (
    <>
      <section className="i-card">
        <div className="i-head q-filters">
          <h3>Vilket urval går oftast att följa upp?</h3>
          <div className="i-switch" role="group" aria-label="Urval av beslut">
            <button aria-pressed={!spaced} onClick={() => set(false)}>
              Alla beslut
            </button>
            <button aria-pressed={spaced} onClick={() => set(true)}>
              Minst 6 min emellan
            </button>
          </div>
        </div>
        <div className="q-contrast">
          {(
            [
              ["Täta avslut", c.both + c.activityOnly],
              ["Hög omsättning", c.both + c.volumeOnly],
            ] as const
          ).map(([label, n]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{ratio(n, c.done)}</strong>
              <span className="q-track">
                <i className="q-ok" style={{ width: (c.done ? (100 * n) / c.done : 0) + "%" }} />
              </span>
              <small>{c.done ? n + " av " + c.done + " uppföljda" : "Väntar på avslut"}</small>
            </div>
          ))}
          <div>
            <span>Skillnad i mätbarhet</span>
            <strong>{difference}</strong>
            <small>
              {c.same} av {c.n} val gällde samma aktie. {c.pending} beslut väntar.
            </small>
          </div>
        </div>
        <p className="i-foot">
          Ett prispar räcker här. Det krävs ingen jämförelsegrupp. Vi mäter hur ofta det går att
          följa upp respektive urval. Den som är lättast att mäta kan fortfarande falla i kurs.
        </p>
      </section>
      <div className="i-columns">
        <section className="i-card">
          <Head title="Så väljs aktierna">
            <small>{q.comparison.version}</small>
          </Head>
          <div className="i-content q-text">
            <p>
              <b>Täta avslut</b> väljer den aktie vars avslutstid uppdaterats oftast under de
              senaste sex intervallen. Vid lika antal vinner den vars äldsta kurs var färskast i
              förhållande till sin listtid. Därefter gäller omsättning.
            </p>
            <p>
              <b>Hög omsättning</b> väljer högst omsatt belopp vid beslutet. Lägst orderboks-id
              avgör lika värden för båda urvalen.
            </p>
            <p>
              {spaced
                ? "Det första beslutet räknas. Sedan tas nästa beslut minst sex minuter senare, oavsett resultat."
                : "Närliggande beslut kan fånga samma rörelse. Prova sex minuters mellanrum för att minska överlappet."}
            </p>
          </div>
        </section>
        <section className="i-card">
          <Head title="Mätbara prispar">
            <small>{c.done} uppföljda beslut</small>
          </Head>
          <dl className="i-key">
            {(
              [
                ["Båda urvalen", c.both],
                ["Bara täta avslut", c.activityOnly],
                ["Bara hög omsättning", c.volumeOnly],
                ["Inget av dem", c.neither],
              ] as const
            ).map(([k, n]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{n}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      <section className="i-card">
        <Head title="Val från samma lista">
          <small>
            {display.length} av {rows.length} beslut
          </small>
        </Head>
        <div className="i-scroll">
          <table aria-label="Mätbarhet per urval">
            <thead>
              <tr>
                <th>Beslut</th>
                <th>Täta avslut</th>
                <th>Nya tider</th>
                <th>Utfall</th>
                <th>Hög omsättning</th>
                <th>Utfall</th>
              </tr>
            </thead>
            <tbody>
              {display.map((r) => (
                <tr key={r.at}>
                  <td>{clock(r.at)}</td>
                  <td title={r.activity.book}>{r.activity.ticker || r.activity.book}</td>
                  <td>{r.activity.advances} av 6</td>
                  <td>{mark(r.activity)}</td>
                  <td title={r.volume.book}>{r.volume.ticker || r.volume.book}</td>
                  <td>{mark(r.volume)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > 12 && (
          <button className="i-row" onClick={() => expand(!showAll)}>
            {showAll ? "Visa färre" : "Visa alla beslut"}
            <ArrowRight />
          </button>
        )}
        <p className="i-foot">
          Båda valen räknas om från sparade listor som fanns vid beslutet. Det här är en separat
          kontroll av datakvalitet. Den ändrar inga regler eller historiska val i laboratoriet.
        </p>
      </section>
    </>
  );
}

type Saved = { name: string; now: number; done: number; pending: number };
function SaveReport({ q, close }: { q: Readout; close: () => void }) {
  const [busy, wait] = useState(false);
  const [saved, set] = useState<Saved>();
  const [error, warn] = useState("");
  async function act() {
    if (busy) return;
    wait(true);
    warn("");
    try {
      if (saved) await desk("folder");
      else set(await desk<Saved>("export", { run: q.run, day: q.day }));
    } catch (e) {
      warn(
        typeof e === "string"
          ? e
          : "Rapporten kunde inte hanteras. Kontrollera mappen och försök igen.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className="i-card q-save" aria-label="Lokal dagsrapport">
      <div role="status">
        <b>
          {busy && !saved
            ? "Kontrollerar dagens beslut…"
            : saved
              ? "Sparad · " + saved.name
              : "Dagsrapport för " + date(q.day)}
        </b>
        <p>
          {saved
            ? saved.done +
              " uppföljda beslut · " +
              saved.pending +
              " väntande · Sparad kl. " +
              time(saved.now, true)
            : "Sparar en lokal HTML-fil med provets sammanställning och modellval i siffror. Inga konton, anteckningar eller chattar följer med."}
        </p>
        {!saved && (!q.ended || q.pending > 0) && (
          <p>Uppföljningen pågår. Spara en ny rapport när den är klar.</p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="i-actions">
        <button className="outline" disabled={busy} onClick={close}>
          {saved ? "Stäng" : "Avbryt"}
        </button>
        <button className="outline" disabled={busy} onClick={act}>
          {saved ? (
            <>
              <FolderOpen />
              Öppna mappen
            </>
          ) : (
            <>
              <FileDown />
              Spara lokalt
            </>
          )}
        </button>
      </div>
    </section>
  );
}
function Report({ q, go, play }: { q: Readout; go: Go; play: Play }) {
  const [view, setView] = useState(0),
    [filter, setFilter] = useState<Filter>("all"),
    [slot, setSlot] = useState<number>();
  const nav = useRef<HTMLDivElement>(null);
  const [saving, save] = useState(false);
  const saveButton = useRef<HTMLButtonElement>(null);
  function inspect(f: Filter, t?: number) {
    setFilter(f);
    setSlot(t);
    setView(1);
    nav.current?.scrollIntoView({ block: "nearest" });
  }
  return (
    <>
      {q.archive && (
        <Warning>
          Arkivdag. Här visas bara beslut från låsningen kl. {clock(q.cut)}. De ingår inte i
          framåttestet.
        </Warning>
      )}
      {q.gaps.length > 0 && (
        <details className="i-guide">
          <summary>
            {q.gaps.length === 1 ? "En lucka" : q.gaps.length + " luckor"} i insamlingen · Visa
            tider
          </summary>
          {q.gaps.map((g) => (
            <p key={g.before}>
              {clock(g.before)}–{clock(g.after)} · {elapsed(g.after - g.before)} mellan två sparade
              listor.
            </p>
          ))}
          <p>
            Efter en lucka på över 90 sekunder behövs sju nya sammanhängande listor. Terminalen
            fyller inte i luckor i efterhand.
          </p>
        </details>
      )}
      {q.total ? (
        <>
          <div className="i-metrics">
            <Metric
              name={"Mätbara val · " + q.rule}
              amount={q.done ? count(q.measured) + " av " + count(q.done) : "–"}
              meta={q.done ? ratio(q.measured, q.done) + " av uppföljda" : "Inget utfall ännu"}
            />
            <Metric
              name="Utan överlapp"
              amount={q.measured ? count(q.nonOverlapping) : "–"}
              meta="skilda mätintervall"
            />
            <Metric
              name="Väntar på uppföljning"
              amount={q.pending}
              meta={
                !q.next
                  ? "Alla beslut uppföljda"
                  : q.next > q.now
                    ? "Tidigast " + clock(q.next)
                    : "Inväntar kontroll"
              }
            />
            <Metric name="Kursens ålder" amount={elapsed(q.medianAge)} meta="median vid beslutet" />
          </div>
          <div ref={nav} className="i-subnav" role="group" aria-label="Granska datakvalitet">
            {["Överblick", "Beslutslogg", "Jämför urval"].map((label, i) => (
              <button key={i} aria-pressed={i === view} onClick={() => setView(i)}>
                {label}
              </button>
            ))}
            <span className="push" />
            {!q.archive && (
              <button ref={saveButton} aria-expanded={saving} onClick={() => save(true)}>
                <FileDown /> Spara rapport
              </button>
            )}
            {q.ended && (
              <button onClick={() => play(q.run, q.day, q.rule)}>
                <Rewind /> Spela upp dagen
              </button>
            )}
          </div>
          {saving && !q.archive && (
            <SaveReport
              q={q}
              close={() => {
                save(false);
                saveButton.current?.focus();
              }}
            />
          )}
          {view === 0 ? (
            <Overview q={q} inspect={inspect} />
          ) : view === 1 ? (
            <Log q={q} filter={filter} slot={slot} change={inspect} go={go} />
          ) : (
            <Comparison q={q} />
          )}
          <details className="i-guide">
            <summary>Vad säger underlaget om strategin?</summary>
            <p>
              En hög andel mätbara val gör det lättare att utvärdera regeln. Avslut kan saknas
              oftare i vissa aktier. Det kan påverka vilka rörelser som syns i resultatet.
            </p>
            <p>
              För att undvika överlapp tar vi det första mätbara valet och går vidare i
              beslutsordning. Varje nytt mätintervall måste börja efter föregående räknade
              intervalls slut. Marknaden kan ändå påverka flera aktier samtidigt.
            </p>
            <p>
              En observation är ett rapporterat avslut. Den visar varken vilket pris du hade fått på
              en order eller en möjlig vinst efter kostnader.
            </p>
          </details>
        </>
      ) : (
        <section className="i-card i-first">
          <ClipboardList />
          <h3>{q.ended ? "Inga beslut den här dagen" : "Första beslutet återstår"}</h3>
          <p>
            {q.frames} listor är sparade. Ett beslut kräver sju sammanhängande listor, minst två
            godkända aktier och sex minuter kvar av den löpande handeln.
          </p>
          <Link onClick={() => go("lab")}>Visa laboratoriet</Link>
        </section>
      )}
    </>
  );
}
export default function Quality({
  revision,
  go,
  play,
  initial,
}: {
  revision: number;
  go: Go;
  play: Play;
  initial?: { run: number; day: string };
}) {
  const [chosen, set] = useState(initial ? key(initial) : "");
  const [whole, showRun] = useState(false),
    [reload, retry] = useState(0);
  const days = useRead<Tape[]>("days", {}, revision, true, 30000);
  const tape = days.data?.find((d) => key(d) === chosen) ?? days.data?.[0];
  const full = whole && tape && !tape.archive;
  const current = days.data?.find((d) => d.run === tape?.run);
  const day = useRead<Readout>(
    "quality",
    tape ? { run: tape.run, day: tape.day } : {},
    [revision, tape?.last, tape?.ended].join("-"),
    !!tape && !full,
    tape?.ended ? 0 : 60000,
  );
  const refresh = () => {
    days.refresh();
    if (full) retry((n) => n + 1);
    else day.refresh();
  };
  return (
    <main className="insight i-quality">
      <Bar
        title="Datakvalitet"
        meta={
          full
            ? "Prov " + tape.run + " · Låst före start · Publika kurser"
            : tape
              ? tape.rule +
                " · " +
                (tape.archive ? "Arkiv" : "Prov " + tape.run) +
                " · Senaste lista " +
                time(tape.last, true)
              : "Publika kurser · Lokal kontroll"
        }
      >
        {tape && !tape.archive && (
          <div className="i-switch" role="group" aria-label="Period">
            <button aria-pressed={!full} onClick={() => showRun(false)}>
              Vald dag
            </button>
            <button aria-pressed={!!full} onClick={() => showRun(true)}>
              Hela provet
            </button>
          </div>
        )}
        {full && (
          <select
            aria-label="Välj framåttest"
            value={tape.run}
            onChange={(e) => {
              const d = days.data?.find((x) => x.run === Number(e.target.value));
              if (d) set(key(d));
            }}
          >
            {days.data
              ?.filter((x, i, all) => !x.archive && all.findIndex((d) => d.run === x.run) === i)
              .map((d) => (
                <option value={d.run} key={d.run}>
                  Prov {d.run} · {d.rule}
                </option>
              ))}
          </select>
        )}
        {tape && !full && (
          <select
            value={key(tape)}
            aria-label="Handelsdag för datakvalitet"
            onChange={(e) => set(e.target.value)}
          >
            {days.data?.map((d) => (
              <option key={key(d)} value={key(d)}>
                {date(d.day)} · {d.archive ? "Arkiv" : "Prov " + d.run}
              </option>
            ))}
          </select>
        )}
        <button className="outline" aria-label="Uppdatera datakvalitet" onClick={refresh}>
          <RefreshCw />
        </button>
      </Bar>
      {!days.data ? (
        <Feedback error={days.error} retry={refresh} />
      ) : !tape ? (
        <section className="i-card i-first">
          <ClipboardList />
          <h3>Inga sparade handelsdagar</h3>
          <p>
            Starta ett prov i laboratoriet för att se hur många av regelns val som går att mäta.
            Endast lokalt sparade listor används.
          </p>
          <Link onClick={() => go("lab")}>Öppna laboratoriet</Link>
        </section>
      ) : full ? (
        <Forward
          key={tape.run}
          revision={[revision, reload, current?.last, current?.ended].join("-")}
          run={tape.run}
          open={(day) => {
            set(key({ run: tape.run, day }));
            showRun(false);
          }}
        />
      ) : !day.data ? (
        <Feedback error={day.error} retry={refresh} />
      ) : (
        <Report key={key(tape)} q={day.data} go={go} play={play} />
      )}
    </main>
  );
}
