import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Search,
  Save,
  Sparkles,
} from "lucide-react";
import {
  outline,
  initialScenario,
  scenarios,
  type Scenario,
  type Value,
} from "../../public/valuation.mjs";
import {
  Bar,
  Feedback,
  Head,
  Warning,
  budget,
  value,
  stamp,
  desk,
  today,
  Link,
  Metric,
  useRead,
  type Events,
  type ScreenProps,
  type Groups,
} from "./insights";
import { call, date, num, pct, tone, type Target, type Go } from "./data";
import { localSearch, type Security } from "./stockholm";
import { Follow, type Favorites } from "./favorites";
import { Evidence, type Packet } from "./chat-context";
import "./deep-dive.css";

type Paper = {
  thesis: string;
  against: string;
  falsify: string;
  source: string;
  reviewOn: string;
  advantage: string;
  capital: string;
  ownership: string;
};
type Note = Paper & {
  book: string;
  at: number;
  id: number;
  plan: Scenario | null;
  values: Value[] | null;
  snapshot: {
    price: number | null;
    fetched: number;
    ticker: string;
    companyId: string | null;
    name: string;
  };
};
type Draft = Paper & { previous: number; plan: Scenario; include: boolean };
const basics: Paper = {
  thesis: "",
  against: "",
  falsify: "",
  source: "",
  reviewOn: "",
  advantage: "",
  capital: "",
  ownership: "",
};
const prompts = [
  ["thesis", "Min tes", "Vad är det marknaden missbedömer?"],
  ["against", "Starkaste motargumentet", "Vilken annan förklaring håller bäst?"],
  ["falsify", "Det som ändrar min bedömning", "Ange ett mätbart villkor och när det kan prövas."],
  ["source", "Underlag", "Rapport, period och sida eller annan kontrollerbar källa."],
  ["advantage", "Konkurrensfördel", "Vad kan konkurrenterna kopiera?"],
  ["capital", "Kapitalanvändning", "Återinvesteringar, förvärv, återköp och utdelningar."],
  ["ownership", "Ägare och ledning", "Incitament, kontroll och möjlig utspädning."],
] as const;
const initial = (n?: Note): Draft => {
  const paper = { ...basics };
  if (n) for (const k of Object.keys(paper) as (keyof Paper)[]) paper[k] = n[k];
  return {
    ...paper,
    previous: n?.id ?? 0,
    plan: n?.plan ?? initialScenario,
    include: n ? !!n.plan : true,
  };
};
const label = (v?: number | null, digits = 1) => value(v, " %", digits);
const ratio = (v?: number | null) => value(v, "×", 2);
const order = (a: Security, b: Security) =>
  (b.turnover ?? -1) - (a.turnover ?? -1) || Number(a.book) - Number(b.book);
