import { Compare } from "./compare";
import { setting, remember } from "./library";
import { comparisonIds } from "./workflow";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  Wallet,
  Search,
  Sun,
  Moon,
  RefreshCw,
  Sparkles,
  PanelLeft,
  BookOpen,
  MessagesSquare,
  Bell,
  CircleHelp,
  ArrowRight,
  ChartNoAxesCombined,
  PanelsTopLeft,
  ScanSearch,
  History,
  GitCompare,
  ListChecks,
  Rewind,
  Table2,
  FlaskConical,
  Newspaper,
  NotebookPen,
  Play,
  Plus,
  ArrowDownUp,
  X,
  Command,
  Database,
  MoveUpRight,
  MoveDownRight,
} from "lucide-react";
import {
  getData,
  call,
  openSource,
  type Target,
  type Go,
  num,
  pct,
  tone,
  date,
  time,
  ranges,
  performance,
  type Stock,
  type Payload,
  type Tool,
} from "./data";
import { Bulletin } from "./bulletin";
import { Plot, Spark } from "./plot";
import { Feed, ArticlePane, Startup, useNews, publicStories } from "./news";
import { Fundamentals, Range, Screen, Study } from "./research";
import type { Info } from "./bank";
import { localSearch, Stockholm, useBoard } from "./stockholm";
import mark from "../../public/logo.svg";
import "./style.css";
import "./desk.css";
import "./motion.css";
import { useFavorites } from "./favorites";
import { Desk, deskTabs } from "./desks";
import { Controls, Workspace } from "./window";
const Hub = lazy(() => import("./hub"));
const Active = lazy(() => import("./active"));
const Chat = lazy(() => import("./chat"));
const Walkthrough = lazy(() => import("./walkthrough"));
const DayHome = lazy(() => import("./day-home"));
const DeepDive = lazy(() => import("./deep-dive"));
const Timeline = lazy(() => import("./timeline"));
const ModelRounds = lazy(() => import("./rounds"));
const Quality = lazy(() => import("./quality"));
const Playback = lazy(() => import("./playback"));
const StrategyLab = lazy(() => import("./strategy-lab"));
const workspacePages = [
  { index: 5, file: "index" },
  { index: 6, file: "ideas" },
  { index: 7, file: "watch" },
  { index: 8, file: "studies" },
];
const tools: Record<string, [number, string]> = {
  current: [10, "current"],
  deep: [12, "deep"],
  day: [11, "day"],
  practice: [10, "practice"],
  market: [0, ""],
  browse: [0, "list"],
  analyse: [4, "chat"],
  sim: [5, "home"],
  sources: [5, "sources"],
  trade: [5, "trade"],
  connect: [5, "connect"],
  journal: [6, "journal"],
  idea: [6, "idea"],
  list: [7, "list"],
  study: [8, "study"],
  estimate: [5, "estimate"],
  watch: [7, "stocks"],
  reports: [7, "reports"],
  test: [7, "trial"],
  trial: [7, "trial"],
  forward: [7, "forward"],
  live: [7, "live"],
  breadth: [8, "bredd"],
  owners: [8, "agare"],
  model: [8, "modell"],
};

