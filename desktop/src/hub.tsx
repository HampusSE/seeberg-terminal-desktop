import type { Favorites } from "./favorites";
import { localSearch, type Board } from "./stockholm";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import {
  Wallet,
  Search,
  ShieldCheck,
  ArrowRight,
  RefreshCw,
  LogOut,
  Star,
  Landmark,
  ExternalLink,
  QrCode,
  ArrowDownToLine,
} from "lucide-react";
import { type Target, type Go, time, call } from "./data";
import {
  read,
  sample,
  stamp,
  types,
  positions,
  typesafe,
  type Type,
  type Session,
  type Info,
  type Hit,
  type Search as Results,
} from "./bank";
import {
  Analyst,
  PortfolioView,
  Deal,
  Automation,
  Scanner,
  QuoteTrial,
  ScanTrial,
  EntryRules,
} from "./portfolio";
import { Profile } from "./profile";
import "./bank.css";
const pages = ["Utforska", "Portfölj", "Transaktioner", "Listor", "Order", "Automatik"];
const phases: Record<string, string> = {
  login: "Logga in med BankID",
  testing: "Kursprov pågår",
  scanning: "Urvalsprov pågår",
  checking: "Kontrollerar Investor B i samma session",
  holdings: "Läser innehav",
  overview: "Läser konton",
  select: "Välj konton nedan",
  refresh: "Uppdaterar konton",
  extras: "Kontrollerar valda uppgifter",
  ready: "Ansluten",
  closed: "Banksessionen avslutades",
  failed: "Delningen avbröts",
  retryOverview: "Kontosvaret uteblev",
  retryHoldings: "Innehavssvaret uteblev",
  offline: "Frånkopplad",
  expired: "Tiden gick ut",
};
const listErrors = {
  denied: "Avanza nekade läsning av listorna.",
  limited: "Avanza begränsade antalet uppslag. Vänta innan du försöker igen.",
  format: "Avanzas svar hade ett annat format än väntat.",
  menu: "Ingen entydig väg till bevakningslistorna hittades i menyn.",
  other: "Sidan använde en annan listkälla som ännu inte stöds.",
  timeout: "Listorna svarade inte i tid.",
  unknown: "Listorna kunde inte läsas.",
};
function same(v: Info | undefined, h: Hit) {
  return v?.type === h.type && v.book === h.book;
}
export default function Hub({
  route,
  active,
  go,
  board,
  onPublicStock,
  favorites,
}: {
  route: Target;
  active: boolean;
  go: Go;
  board?: Board;
  favorites: Favorites;
  onPublicStock: (book: string, info: Info) => void;
}) {
  const [s, set] = useState<Session>({ state: "offline", configured: true }),
    [tab, show] = useState(0),
    [now, tick] = useState(Date.now());
  const [history, past] = useState(false),
    [lists, choose] = useState(false),
    [minutes, limit] = useState(60),
    [plan, review] = useState<{
      expires: number;
      token: string;
      options: { mode?: string; scan?: boolean; compare?: boolean };
    }>(),
    [ids, pick] = useState<number[]>([]);
  const [q, term] = useState(""),
    [type, kind] = useState<Type | "all">("all"),
    [results, save] = useState<Results>(),
    [opening, label] = useState<string>(),
    [v, view] = useState<Info>();
  const [loadingBook, setLoadingBook] = useState<string>();
  const previewStock = board?.rows.find((r) => r.book === loadingBook);
  const [error, fail] = useState(""),
    [busy, wait] = useState(""),
    [auto, follow] = useState(false);
  const list = favorites.hits;
  const lock = useRef(false),
    serial = useRef(0),
    poll = useRef(0),
    lastSession = useRef<string | undefined>(undefined),
    input = useRef<HTMLInputElement>(null);
  const local =
    (type === "all" || type === "STOCK") && board && q.trim().length > 1
      ? localSearch(board.rows, q).slice(0, 6)
      : [];
  const foreground = useRef(active);
  foreground.current = active;
  const p = s.portfolio;
  const accountView = tab === 1 || tab === 2;
  const online = !!s.id && s.state === "ready";
  function accept(data: Session) {
    if (lastSession.current !== data.id) {
      if (waiting.current > handled.current) handled.current = waiting.current;
      lastSession.current = data.id;
      serial.current++;
      pick([]);
      follow(false);
      view(undefined);
      review(undefined);
      save(undefined);
      term("");
      fail("");
    }
    set(data);
  }
  async function status() {
    const step = ++poll.current;
    try {
      const x = await read<Session>("status");
      if (step === poll.current) accept(x);
    } catch {
      if (step === poll.current) {
        accept({ state: "offline", configured: false });
        fail("Den lokala tjänsten svarar inte.");
      }
    }
  }
  useEffect(() => {
    if (!active && !s.id) return;
    void status();
    const timer = setInterval(() => tick(Date.now()), 1000);
    const second = s.id ? setInterval(status, s.state === "ready" ? 1300 : 500) : undefined;
    return () => {
      clearInterval(timer);
      clearInterval(second);
    };
  }, [active, s.id, s.state]);
  useEffect(() => {
    if (!s.id) return;
    if (s.until && now >= s.until) {
      accept({ state: "expired", configured: true });
      void status();
    } else if (p && now - p.observed >= 900000) {
      set({ ...s, portfolio: undefined });
      void status();
    }
  }, [now]);
  useEffect(() => {
    if (!active) follow(false);
  }, [active]);
  async function perform(title: string, fn: (valid: () => boolean) => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    const id = ++serial.current;
    wait(title);
    fail("");
    try {
      await fn(() => id === serial.current);
    } catch (e) {
      if (id === serial.current) {
        fail(String(e));
        follow(false);
      }
    } finally {
      lock.current = false;
      wait("");
    }
  }
  async function close() {
    serial.current++;
    poll.current++;
    accept({ state: "offline", configured: true });
    try {
      await read("close");
    } catch {
      fail("Kunde inte bekräfta frånkopplingen. Stäng terminalen.");
    }
  }
  function bank(cmd: string, args: Record<string, unknown> = {}) {
    perform("Ansluter", async (valid) => {
      if (cmd === "review") {
        const x = await read<NonNullable<typeof plan>>(cmd, args);
        if (valid()) review(x);
      } else {
        const data = await read<Session>(cmd, args);
        if (valid()) {
          poll.current++;
          accept(data);
          if (cmd === "connect") show(plan?.options.mode === "test" ? 5 : 1);
        }
      }
    });
  }
  function visit(page: string) {
    follow(false);
    perform("Öppnar Avanza", async () => {
      await read("bank-page", {
        page,
        id: s.id,
        selection: page === "instrument" && v ? { book: v.book, type: v.type } : undefined,
      });
      await status();
    });
  }
  function login(token: string) {
    bank("connect", { token });
  }
  function find(text = q, t = type) {
    if (!text.trim()) return;
    show(0);
    follow(false);
    save(undefined);
    label(undefined);
    setLoadingBook(undefined);
    perform("Söker", async (valid) => {
      const x = await read<Results>("find", { query: text.trim(), type: t });
      if (valid() && input.current?.value.trim() === text.trim()) save(x);
    });
  }
  const handled = useRef(-1),
    waiting = useRef(-1);
  useEffect(() => {
    if (!active || handled.current === route.n) return;
    if (route.tool === "current" || route.tool === "search") {
      if (lock.current) {
        if (busy !== "Hämtar instrument" && busy !== "Söker") {
          handled.current = route.n;
          fail("Avsluta den pågående åtgärden och välj instrument igen.");
          return;
        }
        // Only replace an obsolete read. Neither bank actions nor session transitions are queued.
        if (waiting.current !== route.n) {
          waiting.current = route.n;
          serial.current++;
          follow(false);
          view(undefined);
          save(undefined);
          show(0);
          fail("");
          setLoadingBook(route.tool === "current" ? route.book : undefined);
          label(board?.rows.find((r) => r.book === route.book)?.name ?? route.source);
        }
        return;
      }
    }
    handled.current = route.n;
    if (route.tool === "practice") {
      show(5);
      return;
    }
    if (route.tool === "current" && route.book) {
      term("");
      save(undefined);
      load("STOCK", route.book);
      return;
    }
    if (route.tool === "search" && route.source) {
      term(route.source);
      kind("all");
      find(route.source, "all");
    }
  }, [route.n, busy, active]);
  function load(type: Type, book: string, span = "today", quick = false) {
    if (lock.current) return;
    if (!quick) {
      setLoadingBook(type === "STOCK" ? book : undefined);
      show(0);
      follow(false);
      view(undefined);
      label(
        board?.rows.find((x) => type === "STOCK" && x.book === book)?.name ??
          results?.hits.find((h) => h.book === book && h.type === type)?.title ??
          list.find((h) => h.book === book && h.type === type)?.title,
      );
    }
    perform("Hämtar instrument", async (valid) => {
      const x = await read<Info>("instrument", {
        type,
        book,
        span,
        quick: quick && !(type === "STOCK" && span === "today"),
      });
      if (!valid()) return;
      if (x.book !== book || x.type !== type)
        throw Error("Avanza svarade för ett annat instrument. Välj instrumentet igen.");
      if (
        foreground.current &&
        !s.id &&
        type === "STOCK" &&
        x.type === type &&
        x.book === book &&
        x.access !== "session"
      )
        onPublicStock(book, x);
      view((old) =>
        quick && old && old.book === x.book && old.type === x.type
          ? {
              ...x,
              news: x.news ?? old.news,
              newsAt: x.newsAt ?? old.newsAt,
              newsStale: x.news == null && old.newsAt !== undefined,
              reports: x.reports ?? old.reports,
            }
          : x,
      );
    });
  }
  useEffect(() => {
    if (!auto || !v || !active || tab !== 0) return;
    const timer = setInterval(() => load(v.type, v.book, v.span, true), 60000);
    return () => clearInterval(timer);
  }, [auto, v, active, tab]);
  function toggle() {
    if (!v) return;
    const listed = v.type === "STOCK" && board?.rows.some((r) => r.book === v.book);
    favorites.toggle(
      listed ? v.book : { book: v.book, type: v.type, title: v.name, currency: v.currency },
    );
  }
  function hits(rows: Hit[]) {
    return rows.map((h) => (
      <button
        key={h.type + h.book}
        className="bhit"
        disabled={!!busy}
        aria-pressed={same(v, h)}
        onClick={() => load(h.type, h.book)}
      >
        <span>
          <b>{h.title}</b>
          <small>
            {positions[h.type]} · {h.currency ?? h.country ?? "Avanza"} · {h.book}
          </small>
        </span>
        <ArrowRight />
      </button>
    ));
  }
  const connect = (
    <section className="panel bpanel">
      <h2>
        <Landmark /> {s.id ? "BankID-session" : "Anslut Avanza"}
      </h2>
      {s.id ? (
        <>
          <strong className={online ? "gain" : ""}>{phases[s.state]}</strong>
          <small>Senast till {time(s.until!)} · Avanza kan avsluta tidigare.</small>
          {["retryOverview", "retryHoldings"].includes(s.state) && (
            <>
              <small>Du kan läsa in kontona igen utan att starta om BankID.</small>
              <button
                className="outline"
                disabled={!!busy}
                onClick={() => bank("retry", { id: s.id })}
              >
                <RefreshCw /> Försök igen
              </button>
            </>
          )}
          {online && (
            <>
              <p>
                {p
                  ? "Kontobild " + stamp(p.observed)
                  : "Kontobilden har löpt ut. Läs in en ny i samma session."}
              </p>
              <button className="outline" disabled={!!busy} onClick={() => bank("refresh")}>
                <RefreshCw /> Läs in konton igen
              </button>
            </>
          )}
          <button className="outline" onClick={close}>
            <LogOut /> Koppla från
          </button>
        </>
      ) : !s.configured ? (
        <>
          <strong>Avanza MCP är inte anslutet</strong>
          <p>
            För instrument och BankID behöver du en egen lokal installation av Avanza MCP. Du kan
            använda marknadslistan och simulatorn utan den.
          </p>
          <button
            className="outline"
            onClick={() => void call("setup/guide").catch((e) => fail(String(e)))}
          >
            Avanza MCP på GitHub <ExternalLink />
          </button>
          <details>
            <summary>Anslut en befintlig installation</summary>
            <p>
              Öppna datamappen och skapa <code>market-root.txt</code>. Skriv den fullständiga
              sökvägen till projektmappen på en rad utan citattecken. Spara filen och starta om
              terminalen.
            </p>
            <p>
              Välj bara betrodd kod med installerade beroenden. Terminalen kör kod från den mapp du
              anger. Dela aldrig datamappen.
            </p>
            <button
              className="outline"
              onClick={() => void call("setup/folder").catch((e) => fail(String(e)))}
            >
              Öppna datamappen <ExternalLink />
            </button>
          </details>
        </>
      ) : plan?.options.mode === "test" ? (
        <>
          {plan.options.scan ? (
            <>
              <strong>
                {plan.options.compare
                  ? "Tre strategier · 30 min"
                  : "Urval på Stockholmsbörsen · 10 min"}
              </strong>
              <p>
                Efter BankID startar passet med 1 000 fiktiva kronor
                {plan.options.compare ? " per strategi" : ""}. Högst 250 kr per position. Nytt urval
                ungefär varje minut. En öppen position kontrolleras ungefär var 30:e sekund och var
                15:e sekund nära slutet. Automatisk frånkoppling efter passet.
              </p>
              {plan.options.compare && <EntryRules />}
              <small>
                En fördröjd lista ger förslag. Varje övningsaffär kräver ett verifierat avslut och
                ett nytt prispar, högst 30 sekunder gamla. Ingen kontoläsning, AI eller bankorder.
                Kontrollera mottagaren i BankID.
              </small>
              <details>
                <summary>Regler för passet</summary>
                <p>
                  {!plan.options.compare && "Köp vid korsning uppåt för SMA 5/20. "}Högst 0,30 %
                  spread, positiv dagsutveckling upp till 5 %, beräknad omsättning minst 1 mnkr.
                  Sälj vid korsning nedåt för SMA 5/20, riskgräns eller nära slutet. Avgift per sida
                  0,10 %, minst 1 kr. En position kan finnas kvar om pris saknas.
                </p>
              </details>
            </>
          ) : (
            <>
              <strong>Investor B · två minuter</strong>
              <p>
                Efter BankID startar ett övningspass med 1 000 fiktiva kronor. Vi jämför kurstider
                med den publika listan. Två mätningar, sedan kopplas Avanza från.
              </p>
              <small>
                Enbart marknadsdata. Ingen kontoläsning, AI eller riktig order. Bankens egen sida
                kan visa konton när du loggar in. Kontrollera mottagaren i BankID.
              </small>
              <small>
                Endast verifierad realtid. Högst 250 kr per köp inklusive avgift och påslag. Kostar
                en aktie mer kan vi ändå prova kursflödet.
              </small>
            </>
          )}
          <button
            className="primary"
            disabled={!!busy || now >= plan.expires}
            onClick={() => login(plan.token)}
          >
            {now >= plan.expires ? "Tiden gick ut" : "Öppna BankID och starta provet"}
          </button>
          <button onClick={() => review(undefined)}>Tillbaka</button>
        </>
      ) : plan ? (
        <>
          <p>
            Logga in med BankID och välj dina egna konton.{" "}
            {history ? "En sida transaktioner. " : ""}
            {lists ? "Listor för hela användaren. " : ""}Dagskurser och konton läses i bakgrunden.
            Kontobilden rensas efter 15 minuter.
          </p>
          <p>
            {s.probe &&
              "Kopplingsprov · Investor B och en extra kontoläsning görs efter ditt val. Bara resultatkoder sparas lokalt för provet. "}
            Avanzas inloggningssida visas här. Kontrollera mottagaren i BankID. Bankvyn kan visa
            alla dina konton. Terminalen skickar inga order eller betalningar.
          </p>
          <button
            className="primary"
            disabled={!!busy || now >= plan.expires}
            onClick={() => login(plan.token)}
          >
            {now >= plan.expires ? "Tiden gick ut" : "Öppna BankID"}
          </button>
          <button onClick={() => review(undefined)}>Tillbaka</button>
        </>
      ) : (
        <>
          <button
            className="outline"
            disabled={!!busy}
            onClick={() => bank("review", { mode: "test" })}
          >
            <ShieldCheck /> Prova realtid · 2 min
          </button>
          <button
            className="outline"
            disabled={!!busy}
            onClick={() => bank("review", { mode: "test", scan: true })}
          >
            <ShieldCheck /> Prova urval · 10 min
          </button>
          <button
            className="outline"
            disabled={!!busy}
            onClick={() => bank("review", { mode: "test", scan: true, compare: true })}
          >
            <ShieldCheck /> Jämför strategier · 30 min
          </button>
          <small>
            Alla tre proven använder BankID och enbart marknadsdata. Du behöver inte välja konto.
          </small>
          <strong>Portfölj och kurser</strong>
          <p>
            Logga in en gång och välj konton för den här sessionen. Det kräver tillstånd att läsa
            via Avanza MCP.
          </p>
          <label className="bcheck">
            <input type="checkbox" checked={history} onChange={(e) => past(e.target.checked)} />
            Transaktioner · en sida
          </label>
          <label className="bcheck">
            <input type="checkbox" checked={lists} onChange={(e) => choose(e.target.checked)} />
            Bevakningslistor
          </label>
          <label>
            Maximal session
            <select value={minutes} onChange={(e) => limit(+e.target.value)}>
              {[15, 60, 480].map((n, i) => (
                <option value={n} key={n}>
                  {["15 minuter", "1 timme", "8 timmar"][i]}
                </option>
              ))}
            </select>
          </label>
          <button
            className="primary"
            disabled={!!busy}
            onClick={() => bank("review", { history, lists, minutes })}
          >
            <ShieldCheck /> Granska åtkomst
          </button>
          <small>Du loggar in här i terminalen. Sessionen stannar på datorn.</small>
        </>
      )}
    </section>
  );
  const select = s.state === "select" && (
    <section className="panel bpanel">
      <h2>Vilka konton vill du visa?</h2>
      <p>
        Välj bara egna konton. K1 blir det första du markerar. Du ser kontonamn och konto-id lokalt
        i portföljen.
      </p>
      {s.accounts?.map((a) => (
        <label key={a.index} className="bcheck">
          <input
            type="checkbox"
            checked={ids.includes(a.index)}
            onChange={(e) =>
              pick(e.target.checked ? [...ids, a.index] : ids.filter((i) => i !== a.index))
            }
          />
          {a.label} · {a.count} innehav{" "}
          {ids.includes(a.index) ? "· K" + (ids.indexOf(a.index) + 1) : ""}
        </label>
      ))}
      <button
        className="primary"
        disabled={!ids.length || !!busy}
        onClick={() => bank("select", { id: s.id, indices: ids })}
      >
        Visa valda konton
      </button>
    </section>
  );
  const explore = (
    <section className="panel bpanel">
      <form
        className="brow"
        onSubmit={(e) => {
          e.preventDefault();
          find();
        }}
      >
        <input
          ref={input}
          aria-label="Sök hos Avanza"
          value={q}
          maxLength={64}
          placeholder="Sök namn eller ticker hos Avanza"
          onChange={(e) => {
            term(e.target.value);
            save(undefined);
          }}
        />
        <select
          value={type}
          onChange={(e) => {
            kind(e.target.value as Type | "all");
            save(undefined);
          }}
          aria-label="Instrumenttyp"
        >
          <option value="all">Alla</option>
          {Object.entries(types).map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
        </select>
        <button title="Sök" className="primary" disabled={!!busy || !q.trim()}>
          <Search /> Sök
        </button>
      </form>
      {local.length > 0 && !results && (
        <>
          <small>Svenska träffar · sök för fler marknader</small>
          <div className="bhits">
            {hits(
              local.map((x) => ({
                type: "STOCK",
                book: x.book,
                title: x.name + " (" + x.ticker + ")",
                currency: x.currency,
                country: "SE",
              })),
            )}
          </div>
        </>
      )}
      {results ? (
        <>
          <small>
            {results.hits.length} av {results.count ?? "okänt antal"} träffar{" "}
            {results.complete ? "" : " · begränsat urval, precisera sökningen"}
          </small>
          <div className="bhits">{hits(results.hits)}</div>
        </>
      ) : (
        <small>Aktier, fonder, ETF:er och index · upp till 12 träffar per sökning.</small>
      )}
    </section>
  );
  if (s.state === "scanning" && s.scan)
    return (
      <main key="scan-trial" className="bankdesk" hidden={!active}>
        <ScanTrial job={s.scan} now={now} stop={close} />
      </main>
    );
  if (s.state === "testing" && s.job)
    return (
      <main className="bankdesk" hidden={!active}>
        <QuoteTrial job={s.job} now={now} stop={close} />
      </main>
    );
  return (
    <main className="bankdesk" hidden={!active}>
      {(s.state === "login" || s.panel) &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label="Bankvy" className="bankwindow">
            <div className="bankwindowbar">
              <ShieldCheck />
              <strong>www.avanza.se</strong>
              <span>{s.state === "login" ? "Logga in med BankID" : "Bankärenden"}</span>
              <div className="push" />
              <small>
                {s.state === "login"
                  ? "Kontrollera mottagaren i BankID"
                  : "Du godkänner själv hos Avanza"}{" "}
                · till {time(s.until!)}
              </small>
              {s.state === "login" ? (
                <button className="outline" onClick={close}>
                  Avbryt
                </button>
              ) : (
                <button className="primary" onClick={() => bank("return", { id: s.id })}>
                  Tillbaka till terminalen
                </button>
              )}
            </div>
            <div className="openingbank">
              <QrCode />
              <strong>{s.state === "login" ? "Öppnar inloggningen" : "Öppnar bankvyn"}</strong>
            </div>
          </div>,
          document.body,
        )}
      <div className="brow btop">
        <Wallet />
        <h1>Min Avanza</h1>
        <div className="push" />
        {busy && <small role="status">{busy}…</small>}
        <span className={online ? "gain" : s.id ? "warn" : ""}>{phases[s.state]}</span>
        {s.id && (
          <button title="Koppla från Avanza" onClick={close}>
            <LogOut />
          </button>
        )}
      </div>
      {s.scanResult && <ScanTrial job={s.scanResult} now={now} stop={close} />}
      {s.trialResult && <QuoteTrial job={s.trialResult} now={now} stop={close} />}
      <div className="brow btabs">
        {pages.map((t, i) => (
          <button
            key={t}
            aria-pressed={tab === i}
            onClick={() => {
              follow(false);
              show(i);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {s.state === "failed" && (
        <p role="status" className="warn">
          {s.lastStep === "login"
            ? "Inloggningen kunde inte bekräftas."
            : s.lastStep === "testing"
              ? "Kursprovet kunde inte starta. Kontrollera återstående handelstid."
              : s.lastStep === "overview"
                ? "Kontoöversikten kunde inte läsas."
                : s.lastStep === "holdings"
                  ? "Innehaven kunde inte verifieras mot kontolistan."
                  : "Kontobilden kunde inte sammanställas."}{" "}
          Sessionen är stängd.
        </p>
      )}
      {error && (
        <p role="status" className="warn">
          {error}
        </p>
      )}
      <div className="bgrid">
        <div className="bcol">
          {select}
          {tab === 0 && (
            <>
              {explore}
              {!v && busy === "Hämtar instrument" && (
                <section className="panel instrument-wait" role="status">
                  <h2>{opening || "Hämtar instrument"}</h2>
                  {previewStock && (
                    <p>
                      Senast {previewStock.price ?? "–"} {previewStock.currency} ·{" "}
                      {previewStock.time ? stamp(previewStock.time) : "ingen kurstid"} · offentlig
                      lista, realtid ej bekräftad
                    </p>
                  )}
                  <small>Hämtar graf och underlag hos Avanza…</small>
                  <div className="start-line" />
                </section>
              )}
              {v ? (
                <Profile
                  v={v}
                  onLoad={(span) => load(v.type, v.book, span)}
                  toggle={toggle}
                  star={list.some((h) => same(v, h))}
                  now={now}
                  auto={auto}
                  follow={follow}
                  open={load}
                />
              ) : (
                !results &&
                !busy && (
                  <section className="panel bpanel">
                    <h2>Öppna ett instrument</h2>
                    <small>
                      Hämta aktuellt underlag från Avanza. Det går också utan inloggning.
                    </small>
                    {hits(sample)}
                  </section>
                )
              )}
            </>
          )}
          {accountView && p && (
            <PortfolioView key={s.id + ":" + tab} p={p} transactions={tab === 2} open={load} />
          )}
          {accountView && !p && !select && s.state !== "login" && (
            <section className="panel bpanel">
              <h2>{pages[tab]}</h2>
              <p>
                {s.id
                  ? online
                    ? "Läs in konton igen för en ny bild."
                    : phases[s.state]
                  : "Anslut med BankID för att visa dina uppgifter här."}
              </p>
            </section>
          )}
          {tab === 3 && (
            <>
              <section className="panel bpanel">
                <h2>
                  <Star /> Mina favoriter
                </h2>
                <p>
                  Stjärnan sparar på datorn. Aktier från den svenska kurslistan visas också i
                  Bevakning.
                </p>
                <button className="outline" onClick={() => go("list", "")}>
                  Min lista i Bevakning <ArrowRight />
                </button>
                {hits(list)}
              </section>
              <section className="panel bpanel">
                <h2>Avanzas listor</h2>
                {!p?.watch ? (
                  <p>Välj listor när du ansluter med BankID.</p>
                ) : !p.lists ? (
                  <p>
                    {listErrors[p.listIssue ?? "unknown"]} Antalet är okänt. Du kan fortfarande
                    spara egna favoriter med stjärnan i Utforska.
                  </p>
                ) : (
                  <>
                    <small>
                      {p.visibleTypes
                        ? "Ofullständig lista · endast synliga instrument i Avanzas valda tabell."
                        : (p.partialLists ? "Ofullständigt urval · " : "") +
                          p.lists.length +
                          " lästa listor. Ett okänt id prövas som aktie. Typen kontrolleras vid öppning."}
                    </small>
                    {p.lists.map((l) => (
                      <details key={l.id}>
                        <summary>
                          {l.id} · {l.books.length} instrument
                        </summary>
                        {l.books.map((b) => {
                          const h =
                            p.positions.find((x) => x.book === b) ??
                            [...sample, ...list].find((x) => x.book === b);
                          return (
                            <button
                              key={b}
                              onClick={() =>
                                load(
                                  p.visibleTypes?.[b] ?? (h && typesafe(h.type) ? h.type : "STOCK"),
                                  b,
                                )
                              }
                            >
                              {h
                                ? "title" in h
                                  ? h.title
                                  : h.name
                                : (p.visibleTypes?.[b]
                                    ? positions[p.visibleTypes[b]] + " · "
                                    : "") + b}
                            </button>
                          );
                        })}
                      </details>
                    ))}
                  </>
                )}
              </section>
            </>
          )}
          {tab === 4 &&
            (v ? (
              <Deal key={v.book + ":" + p?.observed} p={p} now={now} v={v} />
            ) : (
              <section className="panel bpanel">
                <h2>Orderförslag</h2>
                <p>Välj en svensk aktie i Utforska. Granska sedan konto och belopp här.</p>
                <button className="outline" onClick={() => show(0)}>
                  Utforska aktier
                </button>
              </section>
            ))}
          {tab === 5 && <Scanner key={s.id ?? "guest"} s={s} now={now} />}
          {tab === 5 && s.scan?.state !== "running" && (
            <Automation key={s.id + ":" + v?.book} s={s} v={v} now={now} />
          )}
        </div>
        <div className="bcol">
          {connect}
          {online && (
            <section className="panel bpanel">
              <h2>
                <Landmark /> Bankärenden
              </h2>
              <button className="primary" disabled={!!busy} onClick={() => visit("deposit")}>
                <ArrowDownToLine /> Sätt in pengar
              </button>
              {v && (
                <button className="outline" disabled={!!busy} onClick={() => visit("instrument")}>
                  Öppna {v.name} i bankvyn
                </button>
              )}
              <div className="banklinks">
                {(
                  [
                    ["overview", "Min ekonomi"],
                    ["holdings", "Innehav"],
                    ["transactions", "Transaktioner"],
                    ["lists", "Mina bevakningar"],
                    ["screen", "Aktiescreener"],
                    ["monthly", "Månadssparande"],
                    ["savings", "Sparkonto"],
                    ["goals", "Gemensamma sparmål"],
                  ] as const
                ).map(([id, label]) => (
                  <button key={id} disabled={!!busy} onClick={() => visit(id)}>
                    {label}
                    <ExternalLink />
                  </button>
                ))}
              </div>
              <small>
                Sidan öppnas i terminalen. Du väljer konto och belopp och godkänner själv hos
                Avanza. Läs in konton igen när du är klar.
              </small>
            </section>
          )}
          {tab === 0 && !v && previewStock && (!!busy || !!error) && (
            <section className="panel bpanel">
              <h2>{previewStock.name}</h2>
              <small>
                Publik aktielista · {stamp(previewStock.time ?? undefined)} · realtid ej bekräftad
              </small>
              <button className="outline" onClick={() => go("study", previewStock.book)}>
                Öppna bolagsstudie
              </button>
              {!busy && (
                <button className="outline" onClick={() => load("STOCK", previewStock.book)}>
                  Försök igen
                </button>
              )}
            </section>
          )}
          {v && [0, 4, 5].includes(tab) && (
            <section className="panel bpanel">
              <h2>{v.name}</h2>
              <small>
                {positions[v.type]} · {v.book} · {v.currency}
              </small>
              {tab === 0 &&
                v.type === "STOCK" &&
                board?.rows.some((r) => r.book === v.book && r.ticker) && (
                  <>
                    {" "}
                    {board?.rows.some(
                      (r) => r.book === v.book && r.venue === "XSTO" && r.currency === "SEK",
                    ) && (
                      <button className="outline" onClick={() => go("deep", v.book)}>
                        Bolagsanalys
                      </button>
                    )}
                    <button className="outline" onClick={() => go("study", v.book)}>
                      Öppna bolagsstudie
                    </button>
                    <button className="outline" onClick={() => go("analyse", v.book)}>
                      Analysera i AI-chatten
                    </button>
                  </>
                )}
              {tab !== 0 && (
                <button className="outline" onClick={() => show(0)}>
                  Visa instrument
                </button>
              )}
              {v.type === "STOCK" && v.exchange === "XSTO" && tab === 0 && (
                <div className="bsplit">
                  <button className="outline" onClick={() => show(4)}>
                    Orderförslag
                  </button>
                  <button className="outline" onClick={() => show(5)}>
                    Övningspass
                  </button>
                </div>
              )}
            </section>
          )}
          {((!!p && tab === 1) || (tab === 0 && v)) && (
            <Analyst
              key={tab + ":" + s.id + ":" + (tab === 1 ? p?.observed : v?.asOf)}
              portfolio={tab === 1}
              go={go}
            />
          )}
          {!v && tab === 0 && (
            <section className="panel bpanel">
              <h2>
                <Star /> Favoriter
              </h2>
              {list.length ? (
                hits(list.slice(0, 5))
              ) : (
                <p>Stjärnmarkera dina vanligaste instrument för att nå dem direkt.</p>
              )}
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
