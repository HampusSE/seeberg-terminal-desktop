import { useState, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, ChevronRight, Newspaper, Search, Pause, Play, RefreshCw } from "lucide-react";
import { call, date, time, news, readArticle, type Article, type Stock, type Tool } from "./data";
import { Companies } from "./chat-context";
import type { Board } from "./stockholm";
import type { Info } from "./bank";
import { remember, setting } from "./library";
import mark from "../../public/logo.svg";
import "./news.css";

type Story = {
  title: string;
  publisher: string;
  at: number;
  url?: string | null;
  updated?: number;
};
type Source = {
  key: string;
  publisher: string;
  stories: Story[];
  fetched?: number;
  unavailable?: boolean;
};
type Pack = { groups: Source[]; expires: number };
type Company = { book: string; stories: Story[]; fetched: number };
type Item = Story & {
  stock?: Stock;
  tag: string;
  group: string;
  key: string;
  stored?: string;
  checked?: number;
};
// Filtrera instrumentmeddelanden även vid fritextsökning. Emittentens egna
// bolagshändelser, t.ex. företrädesemissioner, ska fortfarande synas.
export const isProductNotice = (title: string) =>
  /\b(derivatives?|derivat|warrants?|mini futures?|certificates?|certifikat|turbo|options? expiration|structured products?)\b/i.test(
    title,
  );

