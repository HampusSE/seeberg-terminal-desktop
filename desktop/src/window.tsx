import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, Copy, X } from "lucide-react";
import { call, openSource, type Target, type Go } from "./data";

export function Controls() {
  const [max, set] = useState(false);
  useEffect(() => {
    if (!isTauri()) return;
    const resize = () => getCurrentWindow().isMaximized().then(set);
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  return (
    <div className="windows">
      <button title="Minimera" onClick={() => getCurrentWindow().minimize()}>
        <Minus />
      </button>
      <button
        title={max ? "Återställ fönstret" : "Maximera"}
        onClick={() => getCurrentWindow().toggleMaximize()}
      >
        {max ? <Copy /> : <Square />}
      </button>
      <button title="Stäng Seeberg Terminal" onClick={() => getCurrentWindow().close()}>
        <X />
      </button>
    </div>
  );
}
type Host = {
  call: typeof call;
  go: Go;
  section?: (name: string, book?: string) => void;
  notify: (s: string) => void;
  ready: (fn: Receive) => void;
  shortcut: (key: string) => void;
  link: (url: string) => void;
};
type Receive = (route: Target) => void | Promise<void>;
type ToolFrame = HTMLIFrameElement & { terminal?: Host };
export function Workspace({
  title,
  file,
  active,
  route,
  mode,
  shortcut,
  section,
  go,
  notify,
}: {
  title: string;
  file: string;
  active: boolean;
  route: Target;
  mode: string;
  shortcut: (key: string) => void;
  go: Go;
  section?: Host["section"];
  notify: (text: string) => void;
}) {
  const ref = useRef<ToolFrame | null>(null),
    receive = useRef<Receive | null>(null),
    handled = useRef(-1);
  const [loaded, set] = useState(false);
  const [slow, timeout] = useState(false);
  const callbacks = useRef({ go, notify, shortcut, section });
  callbacks.current = { go, notify, shortcut, section };
  const [host] = useState<Host>(() => ({
    call,
    go: (...a) => callbacks.current.go(...a),
    section: (...a) => callbacks.current.section?.(...a),
    shortcut: (k) => callbacks.current.shortcut(k),
    notify: (s) => callbacks.current.notify(s),
    link: (url) => {
      openSource("", undefined, url).catch((e) => callbacks.current.notify(String(e)));
    },
    ready: (fn) => {
      receive.current = fn;
      set(true);
    },
  }));
  useEffect(() => {
    if (loaded) return;
    const id = setTimeout(() => timeout(true), 8000);
    return () => clearTimeout(id);
  }, [loaded]);
  useEffect(() => {
    if (active && loaded && handled.current !== route.n) {
      handled.current = route.n;
      Promise.resolve(receive.current?.(route)).catch((e) => notify(String(e)));
    }
  }, [active, route, loaded, notify]);
  return (
    <>
      {active && !loaded && (
        <div className="opening">
          {slow
            ? "Kunde inte läsa " + title + ". Kontrollera den lokala tjänsten."
            : "Öppnar " + title + "…"}
        </div>
      )}
      <iframe
        className="workspace"
        ref={(el) => {
          ref.current = el;
          if (ref.current) ref.current.terminal = host;
        }}
        hidden={!active || !loaded}
        title={title}
        data-mode={mode}
        src={"/studio/" + file + ".html"}
        sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"
      />
    </>
  );
}