const tabs = [
  ["Marknad", ChartNoAxesCombined],
  ["Jämför", Table2],
  ["Nyheter", Newspaper],
  ["Strategier", FlaskConical],
  ["AI-chatt", MessagesSquare],
  ["Simulator", Play],
  ["Idéjournal", NotebookPen],
  ["Bevakning", Bell],
  ["Studier", BookOpen],
  ["Aktiv handel", Activity],
  ["Min Avanza", Wallet],
  ["Min dag", PanelsTopLeft],
  ["Bolagsanalys", ScanSearch],
] as const;
const sections = [
  ["Utforska", [11, 0, 2, 4, 10]],
  ["Analys", [12, 1, 3, 8, 7, 6]],
  ["Öva handel", [5, 9]],
] as const;
const guides = [
  [
    "Se alla svenska listor eller välj en handelsplats.",
    "Klicka på en aktie för att öppna den i Min Avanza. Sparade grafer visar det mindre urval som har lokal historik.",
    "Nyheter",
  ],
  [
    "Jämför utveckling över samma period.",
    "Sök upp till fyra aktier eller välj från Min lista. Välj ett bolagsnamn för att öppna studien. Under Sparade dagskurser kan du byta period för dina lokala serier.",
    "AI-chatt",
  ],
  [
    "Läs rubriker och börsmeddelanden.",
    "Välj källa eller bolag i flödet. I Händelsearkiv kan du gå tillbaka till en tidigare tidpunkt och jämföra kursreaktioner. Paus stoppar också uppdateringarna av aktielistan.",
    "Marknad",
  ],
  [
    "Pröva 10 000 regler på Stockholmsbörsen.",
    "Lås en regel i laboratoriet. Jämför modeller visar när reglerna valde olika aktier. I Datakvalitet ser du vilka val som gick att mäta och varför andra saknas. Spela upp en avslutad dag under Återspelning. Dagskurser visar historiska tester. Inga order skickas.",
    "Jämför",
  ],
  [
    "Skriv en fråga med egna ord.",
    "Skriv flera aktienamn för att jämföra dem. Fråga efter svenska bolag för ett bredare urval. Granska visar vad som skickas. Äldre svar följer bara med när du själv lägger till dem.",
    "Marknad",
  ],
  [
    "Räkna på en affär med fiktiva pengar.",
    "Kalkylen använder ett avslut från Avanza eller din egen kurs. Övningskonton och Köp och sälj använder en separat marknad med påhittade kurser.",
    "Aktiv handel",
  ],
  [
    "Spara en idé och följ upp den.",
    "Anteckna vad som skulle ändra din bedömning. Journalen ligger på datorn och delas inte automatiskt med AI.",
    "AI-chatt",
  ],
  [
    "Följ dina aktier på datorn.",
    "Spara en aktie med stjärnan i Marknad eller sök i Min lista. Öppna bolaget för att jämföra och räkna på en affär. I Värdering kan du hämta dagskurser för tio bolag.",
    "Studier",
  ],
  [
    "Jämför ett bolag med sin börslista.",
    "Bolagsstudien visar skillnaden mot medianen. I Rapportutfall kan du jämföra rapporter med förväntningar. I Månadsarkiv kan du granska och hämta månadsfiler från Nasdaq.",
    "Simulator",
  ],
  [
    "Prova handel med marknadsdata.",
    "Här kan du granska sparade kurser och simulera ett pass. En BankID-session behövs för vissa aktuella kurser. Inga riktiga order skickas.",
    "Simulator",
  ],
  [
    "Sök hos Avanza eller anslut ett konto.",
    "Utforska visar publika instrument. Välj själv vad du vill dela vid inloggning. Portföljen skickas inte automatiskt till AI.",
    "AI-chatt",
  ],
  [
    "Se vad som hänt sedan förra besöket.",
    "Här finns din lista, kommande rapporter och läget i de pågående försöken. Välj vilka aktier du följer med stjärnan i Marknad.",
    "Marknad",
  ],
  [
    "Undersök en investering på flera års sikt.",
    "Filtrera bland Stockholmsbörsens aktieslag i kronor. Jämför nyckeltal och antaganden, läs rapportutdrag och spara vad som skulle kullkasta din tes.",
    "Nyheter",
  ],
] as const;
const actions = [
  ["analyse", "Ställ en fri fråga till AI"],
  ["idea", "Ny idé"],
] as const;
const labelFor = (months: number) => ranges.find(([n]) => n === months)?.[1] ?? "";
function Clock() {
  const [now, set] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="clock">
      {time(now, true)} <small>STO</small>
    </span>
  );
}
type Item = { key: string; title: string; hint: string; run: () => void };
function Palette({
  listed,
  items,
  close,
  searchMarket,
}: {
  listed: (q: string) => Item[];
  items: Item[];
  close: () => void;
  searchMarket: (term: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState(""),
    [focus, setFocus] = useState(0);
  const opts = [...(q.trim() ? listed(q) : []), ...items]
    .filter((o) => (o.title + " " + o.hint).toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 40);
  if (q.trim())
    opts.push({
      key: "global-lookup",
      title: "Sök hos Avanza · " + q.trim(),
      hint: "Aktier, fonder, ETF och index",
      run: () => searchMarket(q.trim()),
    });
  useEffect(() => {
    const modal = ref.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  useEffect(() => {
    ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [focus, q]);
  function go(i: number) {
    if (opts[i]) {
      close();
      opts[i].run();
    }
  }
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="palette">
        <label>
          <Search />
          <input
            autoFocus
            aria-label="Sök bolag eller verktyg"
            placeholder="Sök på bolag, ticker eller funktion"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setFocus(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") go(focus);
              if (["ArrowUp", "ArrowDown"].includes(e.key) && opts.length) {
                e.preventDefault();
                setFocus((focus + (e.key === "ArrowUp" ? -1 : 1) + opts.length) % opts.length);
              }
            }}
          />
          <kbd>Esc</kbd>
        </label>
        <div role="listbox" aria-label="Träffar">
          {opts.map((o, i) => (
            <button role="option" key={o.key} aria-selected={focus === i} onClick={() => go(i)}>
              {o.title}
              <small>{o.hint}</small>
            </button>
          ))}
          {!opts.length && <p>Inga träffar. Prova ett annat sökord.</p>}
        </div>
      </div>
    </dialog>
  );
}
function Watch({
  rows,
  current,
  list,
  sorted,
  sort,
  period,
  show,
}: {
  rows: Stock[];
  current: Stock;
  list: Stock[];
  sorted: number;
  sort: (n: number) => void;
  period: string;
  show: (s: Stock) => void;
}) {
  const up = list.filter((s) => s.prices && s.prices.change > 0).length,
    down = list.filter((s) => s.prices && s.prices.change < 0).length;
  return (
    <aside className="watch panel">
      <div className="minor">
        <h3>
          Sparade <small>{rows.length}</small>
        </h3>
        <button
          title={
            ["Sortera på utveckling, högst först", "Visa lägsta först", "Återställ ordning"][sorted]
          }
          onClick={() => sort((sorted + 1) % 3)}
        >
          <ArrowDownUp />
        </button>
      </div>
      <div className="watch-label">
        <span>Bolag</span>
        <span>SEK</span>
        <span>
          {sorted === 1 ? "↓ " : sorted === 2 ? "↑ " : ""}
          {period}
        </span>
      </div>
      <div className="list">
        {list.map((s) => (
          <button
            key={s.book}
            aria-current={current === s}
            onClick={() => show(s)}
            title={s.name + " · " + s.sector}
          >
            <span>
              {s.name}
              <small>{s.id}</small>
            </span>
            {s.prices ? <Spark values={s.prices.values} /> : <span />}
            <span>
              {num(s.prices?.last)}
              <small className={tone(s.prices?.change)}>{pct(s.prices?.change)}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="breadth">
        <span>
          <span className="gain">
            <MoveUpRight />
            {up} upp
          </span>
          <small>{period}</small>
          <span className="loss">
            {down} ned
            <MoveDownRight />
          </span>
        </span>
        <div>
          <i style={{ width: (up / list.length) * 100 + "%" }} />
          <b style={{ width: (down / list.length) * 100 + "%" }} />
        </div>
      </div>
    </aside>
  );
}
function App() {
  const [payload, set] = useState<Payload>(),
    [months, period] = useState(12),
    [book, select] = useState(setting("stock") || "5247");
  const [tab, go] = useState(setting("startPage") === "market" ? 0 : 11),
    [palette, find] = useState(false),
    [light, theme] = useState(setting("theme") === "day"),
    [big, expand] = useState(false);
  const [loading, busy] = useState(true),
    [error, fail] = useState("");
  const serial = useRef(0),
    sequence = useRef(0);
  const [compact, collapse] = useState(setting("rail") === "compact");
  const [following, report] = useState(false);
  const [views, visit] = useState<Record<number, Target>>({});
  function toggleRail() {
    collapse(!compact);
    remember("rail", compact ? "full" : "compact");
  }

  const market = payload?.market,
    rows = market?.rows ?? [],
    s = rows.find((x) => x.book === book) ?? rows[0],
    p = s?.prices,
    online = payload?.online;
  useEffect(() => {
    document
      .querySelector('.list button[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [book, tab]);
  const [picked, pickNews] = useState<Stock>();
  const currentNews = picked ? (rows.find((r) => r.book === picked.book) ?? picked) : s;
  const newsRows = currentNews
    ? [currentNews, ...rows.filter((r) => r.book !== currentNews.book)]
    : rows;
  const [revision, refresh] = useState(0);
  const [compared, compare] = useState<string[]>([]),
    [archive, onArchive] = useState(false);
  const live = useNews(!!online, currentNews, revision);
  const [wide, browse] = useState(true);
  const [example, showExample] = useState(
    () => setting("publicFeed") === null && setting("intro") !== "seen",
  );
  const consent = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (live.asking) consent.current?.showModal();
    else consent.current?.close();
  }, [live.asking]);
  const dismiss = () => {
    remember("intro", "seen");
    showExample(false);
  };
  const se = useBoard(online, live.running, revision);
  const [strategy, setStrategy] = useState<"lab" | "rounds" | "quality" | "replay" | "history">(
    "lab",
  );
  const historyTab = strategy === "history";
  const [tape, pickTape] = useState<{ run: number; day: string; rule: string }>();
  const [diagnostic, chooseDiagnostic] = useState<{ run: number; day: string }>();
  const inspectDay = (run: number, day: string) => {
    chooseDiagnostic({ run, day });
    setStrategy("quality");
    page(3);
  };
  const playDay = (run: number, day: string, rule: string) => {
    pickTape({ run, day, rule });
    setStrategy("replay");
  };
  const [events, setEvents] = useState<string>();
  const [eventId, pickEvent] = useState<string>();
  useEffect(() => {
    if (online)
      void call("lab/feed", { running: live.running }).catch(() =>
        fail("Laboratoriets marknadsflöde kunde inte uppdateras."),
      );
  }, [online, live.running]);
  const favorites = useFavorites(fail, se.board);
  const [alarm, setAlarm] = useState<{ book: string; n: number }>();
  const openAlarm = (r?: { book: string }) =>
    setAlarm({ book: r?.book ?? "", n: ++sequence.current });
  function newsFor(id: string, info?: Info) {
    const row = se.board?.rows.find((r) => r.book === id);
    if (!row || !row.ticker) return;
    const target = rows.find((r) => r.book === id) ?? {
      book: id,
      name: row.name,
      id: row.ticker,
      prices: null,
      card: null,
      sector: row.venue,
    };
    pickNews(target);
    const fresh = info && publicStories(info, target);
    if (fresh) live.seed(fresh);
  }
  function showNews(stock: Stock) {
    if (rows.some((r) => r.book === stock.book)) show(stock);
    else navigate("current", stock.book);
  }
  const [sorted, sort] = useState(0);
  const [peerId, setPeer] = useState("");
  const peer = rows.find((row) => row.book === peerId && row !== s && row.prices);
  const reference = peer?.prices ? performance(peer.prices.values) : (market?.basket ?? []);
  const list = rows.slice();
  if (sorted)
    list.sort((a, b) =>
      a.prices && b.prices
        ? (sorted === 1 ? 1 : -1) * (b.prices.change - a.prices.change) || a.id.localeCompare(b.id)
        : Number(!a.prices) - Number(!b.prices),
    );
  async function load(n: number) {
    const id = ++serial.current;
    busy(true);
    fail("");
    try {
      const response = await getData(n);
      if (id === serial.current) {
        set(response);
        period(n);
      }
    } catch (e) {
      if (id === serial.current) fail(String(e));
    } finally {
      if (id === serial.current) busy(false);
    }
  }
  function page(i: number, action?: Omit<Target, "n">) {
    if (i === 0) browse(action?.tool !== "market");
    if (i >= 4) {
      const initial = {
        tool: ["chat", "estimate", "journal", "list", "study", "active", "hub", "day", "deep"][
          i - 4
        ],
        book: [4, 5, 7, 8, 11, 12].includes(i) ? "" : (s?.book ?? "5247"),
      };
      const request = { ...(action ?? initial), n: ++sequence.current };
      visit((prev) => {
        if (!action && prev[i])
          return { ...prev, [i]: { tool: "resume", book: initial.book, n: request.n } };
        return { ...prev, [i]: request };
      });
    } else if (tab >= 4 && i < 4 && (i === 3 || (i === 1 && archive))) load(months);
    go(i);
    expand(false);
  }
  function shortcut(key: string) {
    if (key.toLowerCase() === "k") find(true);
    else if (key.toLowerCase() === "a") page(10);
    else if (key.toLowerCase() === "d") page(11);
    else if (key.toLowerCase() === "b") page(12);
    else if (/^[0-9]$/.test(key)) page((Number(key) + 9) % 10);
  }
  function focusStock(stock: Stock) {
    select(stock.book);
    if (stock.book === peerId) setPeer("");
    remember("stock", stock.book);
  }
  function show(stock: Stock) {
    focusStock(stock);
    page(0, { tool: "market", book: stock.book });
  }
  const navigate: Go = (tool, book = s?.book ?? "5247", source, preset) => {
    const stock = rows.find((x) => x.book === book);
    if (tool === "events") {
      pickEvent(source);
      setEvents(book);
      page(2);
      return;
    }
    if (tool === "rounds" || tool === "replay" || tool === "lab" || tool === "quality") {
      if (tool === "replay") pickTape(undefined);
      if (tool === "quality") chooseDiagnostic(undefined);
      setStrategy(tool);
      page(3);
      return;
    }
    if (tool === "chooseCompare") {
      onArchive(false);
      page(1);
      return;
    }
    if (tool === "compare") {
      onArchive(false);
      if (!compared.includes(book) && compared.length >= 4) {
        page(1);
        fail("Fyra aktier är redan valda. Ta bort eller byt en aktie i jämförelsen.");
        return;
      }
      compare((prev) => comparisonIds(prev, book));
      page(1);
      return;
    }
    if (tool === "current") newsFor(book);
    if (tool === "focus") {
      if (stock) focusStock(stock);
      else newsFor(book);
      return;
    }
    const view = tools[tool];
    if (!view) return;
    if (stock && ["trade", "reports", "sources", "market"].includes(tool)) focusStock(stock);
    page(view[0], { tool: view[1], book, source, preset });
  };
  const launch: Tool = (tool, id, key) => {
    if (tool === "story") openSource(id ?? "", key, undefined, true).catch((e) => fail(String(e)));
    else navigate(tool, id);
  };
  useEffect(() => {
    load(12);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "day" : "night";
    remember("theme", light ? "day" : "night");
  }, [light]);
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (
        document.querySelector(
          ".bankwindow,.reader-pane,.terminal-start,.brief-panel[open],.feed-confirm[open]",
        )
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        find(true);
        return;
      }
      if (palette || document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        expand(false);
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^[0-9abd]$/i.test(e.key)) {
        e.preventDefault();
        shortcut(e.key);
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (e.key === "/") {
        e.preventDefault();
        find(true);
      }
      if (
        !e.altKey &&
        !e.ctrlKey &&
        tab === 0 &&
        !wide &&
        s &&
        ["ArrowUp", "ArrowDown"].includes(e.key)
      ) {
        e.preventDefault();
        show(list[(list.indexOf(s) + (e.key === "ArrowUp" ? -1 : 1) + list.length) % list.length]);
      }
    }
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  });
  const items: Item[] = [
    {
      key: "example",
      title: "Räkneexempel",
      hint: "Tio fiktiva affärer · Min dag",
      run: () => {
        showExample(true);
        page(11);
      },
    },
    {
      key: "quality",
      title: "Datakvalitet",
      hint: "Strategier · Mätbara val och saknade avslut",
      run: () => navigate("quality"),
    },
    {
      key: "replay",
      title: "Återspelning",
      hint: "Strategier · Sparade handelsdagar",
      run: () => navigate("replay"),
    },
    {
      key: "rounds",
      title: "Jämför modeller",
      hint: "Strategier · Förhandsval och AI",
      run: () => navigate("rounds"),
    },
    {
      key: "events",
      title: "Händelsearkiv",
      hint: "Nyheter · Mottaget och utfall",
      run: () => navigate("events", ""),
    },
    {
      key: "strategy-lab",
      title: "Strategilaboratorium",
      hint: "10 000 regler · Alt + 4",
      run: () => {
        setStrategy("lab");
        page(3);
      },
    },
    ...rows
      .filter((r) => !se.board?.rows.some((b) => b.book === r.book))
      .map((r) => ({
        key: r.book,
        title: r.name,
        hint: r.id + " · Sparad graf",
        run: () => show(r),
      })),
    ...tabs.map(([title], i) => ({
      key: title,
      title,
      hint: "Alt + " + (i === 10 ? "A" : i === 11 ? "D" : i === 12 ? "B" : (i + 1) % 10),
      run: () => page(i),
    })),
    ...workspacePages.flatMap(({ index, file }) =>
      (deskTabs[file] ?? []).map(([tool, title]) => ({
        key: file + "-" + tool,
        title,
        hint:
          tabs[index][0] +
          ((
            {
              agare: " · Insynshandel",
              bredd: " · Marknadsbredd",
              connect: " · Avanza MCP",
              trade: " · Öva köp och sälj",
            } as Record<string, string>
          )[tool] ?? ""),
        run: () => page(index, { tool, book: "" }),
      })),
    ),
    ...actions.map(([key, title]) => ({
      key,
      title,
      hint: "Verktyg",
      run: () => (key === "analyse" ? page(4, { tool: "chat", book: "" }) : launch(key)),
    })),
  ];
  const listed = (q: string) =>
    localSearch(se.board?.rows ?? [], q)
      .slice(0, 20)
      .map((r) => ({
        key: "se-" + r.book,
        title: r.name,
        hint: r.ticker + " · " + r.venue,
        run: () => navigate("current", r.book),
      }));
  const guide = useRef<HTMLDialogElement>(null);
  const context = { board: se.board, go: navigate, running: live.running, favorites, revision };
  const current = labelFor(months);
  const latest = market?.dates.at(-1);
  const storedView =
    tab >= 4 || tab === 2 || (tab === 0 && wide) || (tab === 1 && !archive) ? null : market &&
      s &&
      latest ? (
      <main className={tab === 0 ? "market" + (big ? " large" : "") : "other"}>
        {tab === 0 ? (
          <>
            {!big && (
              <Watch
                list={list}
                sorted={sorted}
                sort={sort}
                rows={rows}
                current={s}
                period={current}
                show={show}
              />
            )}
            <section className="chart panel">
              <div className="hero">
                <div>
                  <div className="title">
                    <h1>{s.name}</h1>
                    <span className="ticker">{s.id}</span>
                    <small>{s.sector}</small>
                  </div>
                  {p && (
                    <div
                      className="value"
                      title={
                        "Stängningskurs " + date(latest) + " jämfört med " + date(market.dates[0])
                      }
                    >
                      <strong>{num(p.last)}</strong>
                      <small>SEK</small>
                      <span className={tone(p.change)}>{pct(p.change)}</span>
                      <small>{current}</small>
                      <small className="asof">· {date(latest, true)}</small>
                    </div>
                  )}
                </div>
                <div className="buttons">
                  <button
                    className="outline"
                    title="Skriv en idé om bolaget"
                    onClick={() => launch("idea")}
                  >
                    <Plus />
                    Ny idé
                  </button>
                  <button
                    className="primary"
                    title="Öppna AI-chatten med det här bolaget"
                    onClick={() => launch("analyse")}
                  >
                    <Sparkles /> Analysera
                  </button>
                </div>
              </div>
              {p ? (
                <Plot
                  peer={peer}
                  reference={reference}
                  choose={setPeer}
                  market={market}
                  stock={s}
                  months={months}
                  key={s.book}
                  onPeriod={load}
                  big={big}
                  toggle={() => expand(!big)}
                />
              ) : (
                <p>Jämförbara handelsdagar saknas. Kontrollera underlaget i Bevakning.</p>
              )}
            </section>
            {!big && (
              <>
                <Fundamentals stock={s} open={launch} />
                <section className="panel news">
                  <div className="minor">
                    <h3>
                      Nyheter <small>{s.name}</small>
                    </h3>
                    <button onClick={() => page(2)}>
                      Alla nyheter <ArrowRight />
                    </button>
                  </div>
                  <Feed rows={[s]} open={launch} live={live} />
                </section>
                {p && <Range stock={s} basket={reference} label={peer?.id} />}
              </>
            )}
          </>
        ) : (
          <section className="panel sheet">
            {tab === 1 ? (
              <>
                <div className="periods">
                  {ranges.map(([k, title]) => (
                    <button key={k} aria-pressed={months === k} onClick={() => load(k)}>
                      {title}
                    </button>
                  ))}
                </div>
                <Screen market={market} show={show} period={current} />
              </>
            ) : (
              <Study market={market} open={launch} />
            )}
          </section>
        )}
      </main>
    ) : (
      <main className="setup">
        <div>
          <Database />
          <h1>
            {loading
              ? "Läser lokala kurser…"
              : tab === 1
                ? "Jämför sparade kurser"
                : tab === 3
                  ? "Testa en strategi"
                  : "Sparade grafer"}
          </h1>
          {!loading && (
            <>
              <p>
                {!online
                  ? "Kontrollera att mappen runtime ligger bredvid programmet och att port 4371 är ledig. Starta sedan om terminalen."
                  : "Här behövs sparade dagskurser. Välj Bevakning → Värdering → Bevaka bolag → En runda. Gå sedan tillbaka hit. Den publika aktielistan finns i Marknad."}
              </p>
              <div className="buttons">
                <button className="primary" disabled={!online} onClick={() => launch("watch")}>
                  Öppna Bevakning <ArrowRight />
                </button>
                <button className="outline" onClick={() => page(0)}>
                  Visa marknaden
                </button>
                <button className="outline" onClick={() => load(months)}>
                  Läs in igen
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    );
  return (
    <div className={"shell" + (compact ? " compact" : "")}>
      <header data-tauri-drag-region>
        <div className="brand" data-tauri-drag-region>
          <img alt="" src={mark} />
          <strong>Seeberg</strong>
          <i>Terminal</i>
        </div>
        <button
          className="fold"
          title={compact ? "Visa menynamn" : "Fäll ihop menyn"}
          onClick={toggleRail}
        >
          <PanelLeft />
        </button>
        <button className="finder" onClick={() => find(true)}>
          <Search />
          Sök bolag eller verktyg<kbd>Ctrl K</kbd>
        </button>
        <div className="utilities">
          <Bulletin
            alarm={alarm}
            online={online}
            paused={!live.running}
            board={se.board}
            open={(id) => navigate("current", id)}
            signal={[
              se.board?.fetched,
              live.companies[currentNews?.book ?? ""]?.fetched,
              ...live.groups.map((g) => g.fetched),
            ].join("/")}
          />
          <Clock />
          <button
            title={
              live.running
                ? "Läs om sparade data och kontrollera publika flöden"
                : "Läs om sparade data · publika uppdateringar är pausade"
            }
            onClick={() => {
              load(months);
              if (live.running) refresh((n) => n + 1);
            }}
            disabled={loading}
          >
            <RefreshCw className={loading ? "rotate" : ""} />
          </button>
          <button title={light ? "Mörkt tema" : "Ljust tema"} onClick={() => theme(!light)}>
            {light ? <Moon /> : <Sun />}
          </button>
        </div>
        <Controls />
      </header>
      <div className="layout">
        <aside role="navigation" className="rail" aria-label="Terminal">
          {sections.map(([label, ids]) => (
            <div className="nav-section" key={label}>
              <small>{label}</small>
              {ids.map((i) => {
                const [title, Icon] = tabs[i];
                const hot = i === 10 ? "A" : i === 11 ? "D" : i === 12 ? "B" : (i + 1) % 10;
                return (
                  <button
                    key={title}
                    title={title + " · Alt " + hot + "\n" + guides[i][0]}
                    aria-label={title}
                    aria-current={tab === i ? "page" : undefined}
                    onClick={() => page(i)}
                  >
                    <Icon />
                    <span>{title}</span>
                    {i === 9 && following ? (
                      <i className="following" title="Avanza-pass pågår" />
                    ) : (
                      <kbd>{hot}</kbd>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
          <div className="push" />
          <button
            className="view-guide"
            onClick={() => guide.current?.showModal()}
            title="Så fungerar vyn"
            aria-label="Så fungerar vyn"
          >
            <CircleHelp />
            <span>Om vyn</span>
          </button>
        </aside>
        <div className="stage">
          {error && (
            <div role="alert">
              {error}
              <button onClick={() => fail("")} aria-label="Stäng meddelande">
                <X />
              </button>
            </div>
          )}
          {tab === 11 && (
            <Suspense fallback={<p className="opening">Öppnar Min dag…</p>}>
              {example ? (
                <Walkthrough
                  running={live.running}
                  online={online}
                  enter={dismiss}
                  start={() => (live.running ? page(0) : live.run(true))}
                  simulate={() => page(5)}
                  lab={() => navigate("lab")}
                />
              ) : (
                <DayHome
                  showExample={() => showExample(true)}
                  resume={() => live.run(true)}
                  {...context}
                  inspectDay={inspectDay}
                  online={online}
                  listError={se.error}
                  sourcesFailed={live.failed || live.groups.some((g) => g.unavailable)}
                />
              )}
            </Suspense>
          )}
          {views[12] && (
            <Suspense
              fallback={tab === 12 ? <p className="opening">Öppnar bolagsanalys…</p> : null}
            >
              <DeepDive {...context} active={tab === 12} route={views[12]} catalog={rows} />
            </Suspense>
          )}
          {views[10] && (
            <Suspense fallback={tab === 10 ? <p className="opening">Öppnar Min Avanza…</p> : null}>
              <Hub
                route={views[10]}
                favorites={favorites}
                active={tab === 10}
                go={navigate}
                board={se.board}
                onPublicStock={newsFor}
              />
            </Suspense>
          )}
          {views[9] && (
            <Suspense fallback={tab === 9 ? <p className="opening">Öppnar aktiv handel…</p> : null}>
              <Active
                book={s?.book ?? book}
                go={navigate}
                active={tab === 9}
                revision={views[9].n}
                report={report}
              />
            </Suspense>
          )}
          {views[4] && (
            <Suspense fallback={tab === 4 ? <p className="opening">Öppnar chatten…</p> : null}>
              <Chat
                board={se.board}
                running={live.running}
                rows={rows}
                route={views[4]}
                go={navigate}
                active={tab === 4}
              />
            </Suspense>
          )}
          {workspacePages.map(
            ({ index, file }) =>
              views[index] &&
              (index !== 6 ? (
                <Desk
                  key={file}
                  title={tabs[index][0]}
                  active={tab === index}
                  route={views[index]}
                  file={file}
                  mode={light ? "light" : "dark"}
                  go={navigate}
                  notify={fail}
                  shortcut={shortcut}
                  board={se.board}
                  stocks={rows}
                  running={live.running}
                  favorites={favorites}
                  alarm={openAlarm}
                />
              ) : (
                <Workspace
                  key={file}
                  title={tabs[index][0]}
                  active={tab === index}
                  route={views[index]}
                  file={file}
                  mode={light ? "light" : "dark"}
                  go={navigate}
                  notify={fail}
                  shortcut={shortcut}
                />
              )),
          )}
          <Stockholm
            active={tab === 0 && wide}
            data={se}
            favorites={favorites}
            running={live.running}
            toggle={() => live.run(!live.running)}
            open={(id) => navigate("current", id)}
            old={() => {
              pickNews(undefined);
              browse(false);
            }}
            practice={() => page(10, { tool: "practice", book: s?.book ?? "" })}
          />
          <section className="lab-area news-switch" hidden={tab !== 2}>
            <div className="lab-switch" role="group" aria-label="Nyheter">
              <button aria-pressed={events === undefined} onClick={() => setEvents(undefined)}>
                <Newspaper /> Nyhetsflöde
              </button>
              <button
                aria-pressed={events !== undefined}
                onClick={() => {
                  pickEvent(undefined);
                  setEvents("");
                }}
              >
                <History /> Händelsearkiv
              </button>
            </div>
            {tab === 2 && events !== undefined && (
              <Suspense fallback={<p className="opening">Öppnar arkivet…</p>}>
                <Timeline
                  {...context}
                  key={events + eventId}
                  initial={events}
                  initialId={eventId}
                />
              </Suspense>
            )}
            <main className="other" hidden={tab !== 2 || events !== undefined}>
              <section className="panel sheet newsroom">
                <Feed
                  rows={newsRows}
                  open={launch}
                  show={showNews}
                  full
                  live={live}
                  selected={currentNews}
                  board={se.board}
                  pickCompany={(id) => {
                    const saved = rows.find((r) => r.book === id);
                    if (saved) pickNews(saved);
                    else newsFor(id);
                  }}
                />
              </section>
            </main>
          </section>
          {tab === 1 ? (
            <Compare
              board={se.board}
              favorites={favorites}
              ids={compared}
              analyse={() => page(4, { tool: "comparison", book: "", comparison: compared })}
              pick={compare}
              running={live.running}
              offline={online === false}
              go={navigate}
              archive={archive}
              onArchive={(on) => {
                onArchive(on);
                if (on) load(months);
              }}
            >
              {storedView}
            </Compare>
          ) : tab === 3 ? (
            <section className="lab-area">
              <div className="lab-switch" role="group" aria-label="Strategier">
                <button aria-pressed={strategy === "lab"} onClick={() => setStrategy("lab")}>
                  <FlaskConical />
                  Laboratorium
                </button>
                <button aria-pressed={strategy === "rounds"} onClick={() => setStrategy("rounds")}>
                  <GitCompare /> Jämför modeller
                </button>
                <button
                  aria-pressed={strategy === "quality"}
                  onClick={() => {
                    chooseDiagnostic(undefined);
                    setStrategy("quality");
                  }}
                >
                  <ListChecks /> Datakvalitet
                </button>
                <button
                  aria-pressed={strategy === "replay"}
                  onClick={() => {
                    pickTape(undefined);
                    setStrategy("replay");
                  }}
                >
                  <Rewind /> Återspelning
                </button>
                <button
                  aria-pressed={historyTab}
                  onClick={() => {
                    setStrategy("history");
                    load(months);
                  }}
                >
                  <ChartNoAxesCombined />
                  Dagskurser
                </button>
              </div>
              {historyTab ? (
                storedView
              ) : (
                <Suspense fallback={<p className="opening">Öppnar laboratoriet…</p>}>
                  {strategy === "replay" ? (
                    <Playback initial={tape} revision={revision} go={navigate} />
                  ) : strategy === "rounds" ? (
                    <ModelRounds go={navigate} running={live.running} revision={revision} />
                  ) : strategy === "quality" ? (
                    <Quality
                      initial={diagnostic}
                      go={navigate}
                      revision={revision}
                      play={playDay}
                    />
                  ) : (
                    <StrategyLab
                      play={playDay}
                      inspectDay={inspectDay}
                      running={live.running}
                      revision={revision}
                      open={(book) => navigate("current", book)}
                      resume={() => live.run(true)}
                    />
                  )}
                </Suspense>
              )}
            </section>
          ) : tab === 0 && !wide ? (
            storedView
          ) : null}
        </div>
      </div>
      <footer>
        <span className={"status" + (online ? " on" : "")}>
          <i />
          {online ? "Lokal tjänst" : loading ? "Startar" : "Tjänst saknas"}
        </span>
        <span>
          <Database />
          {(tab === 0 && wide) || (tab === 1 && !archive)
            ? "Avanza · Publika kurser"
            : tab === 3 && !historyTab
              ? strategy === "replay"
                ? "Återspelning · Sparade listor"
                : strategy === "rounds"
                  ? "Modelltest · Publika kurser"
                  : strategy === "quality"
                    ? "Datakvalitet · Sparade listor"
                    : "Laboratorium · Publika kurser"
              : tab < 4 && tab !== 2
                ? "Sparade kurser" + (latest ? " · " + date(latest) : "")
                : [
                    "",
                    "",
                    events === undefined
                      ? "Publika nyhetskällor"
                      : "Händelsearkiv · Sparade uppgifter",
                    "",
                    "AI-chatt",
                    "Fiktiva pengar",
                    "Lokal journal",
                    "Bevakning",
                    "Studier",
                    "Simulerade affärer",
                    "Min Avanza",
                    example ? "Fiktivt räkneexempel" : "Min dag · Publika uppgifter",
                    "Bolagsanalys · Avanza",
                  ][tab]}
        </span>
        {!live.running && <span>Publikt flöde pausat</span>}
        {market?.partial &&
          latest &&
          tab < 4 &&
          tab !== 2 &&
          (tab !== 3 || historyTab) &&
          !(tab === 0 && wide) && <span>Ofullständig serie</span>}
        <div className="push" />
        {following && (
          <button onClick={() => page(9)}>
            <Activity />
            Avanza-pass
          </button>
        )}
        {(tab === 9 || tab === 5) && <span>Inga bankorder</span>}
        <button onClick={() => find(true)} title="Kommandon">
          <Command />
          Ctrl K
        </button>
      </footer>
      <dialog ref={guide} className="view-info" aria-label="Så fungerar vyn">
        <div className="barhead">
          <h2>{tabs[tab][0]}</h2>
          <button aria-label="Stäng guiden" onClick={() => guide.current?.close()}>
            <X />
          </button>
        </div>
        <div>
          <h3>{guides[tab][0]}</h3>
          <p>{guides[tab][1]}</p>
          <button
            className="outline"
            onClick={() => {
              guide.current?.close();
              page(tabs.findIndex(([title]) => title === guides[tab][2]));
            }}
          >
            Öppna {guides[tab][2]} <ArrowRight />
          </button>
        </div>
      </dialog>
      <ArticlePane notify={fail} />
      <dialog
        ref={consent}
        className="view-info feed-confirm"
        onCancel={live.cancel}
        aria-labelledby="feed-title"
      >
        <div className="barhead">
          <h2 id="feed-title">Starta marknadsflödet?</h2>
          <button aria-label="Stäng" onClick={live.cancel}>
            <X />
          </button>
        </div>
        <div>
          <h3>Kurser och nyheter i bakgrunden</h3>
          <p>
            Terminalen hämtar publika uppgifter från Avanza och nyhetskällor medan appen är öppen.
            Marknadslistan läses ungefär en gång i minuten. Uppgifter kan vara fördröjda och sparas
            lokalt.
          </p>
          <p>
            Starta bara om du har tillstånd att hämta uppgifterna automatiskt. Valet sparas till
            nästa start. Du kan pausa i Marknad. Du behöver varken bankkonto eller AI för flödet.
          </p>
          <div className="buttons">
            <button autoFocus className="outline" onClick={live.cancel}>
              Avbryt
            </button>
            <button
              className="primary"
              onClick={() => {
                if (!live.accept()) fail("Flödet är igång men valet kunde inte sparas.");
                dismiss();
              }}
            >
              Starta flödet
            </button>
          </div>
        </div>
      </dialog>
      <Startup loaded={!!payload || !!error} online={live.running ? online : false} />
      {palette && (
        <Palette
          listed={listed}
          items={items}
          close={() => find(false)}
          searchMarket={(q) => page(10, { tool: "search", book: "", source: q })}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
