import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Newspaper,
  Search,
  X,
} from "lucide-react";
import { date, time, type Stock } from "./data";
import { localSearch, type Board } from "./stockholm";

type Type = "market" | "news" | "reports" | "events";
export type Packet = {
  kind?: "market" | "compare" | "free";
  screen?: {
    summary: string;
    criteria: string;
    counts: { total: number; companies: number; selected: number };
  };
  note?: string;
  summary?: string;
  book: string;
  name: string;
  ticker: string;
  venue: string;
  cut: number;
  observed: number | null;
  gaps: string[];
  facts: {
    id: string;
    type: Type;
    title: string;
    text: string;
    at: number;
    source: string;
    url?: string | null;
  }[];
};
export function counts(packet: Packet) {
  const size = (type: Type) => packet.facts.filter((x) => x.type === type).length;
  if (packet.screen)
    return (
      packet.screen.counts.companies + " bolag · " + packet.screen.counts.selected + " till AI"
    );
  if (packet.kind === "compare" && size("market")) return size("market") + " aktieslag";
  if (packet.kind) return "Fråga och källor";
  return (
    [
      size("market") ? "Marknadsdata" : "",
      size("reports") ? size("reports") + " rapportutdrag" : "",
      size("news") ? (size("news") === 1 ? "1 rubrik" : size("news") + " rubriker") : "",
      size("events") ? "Kalender" : "",
    ]
      .filter(Boolean)
      .join(" · ") || "Inga källor"
  );
}

export function Evidence({ packet: p }: { packet: Packet }) {
  return (
    <div className="kit-list">
      {p.screen && (
        <>
          <p>{p.screen.summary}</p>
          <p>{p.screen.criteria}</p>
        </>
      )}
      {p.summary && <p>{p.summary}</p>}
      {p.note && <p>{p.note}</p>}
      {p.gaps.length > 0 && <p className="kit-gaps">{p.gaps.join(" ")}</p>}
      {(["market", "reports", "news", "events"] as const).map((type) => {
        const rows = p.facts.filter((f) => f.type === type);
        if (!rows.length) return null;
        const Icon = {
          market: ChartNoAxesCombined,
          reports: FileText,
          news: Newspaper,
          events: CalendarDays,
        }[type];
        return (
          <details key={type}>
            <summary>
              <Icon />
              {
                {
                  market: p.kind === "market" ? "Bolag som skickas till AI" : "Kurs och nyckeltal",
                  news: "Nyhetsrubriker",
                  reports: "Rapportutdrag",
                  events: "Bolagshändelser",
                }[type]
              }{" "}
              <small>{rows.length}</small>
              <ChevronDown />
            </summary>
            {type === "reports" && (
              <p>
                Sammanfattningar från Avanza. Publiceringstiderna saknas. Datumet visar när
                uppgifterna hämtades.
              </p>
            )}
            {rows.map((f) => (
              <div key={f.id}>
                <small>
                  {f.id} · {f.source} · {date(f.at)} kl. {time(f.at)}
                </small>
                <b>{f.title}</b>
                <p>{f.text}</p>
                {f.url && <span>{f.url}</span>}
              </div>
            ))}
          </details>
        );
      })}
    </div>
  );
}
export function Collected({ packet }: { packet: Packet }) {
  return (
    <details className="kit-collected">
      <summary>
        <BookOpen /> {packet.screen ? "Visa bolag och urvalsmetod" : counts(packet)}{" "}
        <ChevronRight />
      </summary>
      <Evidence packet={packet} />
    </details>
  );
}
export function Panel({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog className="review kit-panel" aria-label={title} ref={ref} onCancel={close}>
      <div className="barhead">
        <h2>{title}</h2>
        <button aria-label="Stäng" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Companies({
  title = "Infoga bolagsnamn",
  allowPrevious = false,
  rows,
  board,
  book,
  choose,
  close,
}: {
  title?: string;
  allowPrevious?: boolean;
  rows: Stock[];
  board?: Board;
  book: string;
  choose: (s: string) => void;
  close: () => void;
}) {
  const [query, search] = useState(""),
    [index, select] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const list =
    board && (allowPrevious || !board.stale)
      ? localSearch(
          board.rows.filter((r) => !!r.ticker && /^[A-Z]{3}$/.test(r.currency)),
          query,
        )
      : [];
  const names = rows
    .filter(
      (s) =>
        !list.some((r) => r.book === s.book) &&
        (s.name + " " + s.id).toLowerCase().includes(query.toLowerCase()),
    )
    .map((s) => ({ name: s.name, ticker: s.id, book: s.book, venue: "XSTO" }));
  const choices = [...names, ...list].slice(0, 40);
  useEffect(() => {
    ref.current?.children[index]?.scrollIntoView({ block: "nearest" });
  }, [index, query]);
  return (
    <Panel title={title} close={close}>
      <div className="kit-search">
        <Search />
        <input
          autoFocus
          aria-label="Sök bolag"
          placeholder="Namn eller ticker"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            select(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && choices[index]) choose(choices[index].book);
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              select(
                Math.max(0, Math.min(choices.length - 1, index + (e.key === "ArrowDown" ? 1 : -1))),
              );
            }
          }}
        />
      </div>
      <div className="kit-choices" ref={ref}>
        {choices.map((s, i) => (
          <button key={s.book} data-chosen={i === index} onClick={() => choose(s.book)}>
            <span>{s.name}</span>
            <small>
              {s.ticker} · {s.venue}
            </small>
            {s.book === book && <Check />}
          </button>
        ))}
        {!choices.length && <p>Inga träffar i den inlästa listan.</p>}
      </div>
    </Panel>
  );
}
export function suggestion(name: string, preset: string) {
  const prompts: Record<string, string> = {
    company:
      "Analysera " +
      name +
      ". Vad har ändrats sedan förra rapporten? Vilka risker är lätta att missa?",
    earnings:
      "Jämför de senaste rapporterna för " + name + ". Vad förklarar förändringen i lönsamhet?",
    valuation: "Vad behöver " + name + " leverera för att motivera dagens värdering?",
    challenge: "Vilket är det starkaste argumentet mot en investering i " + name + "?",
    catalyst: "Vilka händelser kan påverka " + name + " under nästa handelsvecka?",
    intraday: "Vilka nyheter kan förklara dagens rörelse i " + name + "?",
    long: "Vad avgör hur " + name + " utvecklas på tre till fem års sikt?",
  };
  return prompts[preset] || "";
}
