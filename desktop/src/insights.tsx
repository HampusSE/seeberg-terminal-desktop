import { useState, useEffect, type ReactNode } from "react";
import { ArrowUpRight, CircleAlert, LoaderCircle } from "lucide-react";
import { call, date, time, num, type Go } from "./data";
import type { Board } from "./stockholm";
import type { Favorites } from "./favorites";
import "./chat-context.css";
import "./insights.css";

export type ScreenProps = {
  board?: Board;
  favorites: Favorites;
  go: Go;
  running: boolean;
  revision: number;
};
export const desk = <T,>(action: string, args: Record<string, unknown> = {}) =>
  call<T>("insights/" + action, args);
export const stamp = (at?: number | null) => (at ? date(at, true) + " · " + time(at, true) : "–");
export const value = (n?: number | null, unit = "", digits = 2) =>
  n == null || !Number.isFinite(n) ? "–" : num(n, digits) + unit;
export const budget = (n?: number | null) => value(n, " kr");
export const today = (n = Date.now()) =>
  new Date(n).toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });

type Mark = {
  price: number;
  time: number;
  received: number;
  move: number;
  market?: { eligible: number; n: number; move: number; relative: number } | null;
};
export type Fact = {
  id: string;
  book: string | null;
  ticker: string | null;
  kind: string;
  stream: string;
  seen: number;
  title: string;
  source: string;
  published: number | null;
  changed: number | null;
  revision: boolean;
  url: string | null;
  text: string;
  nameHit: boolean;
  rx: Partial<Record<"start" | "m5" | "m30" | "d1" | "d5" | "onePct", Mark>>;
};
export type ReactionStats = {
  total: number;
  missing: number;
  overlap: number;
  n: number;
  up: number;
  flat: number;
  down: number;
  median: number | null;
  days: number;
  paired: number;
  beat: number;
  relative: number | null;
};
export type EventStudy = ReactionStats & {
  used: string[];
  groups: (ReactionStats & { kind: string })[];
};
export type Events = {
  rows: Fact[];
  count: number;
  cut: number;
  page: number;
  limit: number;
  study?: EventStudy;
};
export type Groups = {
  rows: Record<string, string>;
  at: number | null;
  available: number;
  busy: boolean;
};
export const eventNames: Record<string, string> = {
  rapport: "Rapport",
  besked: "Börsbesked",
  riktkurs: "Riktkurs",
  analys: "Analys",
  ägare: "Ägare",
  insyn: "Insyn",
  blankning: "Blankning",
  makro: "Makro",
  bolag: "Bolagsnyhet",
};

export function useRead<T>(
  cmd: string,
  args: Record<string, unknown>,
  key: string | number,
  active = true,
  poll = 0,
) {
  const [data, set] = useState<T>(),
    [error, fail] = useState(""),
    [tick, again] = useState(0);
  const signature = JSON.stringify(args);
  const [loaded, show] = useState("");
  useEffect(() => {
    if (!active) return;
    let alive = true,
      loading = false;
    const run = async () => {
      if (loading || !alive) return;
      loading = true;
      try {
        const d = await desk<T>(cmd, JSON.parse(signature));
        if (alive) {
          set(d);
          fail("");
          show(signature);
        }
      } catch (e) {
        if (alive) {
          fail(String(e));
          set(undefined);
          show(signature);
        }
      } finally {
        loading = false;
      }
    };
    void run();
    const timer = poll ? window.setInterval(run, poll) : 0;
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [cmd, signature, active, key, tick, poll]);
  return {
    data: signature === loaded ? data : undefined,
    error: signature === loaded ? error : "",
    refresh: () => again((n) => n + 1),
  };
}
export function Feedback({ error, retry }: { error?: string; retry?: () => void }) {
  return error ? (
    <div className="i-warning" role="alert">
      <CircleAlert />
      {error}
      {retry && (
        <button className="outline" onClick={retry}>
          Försök igen
        </button>
      )}
    </div>
  ) : (
    <div role="status" className="i-pending">
      <LoaderCircle className="rotate" />
      Läser lokala data…
    </div>
  );
}
export function Warning({ children }: { children: ReactNode }) {
  return (
    <div className="i-warning" role="status">
      <CircleAlert />
      <div>{children}</div>
    </div>
  );
}
export function Bar({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="i-bar">
      <div>
        <h2>{title}</h2>
        {meta && <small>{meta}</small>}
      </div>
      {!!children && <div className="i-actions">{children}</div>}
    </div>
  );
}
export function Head({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="i-head">
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Link({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button className="i-link" onClick={onClick}>
      {children}
      <ArrowUpRight />
    </button>
  );
}
export function Metric({
  name,
  amount,
  meta,
  style = "",
}: {
  name: string;
  amount: ReactNode;
  meta?: ReactNode;
  style?: string;
}) {
  return (
    <div className="i-number">
      <small>{name}</small>
      <strong className={style}>{amount}</strong>
      {meta && <small>{meta}</small>}
    </div>
  );
}
