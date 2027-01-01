import { useState, useEffect, useRef } from "react";
import { Copy, Send, Check, X } from "lucide-react";
import { Collected, type Packet } from "./chat-context";
import "./chat.css";
import "./chat-context.css";
type Provider = {
  id: string;
  label: string;
  host: string;
  kind: "local" | "plan" | "api" | "custom" | "copy";
};
export type Status = {
  connected: boolean;
  remembered?: boolean;
  models: { slug: string; label: string }[];
  choices: Provider[];
};
export type Preview = {
  uid?: string;
  packet?: Packet | null;
  manual?: string;
  text: string;
  provider: Provider;
  model: string;
  id: string;
  question: string;
  preset: string;
  book: string;
};
export function Review({
  plan,
  onSend,
  close,
}: {
  plan: Preview;
  onSend: (secret: string) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    secret = useRef<HTMLInputElement>(null);
  const [copied, confirm] = useState(false),
    [error, fail] = useState("");
  const copy = plan.provider.kind === "copy",
    key = ["api", "custom"].includes(plan.provider.kind);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  async function clipboard() {
    try {
      await navigator.clipboard.writeText(plan.text);
      confirm(true);
    } catch {
      fail("Markera texten i rutan och kopiera med Ctrl C.");
    }
  }
  return (
    <dialog className="review" ref={ref} onCancel={close}>
      <div className="barhead">
        <h2>{copy ? "Kopiera analysunderlag" : "Granska frågan"}</h2>
        <button aria-label="Stäng" onClick={close}>
          <X />
        </button>
      </div>
      <p>
        {plan.id} ·{" "}
        {copy
          ? "Texten är kvar på datorn tills du själv delar den."
          : plan.provider.label + " · " + plan.model + " · " + plan.provider.host}
      </p>
      {plan.packet && (
        <div className="kit-plan">
          {!plan.packet.kind && <b>{plan.packet.name}</b>}
          <p>{plan.question}</p>
          {plan.packet.screen && (
            <div className="screen-flow">
              {[
                [plan.packet.screen.counts.total, "aktieslag"],
                [plan.packet.screen.counts.companies, "jämförbara bolag"],
                [plan.packet.screen.counts.selected, "kandidater till AI"],
              ].map(([n, label]) => (
                <div key={label}>
                  <strong>{n}</strong>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          )}
          {plan.packet.note && <p>{plan.packet.note}</p>}
          {plan.packet.kind === "free" || plan.packet.facts.length === 0 ? (
            <p>{plan.packet.summary}</p>
          ) : (
            <Collected packet={plan.packet} />
          )}
          {plan.manual && (
            <details className="kit-raw">
              <summary>Egna utdrag · {plan.manual.length} tecken</summary>
              <p>{plan.manual}</p>
            </details>
          )}
          {plan.packet.gaps.length > 0 && <p className="kit-gaps">{plan.packet.gaps.join(" ")}</p>}
        </div>
      )}
      {plan.packet && !copy ? (
        <details className="kit-raw">
          <summary>Visa hela frågan och allt underlag</summary>
          <textarea readOnly aria-label="Underlag till AI" value={plan.text} />
        </details>
      ) : (
        <textarea
          readOnly
          aria-label="Underlag till AI"
          value={plan.text}
          onFocus={(e) => e.target.select()}
        />
      )}
      {key && (
        <label>
          Din API-nyckel {plan.provider.kind === "custom" ? "(valfri)" : ""}
          <input
            ref={secret}
            autoComplete="off"
            type="password"
            maxLength={2048}
            placeholder="Används bara till den här frågan"
          />
        </label>
      )}
      {!copy && (
        <p>
          Texten skickas när du godkänner. Din leverantör kan debitera dig eller använda din kvot.
        </p>
      )}
      {error && <p className="loss">{error}</p>}
      <div className="review-buttons">
        <button className="outline" onClick={close}>
          Tillbaka
        </button>
        {copy ? (
          <button onClick={clipboard} className="primary">
            {copied ? <Check /> : <Copy />}
            {copied ? "Kopierat" : "Kopiera"}
          </button>
        ) : (
          <button
            className="primary"
            onClick={() => {
              const val = secret.current?.value.trim() || "";
              if (plan.provider.kind === "api" && !val) return fail("Ange din nyckel.");
              onSend(val);
            }}
          >
            Skicka fråga
            <Send />
          </button>
        )}
      </div>
    </dialog>
  );
}