export function publicStories(info: Info, stock: Stock, now = Date.now()): Company | undefined {
  const fetched = info.newsAt;
  if (
    info.type !== "STOCK" ||
    info.access === "session" ||
    info.span !== "today" ||
    info.book !== stock.book ||
    info.ticker !== stock.id ||
    !info.news ||
    info.newsStale ||
    !fetched ||
    !Number.isSafeInteger(fetched) ||
    fetched > now ||
    now - fetched > 90000
  )
    return;
  const stories = info.news
    .filter((n) => n.title && n.source && Number.isSafeInteger(n.at) && n.at > 0 && n.at <= fetched)
    .map(({ at, title, source, url }) => ({ at, title, publisher: source, url }));
  return { book: stock.book, fetched, stories };
}
const stamp = (t?: number | null) => (t ? date(t, true) + " " + time(t, true) : "–");
export function mergeSources(old: Source[], next: Source[]) {
  return next.map((group) => {
    const prev = old.find((x) => x.key === group.key);
    return group.unavailable && prev ? { ...prev, unavailable: true } : group;
  });
}
export function collectNews(rows: Stock[], companies: Record<string, Company>, sources: Source[]) {
  const set = new Map<string, Item>();
  const add = (item: Omit<Item, "key">) => {
    const key = JSON.stringify([
      item.publisher.toLowerCase(),
      item.at,
      item.title.toLowerCase().replace(/\s+/g, " "),
    ]);
    const old = set.get(key);
    if (
      !old ||
      (!old.url && item.url) ||
      (!!old.url === !!item.url && (item.checked ?? 0) > (old.checked ?? 0))
    )
      set.set(key, { ...item, key });
  };
  for (const stock of rows) {
    const c = companies[stock.book];
    if (c)
      for (const item of c.stories)
        add({ ...item, stock, checked: c.fetched, group: "Bolag", tag: stock.id });
  }
  for (const s of news(rows))
    add({
      ...s,
      stored: s.key,
      checked: s.stock.card?.newsAt ?? undefined,
      group: "Bolag",
      tag: s.stock.id,
    });
  for (const source of sources)
    for (const item of source.stories)
      add({
        ...item,
        checked: source.fetched,
        group: ["main", "first"].includes(source.key) ? "Börsmeddelanden" : "Makro",
        tag:
          source.key === "main"
            ? "Main Market"
            : source.key === "first"
              ? "First North"
              : source.publisher,
      });
  return [...set.values()].sort((a, b) => b.at - a.at || a.key.localeCompare(b.key));
}
function useSources(name: "news" | "notices", running: boolean, revision: number) {
  const [groups, set] = useState<Source[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState(false);
  const due = useRef(0);
  useEffect(() => {
    if (!running) return;
    let cancelled = false,
      h: number;
    async function check() {
      const now = Date.now();
      if (due.current > now && due.current - now < 310000) {
        h = window.setTimeout(check, due.current - now + 30);
        return;
      }
      wait(true);
      try {
        const data = await call<Pack>(name);
        if (cancelled) return;
        set((old) => mergeSources(old, data.groups));
        fail(false);
        due.current = data.expires;
      } catch {
        if (!cancelled) {
          fail(true);
          due.current = Date.now() + 60000;
        }
      } finally {
        if (!cancelled) {
          wait(false);
          h = window.setTimeout(check, Math.max(1000, due.current - Date.now() + 30));
        }
      }
    }
    void check();
    return () => {
      cancelled = true;
      clearTimeout(h);
      wait(false);
    };
  }, [name, running, revision]);
  return { groups, busy, error };
}
export function useNews(online: boolean, stock: Stock | undefined, revision: number) {
  const [running, apply] = useState(() => setting("publicFeed") === "on"),
    [asking, confirm] = useState(false),
    [companies, set] = useState<Record<string, Company>>({}),
    [message, note] = useState(""),
    [fetching, checking] = useState("");
  const macro = useSources("news", running && online, revision),
    exchange = useSources("notices", running && online, revision);
  const selected = useRef(stock?.book),
    last = useRef(0);
  selected.current = stock?.book;
  const book = stock?.book;
  function saveCompany(data: Company) {
    set((old) => {
      if ((old[data.book]?.fetched ?? 0) >= data.fetched) return old;
      const next = { ...old, [data.book]: data };
      const oldest = Object.values(next).sort(
        (a, b) => a.fetched - b.fetched || Number(a.book) - Number(b.book),
      );
      if (oldest.length > 20) delete next[oldest[0].book];
      return next;
    });
  }
  function seed(data: Company) {
    saveCompany(data);
    last.current = Math.max(last.current, data.fetched + 61000);
    note("");
  }
  useEffect(() => {
    note("");
    if (!online || !running || !book) return;
    let cancelled = false,
      timer: number;
    async function check() {
      if (last.current > Date.now() && last.current - Date.now() < 63000) {
        timer = window.setTimeout(check, last.current - Date.now() + 5);
        return;
      }
      const target = selected.current;
      if (!target) return;
      last.current = Date.now() + 61000;
      checking(target);
      note("");
      try {
        const data = await call<Company>("headlines", { book: target });
        if (!cancelled && selected.current === target && data.book === target) saveCompany(data);
      } catch (e) {
        if (!cancelled && selected.current === target) note(String(e));
      } finally {
        if (!cancelled) {
          checking("");
          timer = window.setTimeout(check, Math.max(1000, last.current - Date.now() + 5));
        }
      }
    }
    void check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      checking("");
    };
  }, [online, running, book, revision]);
  const groups = [...exchange.groups, ...macro.groups];
  return {
    groups,
    next: last.current,
    companies,
    seed,
    running,
    asking,
    cancel: () => confirm(false),
    accept: () => {
      confirm(false);
      apply(true);
      return remember("publicFeed", "on");
    },
    run: (next: boolean) => {
      if (next && !running) return confirm(true);
      if (!next) {
        apply(false);
        confirm(false);
        if (!remember("publicFeed", "off")) note("Pausen gäller bara tills du stänger appen.");
      }
    },
    message,
    fetching,
    working: macro.busy || exchange.busy || !!fetching,
    offline: !online,
    failed: macro.error || exchange.error,
  };
}
type Live = ReturnType<typeof useNews>;
export function Feed({
  rows,
  open,
  full = false,
  show,
  live,
  selected,
  board,
  pickCompany,
}: {
  rows: Stock[];
  open: Tool;
  full?: boolean;
  show?: (s: Stock) => void;
  live: Live;
  selected?: Stock;
  board?: Board;
  pickCompany?: (id: string) => void;
}) {
  const [choosing, choose] = useState(false);
  const [q, setQ] = useState(""),
    [scope, filter] = useState("Alla");
  const [includeProducts, products] = useState(false);
  const current = selected ?? rows[0];
  const single = scope === "Valt bolag";
  const items = collectNews(
    single ? (current ? [current] : []) : rows,
    live.companies,
    full && !single ? live.groups : [],
  ).filter(
    (s) =>
      (includeProducts || s.group !== "Börsmeddelanden" || !isProductNotice(s.title)) &&
      (scope === "Alla" || single || s.group === scope) &&
      [s.title, s.publisher, s.tag, s.stock?.name]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const checked = current && (live.companies[current.book]?.fetched ?? current.card?.newsAt);
  return (
    <>
      {full && (
        <>
          {choosing && pickCompany && (
            <Companies
              title="Nyheter för ett bolag"
              rows={rows}
              board={board}
              book={current?.book ?? ""}
              choose={(id) => {
                pickCompany(id);
                choose(false);
                filter("Valt bolag");
                setQ("");
              }}
              close={() => choose(false)}
            />
          )}
          <div className="section-title news-title">
            <h2>
              Nyheter <small>{items.length}</small>
            </h2>
            <label className="search">
              <Search />
              <input
                aria-label="Filtrera rubriker, bolag eller källor"
                placeholder="Filtrera rubriker, bolag eller källor"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <button
              className="outline"
              title="Pausa eller återuppta både nyhetsflödet och marknadslistan"
              aria-pressed={live.running}
              onClick={() => live.run(!live.running)}
            >
              {live.running ? <Pause /> : <Play />}
              {live.running ? "Pausa" : "Fortsätt"}
            </button>
          </div>
          <div className="news-nav">
            {["Alla", "Valt bolag", "Bolag", "Börsmeddelanden", "Makro"].map((title) => (
              <button
                key={title}
                aria-pressed={title === scope}
                onClick={() => filter(title)}
                disabled={title === "Valt bolag" && !current}
                title={title === "Valt bolag" ? current?.name : undefined}
              >
                {title === "Valt bolag"
                  ? (current?.id ?? title)
                  : title === "Bolag"
                    ? "Bolagsnyheter"
                    : title}
              </button>
            ))}
            {pickCompany && (
              <button className="pick-news" onClick={() => choose(true)}>
                <Search />
                Byt bolag
              </button>
            )}
            <div className="push" />
            <span className="news-state">
              {live.working && <RefreshCw className="rotate" />}
              {live.offline ? "Frånkopplad" : !live.running ? "Pausad" : "Kontrolleras automatiskt"}
            </span>
          </div>
          {["Alla", "Börsmeddelanden"].includes(scope) && (
            <label className="news-filter">
              <input
                type="checkbox"
                checked={includeProducts}
                onChange={(e) => products(e.target.checked)}
              />
              Visa även meddelanden om derivat och certifikat
            </label>
          )}
          <div className="source-strip">
            {current && (
              <span title={current.name + " · publika rubriker ungefär varje minut"}>
                <b>{current.id}</b>
                {live.fetching === current.book
                  ? "Hämtar"
                  : checked
                    ? stamp(checked)
                    : live.running && !live.offline
                      ? live.next > Date.now()
                        ? "Nästa kontroll " + time(live.next, true)
                        : "Väntar"
                      : "–"}
              </span>
            )}
            {live.groups.map((g) => (
              <span
                key={g.key}
                title={g.publisher + " · " + stamp(g.fetched)}
                className={g.unavailable ? "warn" : ""}
              >
                <b>{g.publisher.replace("Nasdaq ", "")}</b>
                {g.unavailable ? "Avbrott" : g.fetched ? time(g.fetched, true) : "–"}
              </span>
            ))}
          </div>
          <div className="news-note">
            {current?.name ?? "Valt bolag"} kontrolleras ungefär en gång i minuten, Nasdaq var 35:e
            sekund och makro var femte minut. Övriga bolagsrubriker är sparade.
          </div>
          {(live.message || live.failed || live.groups.some((g) => g.unavailable)) && (
            <p className="warn">
              {live.message ||
                "Alla flöden kunde inte uppdateras. Senaste bekräftade rubriker ligger kvar."}
            </p>
          )}
        </>
      )}
      {!full && (
        <small className="news-stamp">
          {live.fetching === current?.book
            ? "Hämtar rubriker…"
            : checked
              ? "Kontrollerat " + stamp(checked)
              : "Sparade rubriker"}
          {live.message ? " · uppdatering saknas" : !live.running ? " · pausad" : ""}
        </small>
      )}
      <div className={"feed" + (full ? " wide" : "")}>
        {(full ? items : items.slice(0, 6)).map((s) => (
          <div key={s.key} className="story">
            {full &&
              (s.stock ? (
                <button className="ticker" onClick={() => show?.(s.stock!)}>
                  {s.tag}
                </button>
              ) : (
                <span className="ticker agency">{s.tag}</span>
              ))}
            <button
              className="headline"
              disabled={!s.stored && !s.url}
              title={"Publicerad " + stamp(s.at) + " · kontrollerad " + stamp(s.checked)}
              onClick={() =>
                s.url
                  ? void readArticle(s.url)
                  : s.stock && s.stored && open("story", s.stock.book, s.stored)
              }
            >
              <span className="when">
                {date(s.at, true)}
                <small>{time(s.at)}</small>
              </span>
              <span className="news-text">
                <span>{s.title}</span>
                <small>
                  {s.publisher}
                  {full && <> · {s.group}</>}
                  {!s.stored && !s.url && " · länk saknas"}
                </small>
              </span>
              {(s.stored || s.url) && <ChevronRight />}
            </button>
          </div>
        ))}
        {!items.length && (
          <p>
            {live.working
              ? "Hämtar rubriker…"
              : single && current && !checked && live.running && !live.offline && !live.message
                ? "Väntar på nästa kontroll för " + current.name + "."
                : "Inga rubriker att visa."}
          </p>
        )}
      </div>
    </>
  );
}

export function ArticlePane({ notify }: { notify: (error: string) => void }) {
  const [item, set] = useState<Article>(),
    [status, markState] = useState("waiting");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opened = (e: Event) => {
      markState("waiting");
      set((e as CustomEvent<Article>).detail);
    };
    const failed = () => notify("Artikeln kunde inte öppnas i läsvyn.");
    window.addEventListener("article-open", opened);
    window.addEventListener("article-error", failed);
    return () => {
      window.removeEventListener("article-open", opened);
      window.removeEventListener("article-error", failed);
    };
  }, [notify]);
  useEffect(() => {
    if (!item) return;
    dialog.current?.showModal();
    let cancelled = false,
      h: number;
    async function tick() {
      const response = await invoke<string>("article", { id: item!.id, close: false }).catch(
        () => "error",
      );
      if (cancelled) return;
      if (response === "closed") return set(undefined);
      markState(response);
      h = window.setTimeout(tick, response === "waiting" ? 250 : 1300);
    }
    void tick();
    return () => {
      cancelled = true;
      clearTimeout(h);
    };
  }, [item]);
  if (!item) return null;
  async function close() {
    try {
      await invoke("article", { id: item!.id, close: true });
      dialog.current?.close();
      set(undefined);
    } catch {
      markState("error");
    }
  }
  const state = (
    {
      waiting: "Öppnar artikeln…",
      slow: "Sidan svarar långsamt",
      error: "Utgivaren kunde inte visa sidan",
      blocked: "Länken går utanför läsvyn",
      loaded: "Originalartikel",
    } as Record<string, string>
  )[status];
  return (
    <dialog
      ref={dialog}
      className="reader-pane"
      aria-label="Artikel"
      onCancel={(e) => {
        e.preventDefault();
        void close();
      }}
    >
      <div className="reader-head">
        <button className="outline" onClick={close}>
          <ArrowLeft />
          Tillbaka
        </button>
        <Newspaper />
        <strong>{item.site}</strong>
        <small role="status">{state}</small>
      </div>
      <div className="reader-body">{state}</div>
    </dialog>
  );
}

export function Startup({ online, loaded }: { online?: boolean; loaded: boolean }) {
  const [show, display] = useState(true),
    [warm, setWarm] = useState(false);
  useEffect(() => {
    if (online)
      void call("hub/warm")
        .catch(() => {})
        .finally(() => setWarm(true));
  }, [online]);
  useEffect(() => {
    if (!show) return;
    if (loaded && (warm || online === false)) return display(false);
    const h = window.setTimeout(() => display(false), 1450);
    return () => clearTimeout(h);
  }, [show, loaded, warm, online]);
  if (!show) return null;
  return (
    <div className="terminal-start" role="status">
      <div className="start-card">
        <div className="start-name">
          <img src={mark} alt="" />
          <strong>Seeberg</strong>
          <i>Terminal</i>
        </div>
        <div className="start-line" />
        <div className="start-note">
          {!loaded ? "Läser din arbetsyta" : "Förbereder sök och nyhetsflöden"}
          <button onClick={() => display(false)}>
            Öppna direkt <ChevronRight />
          </button>
        </div>
      </div>
    </div>
  );
}
