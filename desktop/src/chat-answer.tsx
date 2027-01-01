import { memo, useEffect, useState, type ReactNode } from "react";
import { Collected, type Packet } from "./chat-context";
import { useStream } from "./motion";
import { Check, Copy, Pencil, Plus, Sparkles } from "lucide-react";

export type ResponseState = {
  state: "waiting" | "writing" | "done" | "cancelled" | "error";
  text: string;
  error: string;
};
export type Message = ResponseState & {
  uid: string;
  packet?: Packet | null;
  book: string;
  id: string;
  provider: string;
  label: string;
  model: string;
  question: string;
  started: number;
  ended?: number;
};

// Only presentation. HTML, images and URLs stay inert, including in a partial response.
function inline(line: string) {
  return line
    .split(/(\*\*[^*\n]{1,512}\*\*|`[^`\n]{1,512}`)/g)
    .map((part, i) =>
      i % 2 === 0 ? (
        part
      ) : part.startsWith("**") ? (
        <strong key={i}>{part.slice(2, -2)}</strong>
      ) : (
        <code key={i}>{part.slice(1, -1)}</code>
      ),
    );
}
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((s) => s.trim());
const item = /^\s*([-*•]|\d{1,4}[.)])\s+(.+)/;
function formatted(value: string) {
  const lines = value.replace(/\r/g, "").split("\n");
  if (lines.length > 1200) return <p>{value}</p>;
  const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i],
      k = i;
    if (!line.trim()) continue;
    if (line.startsWith("```")) {
      const code = [];
      while (++i < lines.length && !lines[i].startsWith("```")) code.push(lines[i]);
      blocks.push(<pre key={k}>{code.join("\n")}</pre>);
      continue;
    }
    const header = line.match(/^#{1,6}\s+(.+)/);
    if (header) {
      blocks.push(<h4 key={k}>{inline(header[1])}</h4>);
      continue;
    }
    if (line.includes("|") && lines[i + 1]?.includes("|")) {
      const names = cells(line),
        rules = cells(lines[i + 1]);
      if (
        names.length >= 2 &&
        names.length <= 12 &&
        names.length === rules.length &&
        rules.every((s) => /^:?-{2,}:?$/.test(s))
      ) {
        i++;
        const rows = [];
        while (lines[i + 1]?.includes("|") && cells(lines[i + 1]).length === names.length)
          rows.push(cells(lines[++i]));
        blocks.push(
          <div className="answer-table" key={k}>
            <table>
              <thead>
                <tr>
                  {names.map((n, j) => (
                    <th key={j}>{inline(n)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, j) => (
                  <tr key={j}>
                    {row.map((v, l) => (
                      <td key={l}>{inline(v)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        continue;
      }
    }
    const bullet = line.match(item);
    if (bullet) {
      const ordered = bullet[1].length > 1,
        items = [];
      while (i < lines.length) {
        const m = lines[i].match(item);
        if (!m || m[1].length > 1 !== ordered) break;
        items.push(<li key={i}>{inline(m[2])}</li>);
        i++;
      }
      i--;
      blocks.push(
        ordered ? (
          <ol key={k} start={parseInt(bullet[1])}>
            {items}
          </ol>
        ) : (
          <ul key={k}>{items}</ul>
        ),
      );
    } else blocks.push(<p key={k}>{inline(line)}</p>);
  }
  return blocks;
}

function duration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s >= 60 ? Math.floor(s / 60) + " min " + (s % 60) + " s" : s + " s";
}
function Elapsed({ start }: { start: number }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <time>{duration(now - start)}</time>;
}
const Answer = memo(function Answer({ text, writing }: { text: string; writing: boolean }) {
  const visible = useStream(text, writing);
  // Don't briefly display the raw column separators of an unfinished table row.
  let page = visible;
  if (writing) {
    const end = visible.lastIndexOf("\n") + 1;
    const tail = visible.slice(end);
    if (tail.includes("|") && tail.length < 600) page = visible.slice(0, end);
    else if (/^(?:#{1,6}|[-*]|\d{1,4}\.)\s*$/.test(tail)) page = visible.slice(0, end);
    else if (tail.split("**").length % 2 === 0) page = visible + "**";
  }
  return <div className="answer-body">{formatted(page)}</div>;
});
export function Turn({
  message: m,
  edit,
  append,
}: {
  message: Message;
  edit?: () => void;
  append: () => void;
}) {
  const [copied, result] = useState("");
  useEffect(() => {
    if (copied) {
      const timer = setTimeout(() => result(""), 2500);
      return () => clearTimeout(timer);
    }
  }, [copied]);
  const pending = !m.ended;
  const phase =
    m.state === "waiting"
      ? m.provider === "chatgpt"
        ? "tänker"
        : "förbereder svar"
      : m.state === "writing"
        ? "skriver"
        : m.state === "error"
          ? "· ofullständigt svar"
          : m.state === "cancelled"
            ? "· avbrutet"
            : "";
  return (
    <div className="turn">
      <div>{m.question}</div>
      <article>
        <div className="answer-head">
          <Sparkles aria-hidden="true" />
          <span role="status">
            {m.label}
            {phase && " " + phase}
          </span>
          {pending && (
            <span className="answer-wave" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
          <small>{m.model}</small>
          {m.ended ? <time>{duration(m.ended - m.started)}</time> : <Elapsed start={m.started} />}
        </div>
        {m.text && <Answer text={m.text} writing={m.state === "writing"} />}
        {!pending && m.packet && <Collected packet={m.packet} />}
        {m.error && (
          <p className="answer-failure" role="alert">
            {m.error}
          </p>
        )}
        {m.state === "cancelled" && (
          <p className="answer-hint">
            Du stoppade svaret. Frågan skickas bara igen om du godkänner den.
          </p>
        )}
        {!pending && (m.state === "done" || edit) && (
          <div className="answer-actions">
            {m.state === "done" && (
              <>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(m.text);
                      result("Kopierat");
                    } catch {
                      result("Markera och tryck Ctrl C");
                    }
                  }}
                >
                  {copied === "Kopierat" ? <Check /> : <Copy />}
                  {copied || "Kopiera svar"}
                </button>
                <button onClick={append}>
                  <Plus /> Ta med i nästa fråga
                </button>
              </>
            )}
            {edit && (
              <button onClick={edit}>
                <Pencil />
                Ändra frågan
              </button>
            )}
          </div>
        )}
      </article>
    </div>
  );
}