function Screen({
  stocks,
  favorites,
  select,
  groups,
  covered,
  load,
}: {
  stocks: Security[];
  favorites: Favorites;
  select: (r: Security) => void;
  groups?: Groups;
  covered: Set<string>;
  load: () => void;
}) {
  const [query, search] = useState(""),
    [filter, set] = useState("all"),
    [page, move] = useState(0);
  const [sort, sortBy] = useState("focus"),
    [sector, choose] = useState("");
  const names = [...new Set(Object.values(groups?.rows ?? {}))].sort((a, b) =>
    a.localeCompare(b, "sv"),
  );
  const list = useMemo(() => {
    const base = stocks.filter(
      (r) =>
        (!sector || groups?.rows[r.book] === sector) &&
        (filter === "mine"
          ? favorites.ids.includes(r.book)
          : filter === "cases"
            ? covered.has(r.book)
            : filter === "coherent"
              ? outline(r).coherent
              : filter === "checks"
                ? outline(r).passed === 4
                : true),
    );
    if (query.trim()) return localSearch(base, query);
    const rows = base.map((row) => ({ row, ...outline(row) }));
    return rows
      .sort((a, b) => {
        if (sort === "focus") return order(a.row, b.row);
        if (sort === "quality")
          return b.passed - a.passed || b.coverage - a.coverage || order(a.row, b.row);
        const n = (v: typeof a) =>
          sort === "pe"
            ? v.row.pe && v.row.pe > 0
              ? v.row.pe
              : Infinity
            : -(v.row.fund?.roce ?? -Infinity);
        return n(a) - n(b) || order(a.row, b.row);
      })
      .map((r) => r.row);
  }, [stocks, favorites.ids, covered, sector, sort, query, filter, groups]);
  const pages = Math.max(1, Math.ceil(list.length / 14)),
    n = Math.min(page, pages - 1);
  return (
    <>
      <div className="i-filter">
        <label className="i-search">
          <Search />
          <input
            placeholder="Sök bolag eller ticker"
            aria-label="Sök för bolagsanalys"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              move(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && list.length) select(list[0]);
            }}
          />
        </label>
        <select
          aria-label="Filtrera bolagsanalys"
          value={filter}
          onChange={(e) => {
            set(e.target.value);
            move(0);
          }}
        >
          <option value="all">Alla aktier</option>
          <option value="mine">Min lista</option>
          <option value="cases">Sparade teser</option>
          <option value="coherent">Kan värderas med P/E</option>
          <option value="checks">Klarar fyra kontroller</option>
        </select>
        {names.length > 0 && (
          <select
            aria-label="Bransch"
            value={sector}
            onChange={(e) => {
              choose(e.target.value);
              move(0);
            }}
          >
            <option value="">Alla branscher</option>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        )}
        {!names.length && (
          <button className="outline" disabled={!groups?.available || groups.busy} onClick={load}>
            Hämta branscher
          </button>
        )}
        <select
          aria-label="Sortera bolag"
          value={sort}
          disabled={!!query.trim()}
          onChange={(e) => {
            sortBy(e.target.value);
            move(0);
          }}
        >
          <option value="focus">Mest omsatt</option>
          <option value="quality">Flest kontroller</option>
          <option value="roce">Högst ROCE</option>
          <option value="pe">Lägst positivt P/E</option>
        </select>
      </div>
      <section className="i-card i-screen">
        <Head title={list.length + " av " + stocks.length + " aktieslag"}>
          <div className="i-actions">
            <button disabled={!n} aria-label="Föregående aktier" onClick={() => move(n - 1)}>
              <ChevronLeft />
            </button>
            <small>
              {n + 1} / {pages}
            </small>
            <button aria-label="Nästa aktier" disabled={n + 1 >= pages} onClick={() => move(n + 1)}>
              <ChevronRight />
            </button>
          </div>
        </Head>
        <div className="i-scroll">
          <table aria-label="Långsiktigt urval">
            <thead>
              <tr>
                <th>Aktie</th>
                <th>Kurs</th>
                <th>P/E</th>
                <th>ROCE</th>
                <th>Marginal</th>
                <th title="Operativt kassaflöde dividerat med positiv nettovinst">
                  Kassaflöde / vinst
                </th>
                <th title="Nettoskuld genom EBITDA">Skuld / EBITDA</th>
                <th>Kontroller</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.slice(n * 14, n * 14 + 14).map((r) => {
                const f = r.fund,
                  q = outline(r);
                return (
                  <tr key={r.book}>
                    <td>
                      <div className="i-stock">
                        <Follow row={r} list={favorites} />
                        <button className="i-name" onClick={() => select(r)}>
                          {r.name}
                          {covered.has(r.book) && <FileText />}
                        </button>
                      </div>
                    </td>
                    <td>{num(r.price)}</td>
                    <td>{num(r.pe, 1)}</td>
                    <td>{label(f?.roce)}</td>
                    <td>{label(f?.margin)}</td>
                    <td>{ratio(q.conversion)}</td>
                    <td>{ratio(f?.debt)}</td>
                    <td>
                      <span className="i-checks" aria-label={q.passed + " av fyra kontroller"}>
                        {q.checks.map(([name, ok]) => (
                          <i
                            key={name}
                            data-ok={String(ok)}
                            title={
                              name + " · " + (ok == null ? "uppgift saknas" : ok ? "ja" : "nej")
                            }
                          />
                        ))}
                      </span>
                    </td>
                    <td>
                      <button
                        className="i-link"
                        aria-label={"Öppna analys för " + r.name}
                        onClick={() => select(r)}
                      >
                        <ChevronRight />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!list.length && <p className="i-foot">Inga aktier i urvalet. Prova ett annat filter.</p>}
        <small className="i-foot">
          Välj ett bolag för värdering och rapporter. Grön markering betyder uppfyllt villkor,
          streckad betyder okänt. Flera aktieslag kan höra till samma bolag.
        </small>
      </section>
      <details className="i-guide">
        <summary>Vad säger kontrollerna?</summary>
        <p>
          Från vänster visas avkastning på sysselsatt kapital på minst 10 %, positiv vinst täckt av
          rörelsekassaflödet, nettoskuld/EBITDA på 0–2,5 och positiv marginal. Negativ skuldkvot
          lämnas öppen eftersom nämnaren kan vara negativ. Bank och investmentbolag kräver annan
          bedömning.
        </p>
        <p>
          Det här är egna jämförelsevillkor. Ett högt antal säger inget säkert om framtida
          avkastning. Vid lika antal går fullständighet först, sedan omsättning och lägst
          orderboks-id. Fritextsökning prioriterar namn och ticker.
        </p>
        <p>
          {groups?.at
            ? "Branschdata hämtades " + stamp(groups.at) + "."
            : "Hämta branscher läser en publik lista per bransch. Inga favoriter eller anteckningar skickas."}
        </p>
      </details>
    </>
  );
}

