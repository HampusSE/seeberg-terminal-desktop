import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  X,
  Sparkles,
  ArrowRight,
  Check,
  SlidersHorizontal,
  Activity,
  Trash2,
  ArrowUpRight,
  RefreshCw,
  ShieldCheck,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import { call, readArticle, date, time, num, pct, tone } from "./data";
import { Review, type Preview, type Status } from "./review";
import { type Board, localSearch } from "./stockholm";
import "./bulletin.css";

type Prefs = {
  start: boolean;
  alerts: boolean;
  desktop: boolean;
  headlines: boolean;
  recovery: boolean;
  provider: string;
  model: string;
  remember: boolean;
  frequency: "startup" | "daily" | "manual";
  auto: boolean;
};
type EventRow = {
  id: string;
  title: string;
  label: string;
  at: number;
  published: number;
  first: number;
  book: string | null;
  alert?: boolean;
  read?: boolean;
  revision?: boolean;
  kind: "price" | "news";
  refs: { id: string; source: string; url: string | null }[];
};
type Market = {
  tradingDay: string;
  up: number;
  down: number;
  flat: number;
  missing: number;
  at: number;
  fetched: number;
  leaders: { book: string; name: string; day: number; time: number }[];
};
type Snapshot = {
  start: number;
  since: number | null;
  configured: boolean;
  prefs: Prefs;
  remembered: boolean;
  canRemember: boolean;
  ai: Status;
  market?: Market;
  items: EventRow[];
  latest: EventRow[];
  count: number;
  alerts: EventRow[];
  unread: number;
  incoming: number;
  warning: boolean;
  attempted: boolean;
  lastAI?: number;
  rules: {
    id: string;
    name: string;
    price: number;
    side: string;
    book: string;
    hit: boolean | null;
    last: number;
  }[];
  windows: Record<string, Snapshot["quality"]>;
  quality: {
    key: string;
    last: number;
    late: boolean;
    errors: number;
    gaps: number;
    count: number;
    shown: number;
    median: number | null;
    p95: number | null;
    paint: number | null;
  }[];
  report: {
    total: number;
    pending: number;
    missing: number;
    done: number;
    free: number;
    base: number;
    stressCount: number;
    stress: number;
    paired: number;
    chosen: number;
    ai: number;
    control: number;
  };
};
type Summary = { text: string; at: number; model: string; items: EventRow[]; total: number };
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const when = (t?: number | null) => (t ? date(t, true) + " " + time(t) : "–");
const delay = (t: number | null) =>
  t === null
    ? "–"
    : t < 1000
      ? t + " ms"
      : t < 60000
        ? num(t / 1000, 1) + " s"
        : num(t / 60000, 1) + " min";
const names: Record<string, string> = {
  market: "Stockholm",
  rb: "Riksbanken",
  scb: "SCB",
  ecb: "ECB",
  company: "Bolag",
  main: "Main Market",
  first: "First North",
};
const run = <T,>(action: string, args: Record<string, unknown> = {}) =>
  call<T>("brief/" + action, args);
