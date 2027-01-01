import { setting, remember as storeSetting } from "./library";
import { useState, useEffect, useRef, useMemo } from "react";
import {
  Sparkles,
  Paperclip,
  ArrowRight,
  Plus,
  ArrowDown,
  Square,
  ChevronDown,
  NotebookPen,
  MessagesSquare,
  LogOut,
  Check,
  ArrowUpRight,
  X,
  LoaderCircle,
  BookOpen,
  Settings2,
  RefreshCw,
} from "lucide-react";
import { Turn, type Message, type ResponseState } from "./chat-answer";
import { Companies, Panel, counts, Evidence, suggestion, type Packet } from "./chat-context";
import { questionIndex } from "../../chat-scope.mjs";
import type { Board } from "./stockholm";
import { useFollow } from "./motion";
import { templates, profiles } from "../../public/profiles.mjs";
import { call, date, num, type Stock, type Target, type Go } from "./data";
import { Review, type Preview, type Status } from "./review";
const starters = [
  [
    "Hitta fem bolag",
    "Hitta fem intressanta svenska bolag för de kommande 30 dagarna. Vad talar för och emot varje idé?",
  ],
  ["Jämför två aktier", "Jämför Investor B och Volvo B. Vilka skillnader är viktigast att förstå?"],
  ["Dagens rörelser", "Vilka är dagens vinnare på Stockholmsbörsen? Visa rörelsen i procent."],
];
type Draft = {
  scope?: "auto" | "market" | "free";
  question: string;
  sources: string;
  preset: string;
  risk: string;
};
const empty: Draft = { question: "", sources: "", preset: "company", risk: "balanced" };

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));
export default function Chat({
  rows,
  board,
  running,
  go,
  route,
  active,
}: {
  rows: Stock[];
  board?: Board;
  running: boolean;
  go: Go;
  route: Target;
  active: boolean;
}) {
  const [status, setStatus] = useState<Status>(),
    [provider, pick] = useState("chatgpt"),
    [model, choose] = useState(""),
    [local, models] = useState<string[]>([]);
  const [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [busy, setBusy] = useState(false),
    [wait, waiting] = useState(false);
  const [drafts, set] = useState<Record<string, Draft>>({}),
    [book, select] = useState(route.book),
    [live, setLive] = useState<Message>(),
    [behind, showLatest] = useState(false),
    [isStopping, stopping] = useState(false),
    [messages, remember] = useState<Message[]>([]),
    [preview, review] = useState<Preview>();
  const [edit, expand] = useState(false),
    [search, picking] = useState(false);
  const [automatic, auto] = useState(() => setting("auto-evidence", "off") !== "off"),
    [packet, showPacket] = useState<Packet>(),
    [collecting, collect] = useState(false),
    [issue, setIssue] = useState(""),
    [retry, bump] = useState(0),
    [hideTab, dismiss] = useState(false);
  const [comparison, pinComparison] = useState<string[]>();
  const draftId = comparison ? "compare-" + comparison.join("-") : book;
  const currentBook = useRef(draftId);
  currentBook.current = draftId;

  const field = useRef<HTMLTextAreaElement>(null),
    thread = useRef<HTMLDivElement>(null),
    follow = useRef(true),
    cancel = useRef(false),
    processed = useRef(-1),
    lock = useRef(false);
  const draft = drafts[draftId] ?? empty;
  const { question, sources, preset, risk } = draft;
  const setDraft = (update: Partial<Draft>) =>
    set((prev) => ({ ...prev, [draftId]: { ...(prev[draftId] ?? empty), ...update } }));
  const selected = status?.choices.find((p) => p.id === provider);
  const plan = selected?.kind === "plan",
    copy = selected?.kind === "copy";
  const conversation = [...messages, ...(live ? [live] : [])].filter(
    (m) => m.book === book && m.provider === provider,
  );
  const directory = useMemo(() => {
    const list =
      board && !board.stale
        ? board.rows.filter((r) => r.ticker && /^[A-Z]{3}$/.test(r.currency))
        : [];
    const byId = new Map<string, { name: string; book: string; ticker: string }>(
      rows.map((r) => [r.book, { ...r, ticker: r.id }]),
    );
    for (const entry of list) byId.set(entry.book, entry);
    return { byId, resolve: questionIndex([...byId.values()]) };
  }, [rows, board]);
  const scope = useMemo(
    () =>
      draft.scope === "market" || draft.scope === "free"
        ? { kind: draft.scope, books: [] as string[] }
        : comparison
          ? { kind: "compare" as const, books: comparison }
          : directory.resolve(question, book),
    [directory, draft.scope, question, book, comparison],
  );
  const target = scope.kind === "company" ? scope.books[0] : "";
  const sample =
    !!book && book === target && ["trial", "review", "portfolio", "quick"].includes(preset);
  const gather = automatic && !sample && running;
  const pinned = book === target ? directory.byId.get(book) : undefined;
  const stock = directory.byId.get(target);
  const known = rows.find((r) => r.book === target);
  const foreign = !!book && book !== target;
  const usePreset =
    target && !foreign && !(preset === "long" && /dag|vecka|månad/i.test(question))
      ? preset
      : "company";
  const attached = foreign ? "" : sources;
  const data = gather && target && packet?.book === target ? packet : undefined;
  const hint = comparison
    ? "Vilka skillnader i värdering stöds av siffrorna för de valda aktierna?"
    : pinned
      ? suggestion(pinned.name, preset) || templates[preset][1]
      : draft.scope === "free"
        ? "Vad är skillnaden mellan vinst och kassaflöde?"
        : starters[0][1];
  function insertCompany(id: string) {
    const row = directory.byId.get(id);
    if (!row) return;
    const left = field.current?.selectionStart ?? question.length;
    const right = field.current?.selectionEnd ?? left;
    const a = question.slice(0, left).trimEnd(),
      b = question.slice(right).trimStart();
    const prefix = (a ? a + " " : "") + row.name;
    const next = prefix + (b ? " " + b : "");
    if (next.length > 1000) return fail("Frågan får innehålla högst 1 000 tecken.");
    picking(false);
    setDraft({ question: next, scope: "auto" });
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(prefix.length, prefix.length);
    });
  }
  const scopeLabel =
    scope.kind === "market"
      ? !board || board.stale
        ? "Väntar på svensk aktielista"
        : "Svenska listor · " + board.rows.length + " aktieslag"
      : scope.kind === "compare"
        ? "Jämför " + scope.books.map((id) => directory.byId.get(id)?.ticker ?? id).join(" · ")
        : scope.kind === "free"
          ? question.trim()
            ? "Fri fråga · inga aktier bifogade"
            : "Automatiska källor"
          : (stock?.name ?? "Kontrollera aktien");
  const canFill =
    !live &&
    !hideTab &&
    question.length < hint.length &&
    hint.toLowerCase().startsWith(question.toLowerCase());
  function acceptHint() {
    setDraft({ question: question + hint.slice(question.length) });
    field.current?.focus();
  }
  useEffect(() => {
    dismiss(false);
  }, [book, preset]);
  useEffect(() => {
    if (!active || !gather || !target) {
      collect(false);
      setIssue("");
      return;
    }
    let stale = false;
    collect(true);
    setIssue("");
    const timer = setTimeout(async () => {
      try {
        const value = await call<Packet>("chat/context", { book: target });
        if (!stale && value.book === target) showPacket(value);
      } catch {
        if (!stale) {
          showPacket(undefined);
          setIssue("Kunde inte hämta bolagsdata.");
        }
      } finally {
        if (!stale) collect(false);
      }
    }, 360);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [active, gather, target, retry]);
  const hasTurns = conversation.length > 0;
  useFollow(thread, follow, active && hasTurns, book + provider, showLatest);
  function freeChat() {
    if (busy) return;
    if (!comparison && question.trim() && !drafts[""]?.question) {
      set((prev) => ({ ...prev, "": { ...(prev[""] ?? empty), question } }));
    }
    select("");
    pinComparison(undefined);
    expand(false);
    fail("");
    tell("");
    review(undefined);
    field.current?.focus();
  }
  function update(ai: Status) {
    setStatus(ai);
    if (provider === "chatgpt")
      choose((current) =>
        ai.models.some((m) => m.slug === current) ? current : (ai.models[0]?.slug ?? ""),
      );
  }
  async function read() {
    try {
      const d = await call<{ ai: Status }>("state");
      update(d.ai);
    } catch (e) {
      fail(reason(e));
    }
  }
  useEffect(() => {
    if (active && !wait) {
      read();
      if (!document.querySelector("dialog[open]")) field.current?.focus({ preventScroll: true });
    }
  }, [active]);
  useEffect(() => {
    if (!wait) return;
    let stale = false,
      busy = false;
    const start = Date.now();
    const id = setInterval(async () => {
      if (stale || busy) return;
      busy = true;
      try {
        const s = await call<Pick<Status, "connected" | "models"> & { status: string }>(
          "loginStatus",
        );
        if (stale) return;
        if (s.connected) {
          waiting(false);
          setStatus((prev) => (prev ? { ...prev, ...s } : prev));
          if (s.models.length) choose(s.models[0].slug);
          tell("ChatGPT är anslutet.");
        } else if (s.status === "failed" || Date.now() - start > 300000) {
          if (s.status === "waiting") await call("cancelLogin");
          fail("Anslutningen slutfördes inte. Prova igen.");
          waiting(false);
        }
      } catch (e) {
        if (!stale) {
          fail(reason(e));
          waiting(false);
        }
      } finally {
        busy = false;
      }
    }, 1600);
    return () => {
      stale = true;
      clearInterval(id);
    };
  }, [wait]);
  useEffect(() => {
    if (!active || processed.current === route.n) return;
    processed.current = route.n;
    if (route.tool === "resume") return;
    select(route.book);
    pinComparison(route.comparison);
    if (preview && (route.comparison || comparison || preview.book !== route.book))
      review(undefined);
    if (route.comparison) {
      const ids = route.comparison,
        key = "compare-" + ids.join("-");
      const question =
        "Jämför " +
        ids.map((id) => directory.byId.get(id)?.name ?? id).join(", ") +
        ". Visa utveckling och värdering per aktieslag. Vad kan förklara skillnaderna? Skilj fakta från hypoteser och ange vad som saknas för att pröva dem.";
      expand(false);
      fail("");
      tell("");
      set((prev) => {
        const old = prev[key] ?? empty;
        return { ...prev, [key]: { ...old, scope: "auto", question: old.question || question } };
      });
      return;
    }
    if (route.book !== book) {
      fail("");
      tell("");
      expand(false);
    }

    if (!route.source && route.preset && Object.hasOwn(templates, route.preset)) {
      const selectedPreset = route.preset;
      set((prev) => ({
        ...prev,
        [route.book]: { ...(prev[route.book] ?? empty), preset: selectedPreset },
      }));
    }
    if (route.source) {
      const old = drafts[route.book] ?? empty;
      fail("");
      tell("");
      if (old.sources.includes(route.source)) {
        expand(true);
        tell("Utdraget finns redan i underlaget.");
        return;
      }
      const excerpt = [old.sources, route.source].filter(Boolean).join("\n\n");
      if (excerpt.length > 3500) fail("Källorna ryms inte. Korta det befintliga underlaget först.");
      else {
        set((prev) => ({
          ...prev,
          [route.book]: {
            ...old,
            preset:
              route.preset && Object.hasOwn(templates, route.preset) ? route.preset : "earnings",
            sources: excerpt,
          },
        }));
        expand(true);
        tell("Källutdraget är tillagt.");
      }
    }
  }, [route, active]);
  function latest() {
    follow.current = true;
    showLatest(false);
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }
  useEffect(() => {
    if (active) latest();
  }, [active, provider, book]);

  async function perform(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    fail("");
    tell("");
    try {
      await fn();
    } catch (e) {
      fail(reason(e));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  function prepare() {
    if (!selected) return;
    if (
      comparison &&
      gather &&
      scope.kind === "compare" &&
      (!board || board.stale || comparison.some((id) => !directory.byId.has(id)))
    )
      return fail("Uppdatera aktielistan eller ta bort jämförelsen innan du fortsätter.");
    if (scope.books.length > 12) return fail("Jämför högst 12 aktieslag åt gången.");
    if (!question.trim()) return fail("Skriv en fråga eller använd Tab för förslaget.");
    if (target && !stock)
      return fail("Aktien finns inte i listan. Ta bort valet och skriv namnet på nytt.");

    const p = selected;
    perform(async () => {
      const asked = question.trim() || hint;
      const data = await call<{ text: string; uid?: string; packet?: Packet }>(
        sample ? "prepare" : "chat/prepare",
        {
          ...(sample
            ? { id: known?.id }
            : {
                book: target,
                automatic: gather,
                market: scope.kind === "market",
                ...(scope.kind === "compare" ? { compare: scope.books } : {}),
              }),
          provider,
          model,
          question: asked,
          sources: attached,
          preset: usePreset,
          risk,
        },
      );
      if (currentBook.current !== draftId) return;
      if (data.packet) showPacket(data.packet);
      review({
        ...data,
        manual: attached.trim(),
        id: data.packet?.ticker ?? stock?.ticker ?? "Fri fråga",
        question: asked,
        preset: usePreset,
        model,
        provider: p,
        book,
      });
    });
  }
  function send(key: string) {
    if (!preview?.uid || lock.current) return;
    const p = preview,
      uid = preview.uid;
    review(undefined);
    perform(async () => {
      const current: Message = {
        uid,
        id: p.id,
        book: p.book,
        provider: p.provider.id,
        label: p.provider.kind === "plan" ? "ChatGPT" : p.provider.label,
        model: p.model,
        question: p.question.trim() || templates[p.preset][1],
        started: Date.now(),
        packet: p.packet,
        state: "waiting",
        text: "",
        error: "",
      };
      follow.current = true;
      showLatest(false);
      cancel.current = false;
      setLive(current);
      set((prev) => {
        const d = prev[draftId] ?? empty;
        return d.question.trim() === p.question
          ? { ...prev, [draftId]: { ...d, question: "", scope: "auto" as const } }
          : prev;
      });
      field.current?.focus();
      let reply: ResponseState = current;
      try {
        reply = await call<ResponseState>("chat/start", { uid, key });
        key = "";
        while (reply.state === "waiting" || reply.state === "writing") {
          const next = { ...current, ...reply };
          setLive((prev) => (prev?.state === next.state && prev.text === next.text ? prev : next));
          await new Promise((resolve) => setTimeout(resolve, reply.state === "writing" ? 85 : 130));
          reply = await call<ResponseState>(cancel.current ? "chat/stop" : "chat/poll", { uid });
        }
      } catch {
        // A failed IPC read must never trigger a second paid request.
        await call("chat/stop", { uid }).catch(() => {});
        reply = {
          state: "error",
          text: reply.text,
          error:
            "Tappade kontakten med terminalen. Kontrollera anslutningen innan du försöker igen.",
        };
      }
      const result = { ...current, ...reply, ended: Date.now() };
      remember((prev) => [...prev, result].slice(-30));
      setLive(undefined);
      stopping(false);
      if (result.state !== "done") {
        set((prev) => {
          const d = prev[draftId] ?? empty;
          return d.question || !p.question
            ? prev
            : { ...prev, [draftId]: { ...d, question: p.question } };
        });
        if (result.state === "error" && p.provider.kind === "plan") await read();
      }
    });
  }
  function append(text: string) {
    const next = [sources, text].filter(Boolean).join("\n\n");
    if (next.length > 3500) return fail("Källorna ryms inte. Korta underlaget först.");
    setDraft({ sources: next });
    expand(true);
  }
  const c = known?.card,
    ratios = c?.ratios;
  const login = plan && !status?.connected;
  return (
    <main className={"ai studio" + (!hasTurns ? " first-chat" : "")} hidden={!active}>
      <section className="conversation panel">
        <div className="barhead">
          <div className="inline">
            <MessagesSquare />
            <h2>AI-chatt</h2>
            {comparison && (
              <button
                className="kit-company"
                disabled={busy}
                onClick={freeChat}
                title="Tillbaka till ditt fria utkast"
                aria-label="Lämna jämförelsen"
              >
                <span>Jämförelse · {comparison.length} aktier</span>
                <X />
              </button>
            )}
            {book && (
              <button
                className="kit-company"
                disabled={busy}
                onClick={freeChat}
                title="Tillbaka till fria frågor"
                aria-label="Ta bort bolagsfokus"
              >
                <span>
                  {foreign ? "Byt till fri chatt" : (pinned?.name ?? "Ta bort bolagsfokus")}
                </span>
                <X />
              </button>
            )}
          </div>
          <div className="inline">
            <select
              aria-label="Välj AI"
              disabled={busy || wait}
              value={provider}
              onChange={(e) => {
                pick(e.target.value);
                review(undefined);
                choose(e.target.value === "chatgpt" ? (status?.models[0]?.slug ?? "") : "");
                models([]);
                fail("");
                tell("");
              }}
            >
              {status?.choices.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            {plan && status?.connected && (
              <span className="chat-connected">
                <i />
                Ansluten
              </span>
            )}
            {plan && status?.connected && (
              <button
                disabled={busy}
                title="Koppla från ChatGPT"
                onClick={() =>
                  perform(async () => {
                    const signedOut = await call<{ revoked?: boolean }>("signout");
                    if (signedOut.revoked === false)
                      fail("Frånkopplad lokalt. Kontrollera återkallelsen i ChatGPT.");
                    remember((prev) => prev.filter((m) => m.provider !== "chatgpt"));
                    choose("");
                    await read();
                  })
                }
              >
                <LogOut />
              </button>
            )}
          </div>
        </div>
        <div className="thread" ref={thread}>
          {!hasTurns ? (
            <div className="welcome">
              <div className="kit-mark">
                <Sparkles /> {pinned ? templates[usePreset][0] : "Marknadsanalys"}
              </div>
              <h1>
                {comparison ? (
                  <>
                    Jämför <i>{comparison.length} aktier</i>
                  </>
                ) : pinned ? (
                  <>
                    Vad vill du veta om <i>{pinned.name}?</i>
                  </>
                ) : (
                  <>
                    Vad vill du <i>undersöka?</i>
                  </>
                )}
              </h1>
              {!pinned && (
                <p className="scope-help">
                  {comparison
                    ? "Urvalet följer med från Jämför. Anpassa frågan och granska underlaget innan du skickar."
                    : "Fråga om hela marknaden, jämför flera aktier eller skriv ett bolagsnamn."}
                </p>
              )}
              {!comparison && (
                <div className="kit-start">
                  {(pinned
                    ? [
                        ["Senaste rapporten", "earnings"],
                        ["Värdering", "valuation"],
                        ["Risker", "challenge"],
                      ]
                    : starters
                  ).map(([title, key]) => (
                    <button
                      key={key}
                      onClick={() => {
                        setDraft({
                          scope: "auto",
                          preset: pinned ? key : "company",
                          question: pinned ? suggestion(pinned.name, key) : key,
                        });
                        field.current?.focus();
                      }}
                      disabled={
                        (!!question.trim() &&
                          !(pinned
                            ? question === hint
                            : starters.some((s) => s[1] === question))) ||
                        busy
                      }
                    >
                      {title}
                      <ArrowUpRight />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="turns">
              {conversation.map((m) => (
                <Turn
                  key={m.uid}
                  message={m}
                  edit={
                    !question || question === m.question
                      ? () => {
                          setDraft({ question: m.question });
                          field.current?.focus();
                          field.current?.select();
                        }
                      : undefined
                  }
                  append={() => append("Tidigare AI-svar, ej primärkälla\n" + m.text)}
                />
              ))}
            </div>
          )}
        </div>
        <div className="compose">
          {behind && (
            <button className="chat-jump" onClick={latest}>
              <ArrowDown />
              Till senaste
            </button>
          )}
          {live && live.book !== book && (
            <button
              className="chat-back"
              onClick={() => {
                select(live.book);
              }}
            >
              Pågående svar för {live.id}
              <ArrowRight />
            </button>
          )}
          {busy && !live && (
            <p className="processing" role="status">
              {target && collecting ? "Hämtar bolagsdata…" : "Förbereder…"}
            </p>
          )}
          {error && (
            <p className="loss" role="status">
              {error}
            </p>
          )}
          {notice && <p className="gain">{notice}</p>}
          {foreign && sources && (
            <p className="scope-warning">
              Utdragen för {directory.byId.get(book)?.name} stannar i bolagsutkastet.
            </p>
          )}
          <div className="kit-meta">
            <button
              className="kit-read"
              onClick={() => expand(true)}
              title="Visa källor och inställningar"
            >
              {target && collecting ? <LoaderCircle className="kit-spin" /> : <BookOpen />}
              <span role="status">
                {sample
                  ? "Övningsdata"
                  : !automatic
                    ? "Automatiska källor av"
                    : !running
                      ? "Marknadsflödet pausat"
                      : target && collecting
                        ? "Hämtar underlag för " + stock?.name + "…"
                        : target && issue
                          ? issue
                          : data
                            ? stock?.name + " · " + counts(data)
                            : scopeLabel}
              </span>
              {data?.gaps.length && !collecting ? <small>Luckor</small> : null}
              <ChevronDown />
            </button>
            {selected && !copy && !login && (
              <div className="models">
                {plan || local.length ? (
                  <select
                    aria-label="Modell"
                    disabled={busy}
                    value={model}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {(plan ? status?.models : local.map((slug) => ({ slug, label: slug })))?.map(
                      (m) => (
                        <option key={m.slug} value={m.slug}>
                          {m.label}
                        </option>
                      ),
                    )}
                  </select>
                ) : (
                  <input
                    disabled={busy}
                    aria-label="Modell-id"
                    placeholder="Modell-id"
                    value={model}
                    onChange={(e) => choose(e.target.value)}
                  />
                )}
                {selected.kind === "local" && (
                  <button
                    onClick={() =>
                      perform(async () => {
                        const values = await call<string[]>("models", { provider });
                        models(values);
                        choose(values[0]);
                      })
                    }
                  >
                    <RefreshCw /> Hitta modeller
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="composer">
            <div className="ghost-field">
              {canFill && (
                <div aria-hidden="true" className="ghost-text">
                  <span>{question}</span>
                  {hint.slice(question.length)} <kbd>Tab</kbd>
                </div>
              )}
              <textarea
                ref={field}
                aria-label="Fråga"
                aria-description={
                  canFill ? "Tab fyller i förslaget. Esc döljer det. " + hint : undefined
                }
                placeholder={
                  canFill
                    ? ""
                    : live
                      ? "Skriv nästa fråga medan du väntar…"
                      : pinned
                        ? "Skriv en fråga om " + pinned.name + "…"
                        : "Fråga om aktier, marknaden eller ett begrepp…"
                }
                maxLength={1000}
                value={question}
                onChange={(e) => {
                  if (!e.target.value) dismiss(false);
                  setDraft({ question: e.target.value });
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (canFill && e.key === "Escape") dismiss(true);
                  if (
                    canFill &&
                    e.key === "Tab" &&
                    !e.shiftKey &&
                    !e.ctrlKey &&
                    !e.altKey &&
                    e.currentTarget.selectionStart === question.length &&
                    e.currentTarget.selectionEnd === question.length
                  ) {
                    e.preventDefault();
                    acceptHint();
                    return;
                  }
                  if (e.key === "Enter" && e.ctrlKey && !login && !busy) {
                    e.preventDefault();
                    prepare();
                  }
                }}
              />
            </div>
            <div className="tools">
              <button
                onClick={() => expand(true)}
                aria-label="Källor och inställningar"
                title="Källor och inställningar"
              >
                {attached ? (
                  <>
                    <Paperclip />
                    {attached.length} tecken
                  </>
                ) : (
                  <Settings2 />
                )}
              </button>
              {comparison ? (
                <button className="attach-company" onClick={() => go("chooseCompare", "")}>
                  Ändra urval
                </button>
              ) : (
                <button
                  className="attach-company"
                  onClick={() => picking(true)}
                  title="Infoga ett bolagsnamn där markören står"
                >
                  <Plus />
                  Bolag
                </button>
              )}
              {book && !foreign && (
                <select
                  aria-label="Analysmall"
                  value={usePreset}
                  onChange={(e) => setDraft({ preset: e.target.value })}
                >
                  {Object.entries(templates)
                    .filter(
                      ([k]) => known || !["trial", "portfolio", "review", "quick"].includes(k),
                    )
                    .map(([k, [name]]) => (
                      <option key={k} value={k}>
                        {name}
                      </option>
                    ))}
                </select>
              )}
              <div className="push" />
              {live ? (
                <button
                  className="outline stop-chat"
                  disabled={isStopping}
                  onClick={() => {
                    cancel.current = true;
                    stopping(true);
                  }}
                >
                  <Square />
                  {isStopping ? "Stoppar…" : "Stoppa svar"}
                </button>
              ) : wait ? (
                <button
                  disabled={busy}
                  className="outline"
                  onClick={() =>
                    perform(async () => {
                      await call("cancelLogin");
                      waiting(false);
                      await read();
                      tell("Inloggningen avbröts.");
                    })
                  }
                >
                  Avbryt inloggning
                </button>
              ) : login ? (
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() =>
                    perform(async () => {
                      if (status?.remembered) {
                        await call("brief/restore");
                        await read();
                        return;
                      }
                      await call("signin");
                      waiting(true);
                    })
                  }
                >
                  {status?.remembered ? "Återanslut ChatGPT" : "Anslut ChatGPT"}
                  <ArrowUpRight />
                </button>
              ) : (
                <button
                  disabled={busy || !selected || !question.trim()}
                  className="primary"
                  title="Ctrl + Retur"
                  onClick={prepare}
                >
                  {copy ? "Visa text" : "Granska"}
                  <ArrowRight />
                </button>
              )}
            </div>
          </div>
          <small>
            {wait
              ? "Väntar på att du ska logga in i webbläsaren."
              : login
                ? status?.remembered
                  ? "Din anslutning är sparad på datorn. Du kan ta bort den under Översikt."
                  : "Logga in i webbläsaren om din plan medger det. Du kan också välja kopieringsläget."
                : live
                  ? "Du kan byta vy medan du väntar. Ett stopp kan fortfarande använda kvot."
                  : "Ctrl + Retur för att granska. Bara det du granskar följer med."}
          </small>
        </div>
      </section>
      {active && search && (
        <Companies
          board={board}
          rows={rows}
          book={book}
          choose={insertCompany}
          close={() => picking(false)}
        />
      )}
      {active && edit && (
        <Panel
          title={stock ? "Underlag för " + stock.name : "Källor och inställningar"}
          close={() => expand(false)}
        >
          <div className="kit-options">
            {sample ? (
              <p>Den valda mallen använder simulatorns övningsdata.</p>
            ) : (
              <>
                <div className="kit-switch">
                  <label>
                    <input
                      type="checkbox"
                      checked={automatic}
                      onChange={(e) => {
                        auto(e.target.checked);
                        if (!storeSetting("auto-evidence", e.target.checked ? "on" : "off"))
                          fail("Inställningen gäller bara tills du stänger appen.");
                      }}
                    />
                    Hämta publika källor automatiskt
                  </label>
                  {gather && target && (
                    <button disabled={collecting} onClick={() => bump((n) => n + 1)}>
                      <RefreshCw />
                      Uppdatera
                    </button>
                  )}
                </div>
                {gather && !comparison && (
                  <label>
                    Underlag för den här frågan
                    <select
                      aria-label="Underlag för den här frågan"
                      value={draft.scope ?? "auto"}
                      onChange={(e) => setDraft({ scope: e.target.value as Draft["scope"] })}
                    >
                      <option value="auto">Följ frågan</option>
                      <option value="market">Svenska aktielistan</option>
                      <option value="free">Bara frågan och egna utdrag</option>
                    </select>
                  </label>
                )}
                <p>
                  {!gather
                    ? "Automatisk hämtning är avstängd."
                    : draft.scope === "free"
                      ? "Inga marknadsuppgifter läggs till automatiskt i den här frågan."
                      : scope.kind === "market"
                        ? "Vi går igenom den aktuella aktielistan och väljer upp till 25 bolag. Du ser urvalet, metoden och alla källor innan du skickar frågan."
                        : scope.kind === "compare"
                          ? "Jämförelsen använder samma kurslista för alla aktier. Du ser kurstider, nyckeltal och tillgängliga börsrubriker när du granskar."
                          : target
                            ? "Vi hämtar aktiens kurser, rapportutdrag och nyhetsrubriker. Samma uppslag återanvänds i en minut."
                            : "Skriv namnet på en aktie för bolagsdata, flera för en jämförelse eller fråga efter svenska bolag. Du granskar alltid frågan innan något skickas."}
                </p>
                {collecting ? (
                  <p>Hämtar underlag…</p>
                ) : issue ? (
                  <p>{issue}</p>
                ) : data ? (
                  <Evidence packet={data} />
                ) : null}
              </>
            )}
            {known && !foreign && (
              <div className="kit-manual">
                <button
                  onClick={() => {
                    expand(false);
                    go("sources", target);
                  }}
                >
                  <BookOpen />
                  Välj fler källor
                </button>
                {c && !gather && (
                  <button
                    onClick={() =>
                      append(
                        "Avanza MCP · " +
                          known.name +
                          " · sparat " +
                          date(c.at) +
                          " · kursdatum " +
                          date(c.quoteAt) +
                          " · " +
                          num(c.last) +
                          " SEK · P/E " +
                          num(ratios?.priceEarningsRatio) +
                          " · P/B " +
                          num(ratios?.priceBookRatio),
                      )
                    }
                  >
                    <Plus />
                    Sparad kursbild
                  </button>
                )}
              </div>
            )}
            {["trial", "review"].includes(preset) && (
              <label>
                Riskprofil i analysen
                <select value={risk} onChange={(e) => setDraft({ risk: e.target.value })}>
                  {Object.entries(profiles).map(([id, p]) => (
                    <option key={id} value={id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {foreign ? "Utdrag för tidigare bolag · skickas inte" : "Egna utdrag"} ·{" "}
              {sources.length} / 3 500
              <textarea
                disabled={foreign}
                aria-label="Källutdrag"
                maxLength={3500}
                value={sources}
                placeholder="Utgivare, datum, utdrag och länk"
                onChange={(e) => setDraft({ sources: e.target.value })}
              />
            </label>
            <div className="kit-manual">
              {known && !foreign && (
                <button
                  onClick={() => {
                    expand(false);
                    go("idea", target, attached);
                  }}
                >
                  <NotebookPen /> Skriv en idé
                </button>
              )}
              <button
                className="primary"
                onClick={() => {
                  expand(false);
                  field.current?.focus();
                }}
              >
                Klar
                <Check />
              </button>
            </div>
          </div>
        </Panel>
      )}
      {active && preview && <Review plan={preview} close={() => review(undefined)} onSend={send} />}
    </main>
  );
}