function Cases({
  row,
  plan,
  change,
}: {
  row: Security;
  plan: Scenario;
  change: (p: Scenario) => void;
}) {
  const values = scenarios(row, plan);
  const names = ["Svagt", "Bas", "Starkt"];
  function edit(field: "multiple" | "growth", i: number, n: number) {
    const choices = [...plan[field]];
    choices[i] = n;
    change({ ...plan, [field]: choices });
  }
  if (!outline(row).coherent)
    return (
      <Warning>
        Värderingen kräver positiv vinst per aktie, kurs och P/E. Kurs delat med vinst ska stämma
        med P/E inom 5 %. Du kan fortfarande spara en tes.
      </Warning>
    );
  const safe = (n: number) => (Number.isFinite(n) ? n : "");
  return (
    <>
      <section className="i-card">
        <Head title="Vad kräver dagens kurs?">
          <button className="i-link" onClick={() => change(initialScenario)}>
            Återställ exempel
          </button>
        </Head>
        <div className="i-content">
          <p>
            Med dagens kurs {budget(row.price)} och vinst per aktie {budget(row.fund?.eps)} krävs i
            basfallet
            <strong> {values ? label(values[1].implied) : "–"} årlig vinsttillväxt</strong> för ditt
            avkastningskrav.
          </p>
          <div className="i-actions">
            <label>
              Horisont
              <select
                aria-label="Horisont i år"
                value={plan.years}
                onChange={(e) => change({ ...plan, years: +e.target.value })}
              >
                {[3, 5, 10].map((v) => (
                  <option key={v} value={v}>
                    {v} år
                  </option>
                ))}
              </select>
            </label>
            <label>
              Avkastningskrav i %
              <input
                type="number"
                step="0.5"
                min={0}
                max={50}
                value={safe(plan.required)}
                onChange={(e) => change({ ...plan, required: e.target.valueAsNumber })}
              />
            </label>
          </div>
        </div>
        <div className="i-scroll">
          <table aria-label="Värderingsscenarier">
            <thead>
              <tr>
                <th>Antagande</th>
                <th>Tillväxt / år %</th>
                <th>P/E vid slut</th>
                <th>Slutkurs</th>
                <th>Nuvärde</th>
                <th>Mot kursen</th>
                <th>Krav på tillväxt</th>
              </tr>
            </thead>
            <tbody>
              {names.map((name, i) => {
                const s = values?.[i];
                return (
                  <tr key={name}>
                    <td>{name}</td>
                    {(["growth", "multiple"] as const).map((field) => (
                      <td key={field}>
                        <input
                          aria-label={name + (field === "growth" ? " tillväxt" : " P/E")}
                          type="number"
                          step="0.5"
                          min={field === "growth" ? -50 : 1}
                          max={field === "growth" ? 50 : 100}
                          value={safe(plan[field][i])}
                          onChange={(e) => edit(field, i, e.target.valueAsNumber)}
                        />
                      </td>
                    ))}
                    <td>{budget(s?.terminal)}</td>
                    <td>{budget(s?.value)}</td>
                    <td className={tone(s?.gap)}>{pct(s?.gap, 1)}</td>
                    <td>{label(s?.implied)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!values && (
          <Warning>
            Ange värden i stigande ordning. Tillväxt −50 till 50 %, P/E 1 till 100, avkastningskrav
            0 till 50 %.
          </Warning>
        )}
        {values && (
          <div className="i-compare-bars">
            {values.map((s, i) => (
              <div key={i}>
                <span>{names[i]}</span>
                <div>
                  <i
                    style={{
                      width:
                        (100 * s.value) / Math.max(...values.map((t) => t.value), row.price!) + "%",
                    }}
                  />
                  <b
                    style={{
                      left:
                        (100 * row.price!) / Math.max(...values.map((t) => t.value), row.price!) +
                        "%",
                    }}
                  />
                </div>
                <strong>{budget(s.value)}</strong>
              </div>
            ))}
          </div>
        )}
        <small className="i-foot">
          Strecket visar dagens kurs. Exemplen bygger på egna antaganden om vinst per aktie och
          framtida P/E. Nuvärdet är slutkursen diskonterad med ditt avkastningskrav. Utdelningar,
          skatt och avgifter ingår inte.
        </small>
      </section>
    </>
  );
}

function Thesis({
  notes,
  row,
  draft,
  edit,
  save,
  saving,
}: {
  notes: Note[];
  row: Security;
  draft: Draft;
  edit: (d: Partial<Draft>) => void;
  save: () => void;
  saving: boolean;
}) {
  const ready = !!draft.reviewOn && prompts.slice(0, 4).every(([k]) => draft[k].trim());
  return (
    <div className="i-columns">
      <section className="i-card">
        <Head title="Min investeringstes">
          <small>Privat på datorn</small>
        </Head>
        <form
          className="i-paper"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {prompts.map(([key, title, placeholder], i) => (
            <label key={key}>
              {title}
              {i > 3 ? " · valfritt" : ""}
              <textarea
                value={draft[key]}
                placeholder={placeholder}
                required={i < 4}
                maxLength={800}
                onChange={(e) => edit({ [key]: e.target.value })}
              />
            </label>
          ))}
          <label>
            Följ upp
            <input
              type="date"
              min={today()}
              value={draft.reviewOn}
              onChange={(e) => edit({ reviewOn: e.target.value })}
            />
          </label>
          {outline(row).coherent && (
            <label className="i-flag">
              <input
                type="checkbox"
                checked={draft.include}
                onChange={(e) => edit({ include: e.target.checked })}
              />
              Spara mina värderingsscenarier med tesen
            </label>
          )}
          <div className="i-actions">
            <button type="submit" className="primary" disabled={!ready || saving}>
              <Save />
              {notes.length ? "Spara ny version" : "Spara tes"}
            </button>
            <small>Sparas lokalt med dagens nyckeltal. Ingen överföring till AI.</small>
          </div>
        </form>
      </section>
      <aside className="i-card i-context">
        <Head title="Tidigare bedömningar" />
        {!notes.length && (
          <p className="i-foot">Sparade versioner visas här och påminnelsen hamnar på Min dag.</p>
        )}
        {notes.map((n) => (
          <details className="i-guide" key={n.id}>
            <summary>
              {stamp(n.at)} · {budget(n.snapshot.price)}
            </summary>
            <p>
              Version {n.id} · Följ upp {date(n.reviewOn)} · Listtid {stamp(n.snapshot.fetched)}
            </p>
            {prompts.map(
              ([k, label]) =>
                n[k] && (
                  <p key={k}>
                    <b>{label}</b>
                    <br />
                    {n[k]}
                  </p>
                ),
            )}
            {n.values?.map((v, i) => (
              <p key={i}>
                {["Svagt", "Bas", "Starkt"][i]} · {budget(v.value)} med {label(v.growth)} tillväxt
                och P/E {num(v.multiple, 1)}
              </p>
            ))}
          </details>
        ))}
        {notes.length >= 12 && <small className="i-foot">De 12 senaste versionerna visas.</small>}
      </aside>
    </div>
  );
}

function Sources({
  row,
  go,
  revision,
  running,
  supported,
}: {
  row: Security;
  go: Go;
  revision: number;
  running: boolean;
  supported: boolean;
}) {
  const [packet, data] = useState<Packet>(),
    [loading, wait] = useState(""),
    [note, tell] = useState(""),
    [error, fail] = useState("");
  const news = useRead<Events>("events", { books: [row.book], limit: 10 }, revision);
  async function get(kind: string) {
    if (loading) return;
    wait(kind);
    tell("");
    fail("");
    try {
      if (kind === "reports") {
        const p = await call<Packet>("chat/context", { book: row.book });
        if (p.book !== row.book) throw Error("Fel aktieslag.");
        data(p);
      } else if (kind === "insider") {
        const d = await call<{ used: number; ignored: number; uncertain: number; later: number }>(
          "studies/insider",
          { id: row.ticker },
        );
        tell(
          "FI · första sidan. " +
            d.used +
            " transaktioner med, " +
            d.ignored +
            " bortvalda, " +
            d.uncertain +
            " osäkra och " +
            d.later +
            " senare.",
        );
      } else {
        const d = await call<{ rows: { id: string; pct: number | null }[]; stamp: string }>(
          "studies/shorts",
        );
        const r = d.rows.find((v) => v.id === row.ticker);
        tell(
          "FI · " +
            d.stamp +
            " · " +
            (r?.pct != null
              ? label(r.pct, 2) + " rapporterad blankning"
              : "ingen uppgift om detta bolag"),
        );
      }
      news.refresh();
    } catch (e) {
      fail(String(e));
    } finally {
      wait("");
    }
  }
  useEffect(() => {
    if (running) void get("reports");
  }, []);
  return (
    <div className="i-columns">
      <section className="i-card i-docs">
        <Head title="Publika källor">
          <button className="i-link" disabled={!!loading} onClick={() => get("reports")}>
            Hämta bolagsdata
          </button>
        </Head>
        {loading && (
          <p role="status" className="i-foot">
            Hämtar {loading === "reports" ? "rapportutdrag och nyheter" : "registeruppgifter"}…
          </p>
        )}
        {error && <Warning>{error}</Warning>}
        {packet && (
          <div className="i-content">
            <small>Via Avanza MCP · {stamp(packet.cut)} · Inget AI-anrop</small>
            <Evidence packet={packet} />
          </div>
        )}
        <Head title="Finansinspektionen" />
        <div className="i-content">
          <p>
            {supported
              ? "Läs aktuell blankning eller första sidan i insynsregistret. Utdragen sparas utan personnamn."
              : "Automatisk matchning mot FI finns för tio förvalda aktieslag. Det här aktieslaget ingår inte."}
          </p>
          {supported && (
            <div className="i-actions">
              <button className="outline" disabled={!!loading} onClick={() => get("insider")}>
                Hämta insyn
              </button>
              <button className="outline" disabled={!!loading} onClick={() => get("shorts")}>
                Hämta blankning
              </button>
            </div>
          )}
          {note && <p role="status">{note}</p>}
        </div>
      </section>
      <section className="i-card">
        <Head title="Händelser">
          <Link onClick={() => go("events", row.book)}>Öppna arkiv</Link>
        </Head>
        {news.data?.rows.map((e) => (
          <button className="i-row" key={e.id} onClick={() => go("events", row.book, e.id)}>
            <span>
              {e.title}
              <small>
                {e.source} · {stamp(e.seen)}
              </small>
            </span>
            <ChevronRight />
          </button>
        ))}
        {!news.data?.count && (
          <p className="i-foot">{news.error || "Inga sparade händelser för aktieslaget."}</p>
        )}
      </section>
    </div>
  );
}

function Summary({
  row,
  go,
  groups,
  stocks,
  pick,
  load,
  events,
}: {
  row: Security;
  go: Go;
  groups?: Groups;
  stocks: Security[];
  pick: (r: Security) => void;
  load: () => void;
  events: () => void;
}) {
  const f = row.fund,
    q = outline(row),
    group = groups?.rows[row.book];
  const distance = (r: Security) =>
    row.cap && r.cap && r.cap > 0 && row.cap > 0 ? Math.abs(Math.log(row.cap / r.cap)) : Infinity;
  const peers = stocks
    .filter(
      (r) =>
        group &&
        groups?.rows[r.book] === group &&
        r.book !== row.book &&
        r.companyId &&
        row.companyId &&
        r.companyId !== row.companyId,
    )
    .sort((a, b) => distance(a) - distance(b) || order(a, b));
  const companies = peers
    .filter((r, i) => peers.findIndex((x) => x.companyId === r.companyId) === i)
    .slice(0, 5);
  const related = useRead<Events>(
    "events",
    { books: companies.map((r) => r.book), limit: 4 },
    row.book,
    !!companies.length,
  );
  const measures = [
    [
      "Lönsamhet",
      ["Avkastning på eget kapital", label(f?.roe)],
      ["Avkastning på sysselsatt kapital", label(f?.roce)],
      ["Vinstmarginal", label(f?.margin)],
      ["Vinst per aktie", q.coherent ? budget(f?.eps) : value(f?.eps)],
    ],
    [
      "Finansiering",
      ["Nettoskuld / EBITDA", ratio(f?.debt)],
      ["Skuld / eget kapital", ratio(f?.equityDebt)],
      ["Rörelsekassaflöde / vinst", ratio(q.conversion)],
      ["Utdelningsandel", label(f?.payout)],
    ],
    [
      "Värdering och ägare",
      ["EV / EBIT", ratio(f?.evEbit)],
      ["P/B", ratio(f?.pb)],
      ["Ägare hos Avanza", value(f?.owners, "", 0)],
      ["Förändring av ägare, 1 mån", pct(f?.ownersMonth)],
      ["Blankning enligt Avanza", label(f?.shorts, 2)],
    ],
  ] as const;
  return (
    <>
      <div className="i-fund-grid">
        {measures.map(([title, ...pairs]) => (
          <section className="i-card" key={title}>
            <Head title={title} />
            <dl className="i-key">
              {pairs.map(([label, amount]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{amount}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="i-columns">
        <section className="i-card">
          <Head title={group || "Jämför bransch"}>
            {group && <small>Närliggande börsvärde</small>}
          </Head>
          {companies.length ? (
            <div className="i-scroll">
              <table aria-label="Branschjämförelse">
                <thead>
                  <tr>
                    <th>Aktie</th>
                    <th>P/E</th>
                    <th>ROCE</th>
                    <th>Marginal</th>
                    <th>Skuld / EBITDA</th>
                  </tr>
                </thead>
                <tbody>
                  {[row, ...companies].map((r) => (
                    <tr key={r.book}>
                      <td>
                        <button className="i-name" onClick={() => pick(r)}>
                          {r.name}
                        </button>
                      </td>
                      <td>{num(r.pe, 1)}</td>
                      <td>{label(r.fund?.roce)}</td>
                      <td>{label(r.fund?.margin)}</td>
                      <td>{ratio(r.fund?.debt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="i-content">
              <p>
                {group
                  ? "Inga jämförbara bolag med kända emittenter."
                  : "Läs in branscher för att se bolag av liknande storlek och vad som hänt hos dem."}
              </p>
              {!group && (
                <button
                  className="outline"
                  disabled={!groups?.available || groups.busy}
                  onClick={load}
                >
                  Hämta branscher
                </button>
              )}
            </div>
          )}
          {companies.length > 0 && (
            <>
              <small className="i-foot">
                Ett aktieslag per annat bolag i branschen. Samma bransch räcker inte för att
                bekräfta att bolagen konkurrerar.
              </small>
              {related.data?.rows.map((e) => (
                <button key={e.id} className="i-row" onClick={() => go("events", e.book!, e.id)}>
                  <span>
                    {e.title}
                    <small>{stamp(e.seen)}</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </>
          )}
        </section>
        <section className="i-card">
          <Head title="Fyra kontroller">
            <small>{q.passed} uppfyllda</small>
          </Head>
          <div className="i-content">
            {q.checks.map(([name, ok]) => (
              <div key={name} className="i-line">
                <span>{name}</span>
                <b className={ok ? "gain" : ""}>
                  {ok === null ? "Okänt" : ok ? <Check aria-label="Ja" /> : "Nej"}
                </b>
              </div>
            ))}
            <small>
              Jämför med bolagets rapport. Underliggande perioder framgår inte av listan.
              Skuldkvoter kan vara olämpliga för bank och investmentbolag.
            </small>
            <button className="outline" onClick={events}>
              <FileText />
              Granska källor
            </button>
          </div>
        </section>
      </div>
    </>
  );
}

export default function DeepDive({
  board,
  go,
  favorites,
  active,
  route,
  revision,
  running,
  catalog,
}: ScreenProps & { active: boolean; route: Target; catalog: { book: string; id: string }[] }) {
  const [book, pick] = useState(route.book),
    [tab, show] = useState(0),
    [message, tell] = useState(""),
    [error, fail] = useState("");
  const [drafts, set] = useState<Record<string, Draft>>({}),
    [busy, wait] = useState(false);
  const groups = useRead<Groups>("sectors", {}, board?.fetched ?? revision, active);
  const notes = useRead<Note[]>("company", { book }, revision, active && !!book);
  const saved = useRead<{ cases: { book: string }[] }>("day", {}, revision, active);
  const covered = useMemo(() => new Set(saved.data?.cases.map((r) => r.book)), [saved.data]);
  const stocks = useMemo(
    () => board?.rows.filter((r) => r.venue === "XSTO" && r.currency === "SEK") ?? [],
    [board],
  );
  const row = stocks.find((r) => r.book === book);
  const target = useRef<HTMLDivElement>(null);
  const draft = drafts[book] ?? initial(notes.data?.[0]);
  const write = (d: Partial<Draft>) => {
    tell("");
    fail("");
    set((prev) => ({ ...prev, [book]: { ...draft, ...d } }));
  };
  function choose(book: string) {
    pick(book);
    show(0);
    fail("");
    tell("");
    target.current?.scrollTo({ top: 0 });
  }
  useEffect(() => {
    if (active && route.tool === "deep") choose(route.book);
  }, [route.n]);
  async function save() {
    if (!row || !board || busy) return;
    const { include, plan, ...paper } = draft;
    wait(true);
    fail("");
    tell("");
    try {
      const result = await desk<Note[]>("save", {
        book,
        fetched: board.fetched,
        ...paper,
        plan: include && outline(row).coherent ? plan : null,
      });
      set((prev) => ({ ...prev, [book]: initial(result[0]) }));
      saved.refresh();
      notes.refresh();
      tell("Tesen är sparad. Nästa uppföljning " + date(result[0].reviewOn) + ".");
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  async function map() {
    if (busy) return;
    wait(true);
    tell("Stämmer av branscher mot hela listan…");
    fail("");
    try {
      const data = await desk<Groups>("map");
      groups.refresh();
      tell(Object.keys(data.rows).length + " aktieslag matchade mot Avanzas branscher.");
    } catch (e) {
      tell("");
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  const unreliable = board?.stale || !running;
  const section = notes.data?.[0];
  const mismatch =
    section &&
    row &&
    (section.snapshot.companyId !== row.companyId || section.snapshot.ticker !== row.ticker);
  const tabNames = ["Översikt", "Värdering", "Rapporter och ägare", "Min tes"];
  return (
    <main className="insight i-deep" hidden={!active} ref={target}>
      {book && (
        <div className="i-actions">
          <button className="i-link" disabled={busy} onClick={() => choose("")}>
            <ArrowLeft />
            Alla bolag
          </button>
        </div>
      )}
      {error && <Warning>{error}</Warning>}
      {message && (
        <div className="i-success" role="status">
          {message}
        </div>
      )}
      {unreliable && (
        <Warning>Visar senast inlästa lista. Uppdatera i Marknad före en ny bedömning.</Warning>
      )}
      {!board ? (
        <p className="i-foot">Väntar på publik aktielista. Kontrollera flödet i Marknad.</p>
      ) : (
        <>
          <div className="i-stack" hidden={!!book}>
            <Bar
              title="Bolagsanalys"
              meta={
                "Stockholmsbörsen · SEK · Avanza " +
                stamp(board.fetched) +
                " · Realtid ej bekräftad"
              }
            >
              <Link onClick={() => go("events", "")}>Händelsearkiv</Link>
            </Bar>
            <Screen
              stocks={stocks}
              favorites={favorites}
              select={(r) => choose(r.book)}
              groups={groups.data}
              covered={covered}
              load={map}
            />
            {groups.error && <Feedback error={groups.error} retry={groups.refresh} />}
          </div>
          {!row && book && (
            <Warning>
              Välj ett aktieslag i svenska kronor på Stockholmsbörsen.{" "}
              <button onClick={() => choose("")}>Till urvalet</button>
            </Warning>
          )}
          {row && (
            <>
              <Bar
                title={row.name}
                meta={
                  row.ticker +
                  " · XSTO · " +
                  (groups.data?.rows[book] ?? "SEK") +
                  " · Lista " +
                  stamp(board.fetched)
                }
              >
                <Follow row={row} list={favorites} />
                <button className="outline" onClick={() => go("current", book)}>
                  Kurs och graf
                  <ArrowRight />
                </button>
                <button className="primary" onClick={() => go("analyse", book, undefined, "long")}>
                  <Sparkles />
                  Analysera i chatten
                </button>
              </Bar>
              <div className="i-metrics">
                <Metric name="Senaste avslut" amount={budget(row.price)} meta={stamp(row.time)} />
                <Metric name="P/E" amount={num(row.pe, 1)} meta="Vinstmultipel" />
                <Metric name="Direktavkastning" amount={label(row.yield, 2)} meta="Enligt Avanza" />
                <Metric
                  name="Nästa rapport"
                  amount={row.report ? date(row.report, true) : "–"}
                  meta="Preliminärt"
                />
              </div>
              <div className="i-subnav" role="group" aria-label="Välj del av bolagsanalys">
                {tabNames.map((name, i) => (
                  <button
                    aria-pressed={i === tab}
                    key={name}
                    onClick={() => {
                      show(i);
                      fail("");
                      tell("");
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              {mismatch ? (
                <Warning>
                  Den sparade tesen och dagens aktie har olika uppgifter om emittenten. Kontrollera
                  aktieslaget.
                </Warning>
              ) : tab === 0 ? (
                <Summary
                  row={row}
                  stocks={stocks}
                  groups={groups.data}
                  pick={(r) => choose(r.book)}
                  load={map}
                  events={() => show(2)}
                  go={go}
                />
              ) : tab === 2 ? (
                <Sources
                  key={book}
                  row={row}
                  revision={revision}
                  running={running}
                  go={go}
                  supported={catalog.some((s) => s.id === row.ticker && s.book === book)}
                />
              ) : !notes.data ? (
                <Feedback error={notes.error} retry={notes.refresh} />
              ) : tab === 1 ? (
                <>
                  <Cases
                    row={row}
                    plan={draft.plan}
                    change={(plan) => write({ plan, include: true })}
                  />
                  <div className="i-actions">
                    <button className="outline" onClick={() => show(3)}>
                      Till min tes <ArrowRight />
                    </button>
                    <small>
                      Spara antaganden tillsammans med en tes. Anteckningarna stannar på datorn.
                    </small>
                  </div>
                </>
              ) : (
                <Thesis
                  row={row}
                  draft={draft}
                  notes={notes.data}
                  edit={write}
                  save={save}
                  saving={busy || !!unreliable}
                />
              )}
              <small className="i-foot">
                Publika listvärden kan vara fördröjda. AI-chatten hämtar eget publikt underlag. Din
                tes och dina antaganden förs inte över.
              </small>
            </>
          )}
        </>
      )}
    </main>
  );
}