type PickStock = (book: string) => void;
function EventCard({
  row,
  open,
  seen,
}: {
  row: EventRow;
  open: PickStock;
  seen: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = new IntersectionObserver((items) => {
      if (items.some((i) => i.isIntersecting) && document.visibilityState === "visible") {
        seen(row.id);
        check.disconnect();
      }
    });
    check.observe(el);
    return () => check.disconnect();
  }, [row.id, seen]);
  const url = row.refs.find((r) => r.url)?.url;
  return (
    <div ref={ref} className="story-row" data-id={row.id}>
      <div className="story-meta">
        <span className={row.revision ? "warn" : ""}>{row.label}</span>
        <span title={"Först mottagen " + when(row.first)}>{when(row.at)}</span>
      </div>
      <button
        className="story-main"
        disabled={!url && !row.book}
        onClick={() => (url ? void readArticle(url) : row.book && open(row.book))}
      >
        <span>{row.title}</span>
        {url ? <ArrowUpRight /> : row.book ? <ChevronRight /> : null}
      </button>
      <div className="story-refs">
        {row.refs.map((r) =>
          r.url ? (
            <button key={r.id} onClick={() => void readArticle(r.url!)}>
              {r.source}
            </button>
          ) : (
            <span key={r.id}>{r.source}</span>
          ),
        )}
        {row.kind === "price" && <span>Realtid ej bekräftad</span>}
        {row.book && url && <button onClick={() => open(row.book!)}>Öppna aktie</button>}
      </div>
    </div>
  );
}
function MarketSummary({
  market: m,
  open,
  stale,
}: {
  market?: Market;
  open: PickStock;
  stale: boolean;
}) {
  if (!m)
    return (
      <section className="brief-market">
        <h3>Stockholmsbörsen</h3>
        <p>Väntar på en bekräftad lista.</p>
      </section>
    );
  const n = m.up + m.down + m.flat;
  return (
    <section className="brief-market">
      <div className="brief-line">
        <h3>Stockholmsbörsen</h3>
        <small>{date(m.tradingDay, true)}</small>
      </div>
      <div className="brief-numbers">
        <div>
          <strong className="gain">{m.up}</strong>upp
        </div>
        <div>
          <strong className="loss">{m.down}</strong>ned
        </div>
        <div>
          <strong>{m.flat}</strong>oförändrade
        </div>
      </div>
      <div className="breadth-line" aria-label="Marknadsbredd">
        <i style={{ width: (100 * m.up) / n + "%" }} />
        <i style={{ width: (100 * m.down) / n + "%" }} />
      </div>
      <small>{m.missing} utan jämförbar kurs i SEK</small>
      <h4>Mest omsatt</h4>
      {m.leaders.map((r) => (
        <button key={r.book} onClick={() => open(r.book)} className="brief-leader">
          <span>{r.name}</span>
          <span className={tone(r.day)}>{pct(r.day)}</span>
        </button>
      ))}
      <small className={stale ? "warn" : ""}>
        {stale ? "Sparad bild" : "Hämtad"} {when(m.fetched)} · Realtid ej bekräftad
      </small>
    </section>
  );
}
function Quality({ d }: { d: Snapshot }) {
  const t = d.report;
  const [period, choosePeriod] = useState("all");
  const values = d.windows[period] ?? d.quality;
  return (
    <div className="quality-view">
      <h3>Hur snabbt kommer uppgifterna fram?</h3>
      <p>
        Urvalet gäller nya rubriker under den här körningen. Median och P95 mäter från källans
        publicering till första mottagning. Visning är P95 från mottagning tills raden syntes i
        översikten, inklusive väntan innan du öppnade den.
      </p>
      <label className="brief-period">
        Visa tider för
        <select value={period} onChange={(e) => choosePeriod(e.target.value)}>
          <option value="all">Alla nya rubriker</option>
          <option value="open">Första 30 minuterna</option>
          <option value="close">Sista 30 minuterna</option>
          <option value="report">Rapporter och besked</option>
        </select>
      </label>
      <table>
        <thead>
          <tr>
            {[
              "Källa",
              "Kontroll",
              "Nya",
              "Median",
              "P95",
              "Visade",
              "Visning",
              "Fel",
              "Luckor",
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {values.map((q) => (
            <tr key={q.key}>
              <td>{names[q.key] ?? q.key}</td>
              <td className={q.late ? "warn" : ""}>{when(q.last)}</td>
              <td>{q.count}</td>
              <td>{delay(q.median)}</td>
              <td>{delay(q.p95)}</td>
              <td>{q.shown}</td>
              <td>{delay(q.paint)}</td>
              <td>{q.errors}</td>
              <td>{q.gaps}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        En lucka är längre än 2,5 normala intervall mellan kontroller i samma körning. Fel och
        luckor räknas över tid och kan också bero på paus eller vila. Fel, luckor och kontrolltid
        gäller hela källan. Stockholm är en kurslista.
      </p>
      <hr />
      <h3>Var signalerna värda att följa?</h3>
      <p>
        Senaste 30 dagarna. {t.total} registrerade tillfällen, {t.done} mätta, {t.pending} pågår och{" "}
        {t.missing} utan användbart utfall. Varje prov står för sig. Summan är ingen
        portföljavkastning.
      </p>
      <div className="compare-out">
        {[
          ["Ingen avgift", t.free, t.done],
          ["Minst 1 kr per sida", t.base, t.done],
          ["Minst 2 kr + 0,20 % glidning", t.stress, t.stressCount],
        ].map(([label, v, n]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{n ? num(Number(v)) + " kr" : "–"}</strong>
            <small>{n} prov</small>
          </div>
        ))}
      </div>
      <p>
        {t.paired
          ? "Med samma " +
            t.paired +
            " bedömda signaler gav alla tillsammans " +
            num(t.control) +
            " kr. AI valde att följa " +
            t.chosen +
            " av dem, summa " +
            num(t.ai) +
            " kr."
          : "Inga jämförbara AI-bedömningar ännu."}
      </p>
      <details>
        <summary>Så mäts utfallet</summary>
        <p>
          Publika observationer kan vara fördröjda. AI-val låses inom fem minuter. En ny säljkurs
          efter minut fem och en ny köpkurs efter minut trettio får vardera tre minuters marginal.
          Högst 125 kr per prov. Avstå räknas som noll i jämförelsen. För få eller för gamla prispar
          ger inget utfall. Ingen order, köplats eller garanti om avslut.
        </p>
      </details>
    </div>
  );
}
function Switch({
  label,
  note,
  on,
  set,
  disabled = false,
}: {
  label: string;
  note?: string;
  on: boolean;
  set: (b: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="brief-switch">
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        disabled={disabled}
        onChange={(e) => set(e.target.checked)}
      />
    </label>
  );
}
export function Bulletin({
  alarm,
  online,
  board,
  open,
  signal,
  paused,
}: {
  alarm?: { book: string; n: number };
  online?: boolean;
  board?: Board;
  open: PickStock;
  signal: string;
  paused: boolean;
}) {
  const [d, update] = useState<Snapshot>(),
    [draft, edit] = useState<Prefs>(),
    [page, show] = useState(-1),
    [ai, answer] = useState<Summary>(),
    [review, preview] = useState<Preview>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(""),
    [toast, tell] = useState(""),
    [login, auth] = useState(false),
    [locals, models] = useState<string[]>([]),
    [term, query] = useState(""),
    [target, pick] = useState(""),
    [price, limit] = useState(""),
    [side, way] = useState("below");
  const modal = useRef<HTMLDialogElement>(null),
    started = useRef(false),
    asked = useRef(false),
    lock = useRef(false),
    alive = useRef(true),
    seq = useRef(0),
    noted = useRef(new Set<string>()),
    batch = useRef(new Set<string>()),
    timer = useRef(0);
  const p = draft ?? d?.prefs;
  const provider = d?.ai.choices.find((a) => a.id === p?.provider);
  const autoOK = provider?.kind === "plan" || provider?.kind === "local";
  const ready =
    d &&
    p &&
    provider &&
    (provider.kind === "copy" ||
      (p.model.trim() && (provider.kind !== "plan" || d.ai.connected || d.remembered)));
  const launch = page >= 0;
  const welcome = !!d && !d.configured;
  const set = (v: Partial<Prefs>) => edit((before) => ({ ...(before ?? d!.prefs), ...v }));
  const read = useCallback(async () => {
    if (!online) return;
    const n = ++seq.current;
    try {
      const v = await run<Snapshot>("view");
      if (!alive.current || n !== seq.current || !v?.prefs) return;
      update(v);
      if (v.incoming)
        tell(
          v.incoming === 1
            ? "En ny träff i din bevakning"
            : v.incoming + " nya träffar i din bevakning",
        );
      if (!started.current) {
        started.current = true;
        if (
          !paused &&
          v.configured &&
          v.prefs.start &&
          !document.querySelector("dialog[open],.bankwindow")
        ) {
          show(0);
        }
      }
    } catch (e) {
      if (n === seq.current) fail(msg(e));
    }
  }, [online, paused]);
  useEffect(() => {
    alive.current = true;
    const id = setInterval(read, 15000);
    const fresh = () => {
      if (!document.hidden) void read();
    };
    document.addEventListener("visibilitychange", fresh);
    return () => {
      alive.current = false;
      clearInterval(id);
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", fresh);
    };
  }, [read]);
  useEffect(() => {
    void read();
  }, [signal, read]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => tell(""), 8000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!launch) return;
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, [launch]);
  const seen = useCallback((id: string) => {
    if (noted.current.has(id)) return;
    noted.current.add(id);
    batch.current.add(id);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const ids = [...batch.current];
      batch.current.clear();
      if (ids.length) void run("shown", { ids }).catch(() => {});
    }, 160);
  }, []);
  async function perform(label: string, fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    wait(label);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(msg(e));
    } finally {
      wait("");
      lock.current = false;
      await read();
    }
  }
  useEffect(() => {
    if (
      !d?.configured ||
      !d.prefs.auto ||
      !d.prefs.start ||
      asked.current ||
      d.attempted ||
      !d.latest.length ||
      paused ||
      busy ||
      review ||
      page !== 0
    )
      return;
    const loaded = ["company", "main", "first", "market", "rb", "scb", "ecb"].every((k) =>
      d.quality.some((q) => q.key === k && q.last >= d.start),
    );
    const timeout = loaded ? 350 : Math.max(0, 12000 - (Date.now() - d.start));
    const t = setTimeout(() => {
      asked.current = true;
      void perform("Sammanställer din AI-brief", async () => {
        const result = await run<Summary | null>("auto");
        if (result) answer(result);
        else if (!d.quality.some((q) => q.key !== "market" && q.last >= d.start)) {
          fail("Inga uppdaterade nyhetskällor ännu. Visar den lokala översikten.");
        }
      });
    }, timeout);
    return () => clearTimeout(t);
  }, [
    d?.configured,
    d?.prefs.auto,
    d?.prefs.start,
    d?.attempted,
    d?.latest.length,
    d?.quality.filter((q) => q.last >= d.start).length,
    paused,
    busy,
    review,
    page,
  ]);
  useEffect(() => {
    if (!login) return;
    let active = true,
      checking = false;
    const start = Date.now();
    const t = setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        const x = await call<{ connected: boolean; status: string; models: Status["models"] }>(
          "loginStatus",
        );
        if (!active) return;
        if (x.connected) {
          auth(false);
          set({ model: x.models[0]?.slug ?? "" });
          await read();
        } else if (x.status !== "waiting" || Date.now() - start > 300000) {
          auth(false);
          fail("Anslutningen avbröts. Välj en annan tjänst eller försök igen.");
        }
      } catch (e) {
        auth(false);
        fail(msg(e));
      } finally {
        checking = false;
      }
    }, 1600);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [login]);
  function close() {
    if (login) {
      auth(false);
      void call("cancelLogin").catch(() => {});
    }
    show(-1);
    edit(undefined);
    fail("");
    preview(undefined);
  }
  function openStock(book: string) {
    close();
    open(book);
  }
  function tab(i: number) {
    fail("");
    show(i);
    if (i === 3 && !draft && d) edit(d.configured ? d.prefs : { ...d.prefs, auto: false });
  }
  async function save(next: Prefs, after = 0) {
    await run("save", next);
    if (!d?.attempted) asked.current = false;
    edit(undefined);
    answer(undefined);
    await read();
    show(after);
  }
  function prepare() {
    if (!d) return;
    asked.current = true;
    void perform("Förbereder underlaget", async () =>
      preview(await run<Preview>("prepare", { provider: d.prefs.provider, model: d.prefs.model })),
    );
  }
  useEffect(() => {
    if (!alarm) return;
    const r = board?.rows.find(
      (r) => r.book === alarm.book && r.venue === "XSTO" && r.currency === "SEK",
    );
    if (r) {
      query(r.name);
      pick(r.book);
      limit("");
      way("below");
    }
    void read();
    tab(1);
  }, [alarm?.n]);
  const activeBoard = board?.rows.filter((r) => r.venue === "XSTO" && r.currency === "SEK") ?? [];
  const matches = localSearch(activeBoard, term).slice(0, 5);
  const selected = activeBoard.find((r) => r.book === target);
  const items = d?.items.length ? d.items : (d?.latest ?? []);
  const card = (row: EventRow) => <EventCard key={row.id} row={row} open={openStock} seen={seen} />;
  const hour = Number(
    new Date().toLocaleString("sv-SE", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: "Europe/Stockholm",
    }),
  );
  const greeting =
    hour < 5 ? "God natt" : hour < 11 ? "God morgon" : hour < 18 ? "God eftermiddag" : "God kväll";
  const today = new Date().toLocaleDateString("sv-SE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Stockholm",
  });
  return (
    <>
      <button
        className="brief-bell"
        title="Översikt och notiser"
        aria-label="Översikt och notiser"
        onClick={() => {
          void read();
          tab(d?.unread ? 1 : d?.configured ? 0 : 3);
        }}
      >
        <Bell />
        {!!d?.unread && <b>{d.unread}</b>}
      </button>
      {createPortal(
        <>
          {toast && !launch && (
            <button
              className="brief-toast"
              role="status"
              onClick={() => {
                tell("");
                tab(1);
              }}
            >
              <Bell />
              {toast}
              <ArrowRight />
            </button>
          )}
          {launch && (
            <dialog
              className={"brief-panel" + (welcome ? " first-use" : "")}
              ref={modal}
              onCancel={close}
              aria-label="Din marknadsöversikt"
            >
              <div className="brief-bar">
                <div className="brief-tabs">
                  {welcome ? (
                    <span className="first-label">
                      <Sparkles /> Seeberg Terminal
                    </span>
                  ) : (
                    ["Översikt", "Notiser", "Uppföljning", "Inställningar"].map((label, i) => (
                      <button key={i} aria-pressed={i === page} onClick={() => tab(i)}>
                        {i === 3 && <SlidersHorizontal />}
                        {label}
                        {i === 1 && !!d?.unread && <b>{d.unread}</b>}
                      </button>
                    ))
                  )}
                </div>
                <button aria-label="Stäng översikt" onClick={close}>
                  <X />
                </button>
              </div>
              <div className="brief-body" key={page}>
                {(busy || error || d?.warning) && (
                  <div className="brief-status" role="status">
                    {busy ? (
                      <>
                        <RefreshCw className="rotate" />
                        {busy}…
                      </>
                    ) : (
                      error || "Vissa uppgifter kunde inte sparas."
                    )}
                  </div>
                )}
                {!d || !p ? (
                  <div className="brief-empty">
                    {online
                      ? "Läser översikten…"
                      : "Starta den lokala tjänsten för att läsa översikten."}
                  </div>
                ) : (
                  <>
                    {page === 0 && (
                      <div className="brief-split">
                        <div className="brief-copy">
                          <span className="brief-date">{today}</span>
                          <h1>
                            {greeting}
                            <em>.</em>
                          </h1>
                          <p className="brief-lede">
                            {!d.since
                              ? "Här är det senaste från dina källor."
                              : d.count
                                ? (d.count === 1 ? "En ny händelse" : d.count + " nya händelser") +
                                  " sedan " +
                                  when(d.since) +
                                  "."
                                : "Inget nytt i de hämtade flödena sedan " + when(d.since) + "."}
                          </p>
                          {ai ? (
                            <div className="ai-note">
                              <h3>
                                <Sparkles />
                                AI-brief
                                <small>
                                  {ai.model} · {time(ai.at)}
                                </small>
                              </h3>
                              <div>
                                {ai.text.split(/(\[[a-f0-9]{20}\])/g).map((chunk, i) => {
                                  const j = ai.items.findIndex((r) => "[" + r.id + "]" === chunk);
                                  if (j < 0) return chunk;
                                  const entry = ai.items[j],
                                    url = entry.refs.find((r) => r.url)?.url;
                                  return (
                                    <button
                                      key={i}
                                      className="cite"
                                      title={entry.title}
                                      onClick={() =>
                                        url
                                          ? void readArticle(url)
                                          : entry.book && openStock(entry.book)
                                      }
                                    >
                                      [{j + 1}]
                                    </button>
                                  );
                                })}
                              </div>
                              {ai.items.length > 0 && (
                                <details>
                                  <summary>Källor och kontrolltider</summary>
                                  {ai.items.map(card)}
                                </details>
                              )}
                              <small>
                                {ai.items.length} valda · {ai.total - ai.items.length} övriga av{" "}
                                {ai.total} händelser.
                                {ai.items.length > 0 && " Kontrollera tolkningen mot originalen."}
                              </small>
                            </div>
                          ) : null}
                          <div className="brief-line brief-actions">
                            {d.prefs.provider === "chatgpt" && !d.ai.connected ? (
                              <button className="outline" onClick={() => tab(3)}>
                                <Sparkles />
                                Anslut AI
                              </button>
                            ) : (
                              <button
                                className="outline"
                                disabled={!!busy || !d.latest.length}
                                onClick={prepare}
                              >
                                <Sparkles />
                                {d.prefs.provider === "copy"
                                  ? "Kopiera underlag"
                                  : "Granska AI-underlag"}
                              </button>
                            )}
                            <small>
                              {!d.prefs.auto
                                ? "AI på begäran"
                                : d.prefs.frequency === "daily"
                                  ? "Högst en gång per dag"
                                  : "AI vid start"}
                            </small>
                          </div>
                          <h3>{d.since && d.count ? "Sedan sist" : "Senaste händelserna"}</h3>
                          {items.length ? (
                            items.slice(0, 8).map(card)
                          ) : (
                            <p>Väntar på daterade nyheter från källorna.</p>
                          )}
                          {items.length > 8 && (
                            <details>
                              <summary>Visa ytterligare {items.length - 8}</summary>
                              {items.slice(8).map(card)}
                            </details>
                          )}
                        </div>
                        <div className="brief-side">
                          <MarketSummary
                            market={d.market}
                            stale={
                              paused ||
                              !d.market ||
                              d.market.fetched < d.start ||
                              Date.now() - d.market.fetched > 150000
                            }
                            open={openStock}
                          />
                          <section>
                            <div className="brief-line">
                              <h3>Bevakningar</h3>
                              <Bell />
                            </div>
                            <p>
                              {d.unread
                                ? d.unread + " olästa träffar."
                                : d.prefs.alerts
                                  ? "Inga olästa träffar."
                                  : "Notiser är avstängda."}
                            </p>
                            <button className="text-link" onClick={() => tab(1)}>
                              {d.unread ? "Granska träffar" : "Lägg till en kursgräns"}
                              <ArrowRight />
                            </button>
                          </section>
                          <section>
                            <div className="brief-line">
                              <h3>Källstatus</h3>
                              <Activity />
                            </div>
                            {paused && <p className="warn">Publika kontroller är pausade.</p>}
                            {Object.entries(names).map(([k, n]) => {
                              const q = d.quality.find((x) => x.key === k);
                              return (
                                <div key={k} className="brief-line stream-row">
                                  <span>{n}</span>
                                  <small className={q?.late ? "warn" : ""}>
                                    {q?.last && q.last >= d.start
                                      ? time(q.last, true)
                                      : q?.last
                                        ? "Tidigare"
                                        : "Väntar"}
                                  </small>
                                </div>
                              );
                            })}
                            <button className="text-link" onClick={() => tab(2)}>
                              Mätningar och dataluckor
                              <ArrowRight />
                            </button>
                          </section>
                        </div>
                      </div>
                    )}
                    {page === 1 && (
                      <div className="brief-split">
                        <div>
                          <h2>Notiser</h2>
                          <p>
                            En träff är något att undersöka. Kurslistan kan vara fördröjd och
                            utlöser inga order.
                          </p>
                          {!d.prefs.alerts && (
                            <div className="inline-notice">
                              Notiser är avstängda.{" "}
                              <button className="text-link" onClick={() => tab(3)}>
                                Öppna inställningar
                              </button>
                            </div>
                          )}
                          {paused && (
                            <p className="warn">
                              Återuppta uppdateringarna i Marknad för att få nya träffar.
                            </p>
                          )}
                          {d.alerts.length ? (
                            <>
                              <button
                                className="text-link"
                                onClick={() =>
                                  void perform("Markerar", () =>
                                    run("read", { ids: d.alerts.map((x) => x.id) }),
                                  )
                                }
                              >
                                <Check />
                                Markera {d.alerts.length} som lästa
                              </button>
                              {d.alerts.map(card)}
                            </>
                          ) : (
                            <div className="brief-empty">
                              <Bell />
                              Inga olästa träffar
                            </div>
                          )}
                          <h3>Aktiva kursgränser</h3>
                          {d.rules.map((r) => (
                            <div className="brief-rule" key={r.id}>
                              <div>
                                <strong>{r.name}</strong>
                                <small>
                                  {r.side === "below" ? "Högst" : "Minst"}{" "}
                                  {r.price.toLocaleString("sv-SE")} kr ·{" "}
                                  {r.hit === null
                                    ? "Väntar på startkurs"
                                    : r.hit
                                      ? "Gräns uppnådd"
                                      : "Bevakas"}
                                </small>
                              </div>
                              <button
                                aria-label={"Ta bort gräns för " + r.name}
                                onClick={() =>
                                  void perform("Tar bort", () => run("remove", { id: r.id }))
                                }
                              >
                                <Trash2 />
                              </button>
                            </div>
                          ))}
                          {!d.rules.length && <p>Inga egna gränser ännu.</p>}
                        </div>
                        <div className="brief-side">
                          <section>
                            <h3>Ny kursgräns</h3>
                            <label>
                              Stockholmsbörsen · SEK
                              <input
                                value={term}
                                placeholder="Sök aktie eller kortnamn"
                                onChange={(e) => {
                                  query(e.target.value);
                                  pick("");
                                }}
                              />
                            </label>
                            {!target &&
                              matches.map((r) => (
                                <button
                                  key={r.book}
                                  className="brief-leader"
                                  onClick={() => {
                                    query(r.name);
                                    pick(r.book);
                                  }}
                                >
                                  {r.name}
                                  <small>{r.ticker}</small>
                                </button>
                              ))}
                            {selected && (
                              <p>
                                Senast {num(selected.price)} kr · {when(selected.time)}
                              </p>
                            )}
                            <label>
                              Villkor
                              <select value={side} onChange={(e) => way(e.target.value)}>
                                <option value="below">Kursen sjunker till</option>
                                <option value="above">Kursen stiger till</option>
                              </select>
                            </label>
                            <label>
                              Pris i kronor
                              <input
                                inputMode="decimal"
                                value={price}
                                onChange={(e) => limit(e.target.value)}
                                placeholder="0,00"
                              />
                            </label>
                            <button
                              className="primary"
                              disabled={
                                !selected || !!busy || !/^\d{1,7}([.,]\d{1,4})?$/.test(price)
                              }
                              onClick={() =>
                                void perform("Sparar gräns", async () => {
                                  await run("rule", {
                                    book: target,
                                    price: Number(price.replace(",", ".")),
                                    side,
                                  });
                                  query("");
                                  pick("");
                                  limit("");
                                })
                              }
                            >
                              Spara kursgräns
                            </button>
                            <p>
                              Första kursen är startvärde. Nästa passage ger högst en träff per
                              regel och handelsdag. Appen måste vara igång.
                            </p>
                          </section>
                          <section>
                            <h3>Rekyl efter nedgång</h3>
                            <p>
                              En aktie ned 2–6 % i dag som stigit minst 0,5 % sedan förra
                              kontrollen. Minst 1 miljon kr omsatt, kurs från 5 kr och spread högst
                              0,30 %. Ingen bedömning av framtida avkastning.
                            </p>
                            <button className="text-link" onClick={() => tab(3)}>
                              Justera notiser
                              <ArrowRight />
                            </button>
                          </section>
                        </div>
                      </div>
                    )}
                    {page === 2 && <Quality d={d} />}
                    {page === 3 && (
                      <>
                        <div className="setup-heading">
                          <span className="brief-date">
                            {welcome ? "Kom igång" : "Inställningar"}
                          </span>
                          <h2>{welcome ? "Vad vill du mötas av?" : "Anpassa din översikt"}</h2>
                          <p>
                            {welcome
                              ? "Se vad som hänt sedan sist. Anslut din AI för en kort genomgång med källor, eller börja med marknaden direkt."
                              : "Du bestämmer vad som får skickas och när. Kurslistan och nyheterna fungerar utan AI."}
                          </p>
                        </div>
                        <div className="setup-grid">
                          <div>
                            <h3>
                              <Sparkles />
                              Din AI
                            </h3>
                            <label>
                              Tjänst
                              <select
                                value={p.provider}
                                disabled={login || !!busy}
                                onChange={(e) => {
                                  const id = e.target.value;
                                  const choice = d.ai.choices.find((x) => x.id === id);
                                  models([]);
                                  set({
                                    provider: id,
                                    model: id === "chatgpt" ? (d.ai.models[0]?.slug ?? "") : "",
                                    remember: id === "chatgpt" && d.remembered,
                                    auto:
                                      p.start &&
                                      p.frequency !== "manual" &&
                                      (choice?.kind === "local" || choice?.kind === "plan"),
                                  });
                                }}
                              >
                                {d.ai.choices.map((x) => (
                                  <option key={x.id} value={x.id}>
                                    {x.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            {provider?.kind === "plan" && (
                              <>
                                {!d.ai.connected ? (
                                  <>
                                    <button
                                      className="outline"
                                      disabled={!!busy}
                                      onClick={() =>
                                        void perform("Öppnar anslutning", async () => {
                                          if (login) {
                                            await call("cancelLogin");
                                            auth(false);
                                          } else if (d.remembered) {
                                            await run("restore");
                                            await read();
                                          } else {
                                            await call("signin");
                                            auth(true);
                                          }
                                        })
                                      }
                                    >
                                      {login
                                        ? "Avbryt inloggning"
                                        : d.remembered
                                          ? "Återanslut ChatGPT"
                                          : "Anslut ChatGPT"}
                                      <ExternalLink />
                                    </button>
                                    <p>
                                      {login
                                        ? "Slutför inloggningen hos OpenAI och återvänd hit."
                                        : "Kräver en behörig app och en ChatGPT-plan som stöder anslutningen."}
                                    </p>
                                  </>
                                ) : (
                                  <label>
                                    Modell
                                    <select
                                      value={p.model}
                                      onChange={(e) => set({ model: e.target.value })}
                                    >
                                      <option value="">Välj modell</option>
                                      {d.ai.models.map((m) => (
                                        <option key={m.slug} value={m.slug}>
                                          {m.label}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                )}
                                {d.canRemember && (
                                  <Switch
                                    label="Kom ihåg ChatGPT"
                                    note="Spara en förnybar anslutning skyddad av ditt Windows-konto. Annars behövs ny inloggning efter omstart."
                                    on={p.remember}
                                    set={(remember) => set({ remember })}
                                  />
                                )}
                                {(d.ai.connected || d.remembered) && (
                                  <button
                                    className="text-link"
                                    disabled={!!busy}
                                    onClick={() =>
                                      void perform("Kopplar från", async () => {
                                        const r = await run<{ revoked?: boolean }>("forget");
                                        set({ remember: false, model: "", auto: false });
                                        answer(undefined);
                                        if (r.revoked === false)
                                          fail(
                                            "Lokalt frånkopplad. Återkallelse kunde inte bekräftas. Kontrollera anslutningen i ChatGPT.",
                                          );
                                      })
                                    }
                                  >
                                    Koppla från och glöm ChatGPT
                                  </button>
                                )}
                              </>
                            )}
                            {provider?.kind === "local" && (
                              <>
                                <button
                                  className="outline"
                                  onClick={() =>
                                    void perform("Hämtar modeller", async () => {
                                      const list = await call<string[]>("models", {
                                        provider: p.provider,
                                      });
                                      models(list);
                                      set({ model: list[0] ?? "" });
                                    })
                                  }
                                >
                                  Hitta installerade modeller
                                </button>
                                <label>
                                  Modell
                                  <select
                                    value={p.model}
                                    onChange={(e) => set({ model: e.target.value })}
                                  >
                                    <option value="">Välj modell</option>
                                    {[...new Set([...locals, p.model])].filter(Boolean).map((x) => (
                                      <option key={x}>{x}</option>
                                    ))}
                                  </select>
                                </label>
                              </>
                            )}
                            {provider && ["custom", "api"].includes(provider.kind) && (
                              <label>
                                Modell-id
                                <input
                                  value={p.model}
                                  onChange={(e) => set({ model: e.target.value })}
                                />
                                <small>
                                  Du granskar varje anrop och anger eventuell nyckel då. Nyckeln
                                  sparas inte.
                                </small>
                              </label>
                            )}
                            <Switch
                              label="Visa översikt vid start"
                              on={p.start}
                              set={(start) => set({ start, auto: start && p.auto })}
                            />
                            {autoOK && p.start && (
                              <label>
                                AI-brief
                                <select
                                  value={p.auto ? p.frequency : "manual"}
                                  onChange={(e) =>
                                    set({
                                      frequency: e.target.value as Prefs["frequency"],
                                      auto: e.target.value !== "manual",
                                    })
                                  }
                                >
                                  <option value="startup">Varje gång appen startar</option>
                                  <option value="daily">Vid första starten varje dag</option>
                                  <option value="manual">Bara när jag ber om den</option>
                                </select>
                              </label>
                            )}
                          </div>
                          <div>
                            <h3>
                              <Bell />
                              Det här vill jag veta
                            </h3>
                            <Switch
                              label="Notiser i terminalen"
                              note="Olästa träffar samlas vid klockan. Appen måste vara igång."
                              on={p.alerts}
                              set={(alerts) => set({ alerts })}
                            />
                            <Switch
                              label="Viktiga nyheter"
                              note="Bland annat rapporter, vinstvarningar, penningpolitiska besked och handelsstopp."
                              disabled={!p.alerts}
                              on={p.headlines}
                              set={(headlines) => set({ headlines })}
                            />
                            <Switch
                              label="Rekyl efter nedgång"
                              note="Bevaka likvida aktier på Stockholmsbörsen som börjat återhämta sig."
                              disabled={!p.alerts}
                              on={p.recovery}
                              set={(recovery) => set({ recovery })}
                            />
                            <Switch
                              label="Avisera i Windows"
                              note="Vid nya träffar i bakgrunden. Systemnotiser kräver installerad app. Inga aktienamn visas på låsskärmen."
                              disabled={!p.alerts}
                              on={p.desktop}
                              set={(desktop) => set({ desktop })}
                            />
                            <div className="local-hint">
                              <ShieldCheck />
                              <span>
                                BankID är separat. Notiser och AI-svar kan aldrig lägga en order.
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="brief-buttons">
                          {p.auto && (
                            <p className="brief-disclosure">
                              Upp till tio offentliga rubriker eller kursobservationer, källor,
                              tider och marknadsbredd skickas till {provider?.label}. Valda aktier
                              kan framgå. Din kvot kan användas. Inga bankuppgifter.
                            </p>
                          )}
                          {welcome ? (
                            <button
                              className="outline"
                              disabled={!!busy || login}
                              onClick={() =>
                                void perform("Sparar", () =>
                                  save({
                                    ...p,
                                    provider: "copy",
                                    auto: false,
                                    remember: false,
                                    model: "",
                                    frequency: "manual",
                                  }),
                                )
                              }
                            >
                              Fortsätt utan AI
                            </button>
                          ) : (
                            <button
                              className="outline"
                              disabled={!!busy || login}
                              onClick={() => {
                                edit(undefined);
                                tab(0);
                              }}
                            >
                              Avbryt
                            </button>
                          )}
                          <button
                            className="primary"
                            disabled={!ready || !!busy || login}
                            onClick={() => void perform("Sparar", () => save(p))}
                          >
                            {p.auto ? "Spara och aktivera AI-brief" : "Spara inställningar"}
                            <ArrowRight />
                          </button>
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            </dialog>
          )}
          {review && (
            <Review
              plan={review}
              close={() => {
                if (review.uid) void run("cancel", { uid: review.uid }).catch(() => {});
                preview(undefined);
              }}
              onSend={(key) => {
                const uid = review.uid;
                preview(undefined);
                void perform("Hämtar AI-brief", async () =>
                  answer(await run<Summary>("ask", { uid, key })),
                );
              }}
            />
          )}
        </>,
        document.body,
      )}
    </>
  );
}
