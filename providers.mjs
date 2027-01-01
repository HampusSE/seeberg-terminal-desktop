import { randomUUID } from "node:crypto";
import { check } from "./simulation.mjs";
import { brief } from "./engine.mjs";
// Ingen URL, extra HTTP-header eller verktygsdefinition får komma från chatten.
const catalog = [
  ["chatgpt", "ChatGPT-plan", "https://api.openai.com/v1", "plan"],
  ["copy", "Kopiera till valfri AI", null, "copy"],
  ["ollama", "Ollama", "http://127.0.0.1:11434/v1", "local"],
  ["studio", "LM Studio", "http://127.0.0.1:1234/v1", "local"],
  ["claude", "Claude API", "https://api.anthropic.com/v1", "api"],
  ["gemini", "Gemini API", "https://generativelanguage.googleapis.com/v1beta/openai", "api"],
  ["mistral", "Mistral API", "https://api.mistral.ai/v1", "api"],
  ["openai", "OpenAI API", "https://api.openai.com/v1", "api"],
  ["router", "OpenRouter", "https://openrouter.ai/api/v1", "api"],
];
import { buildPrompt } from "./research.mjs";
const modelOk = (x) => typeof x === "string" && /^[a-z0-9][a-z0-9/_.:+@-]{0,149}$/i.test(x);
export function providers({ extra = process.env.SEEBERG_COMPATIBLE_BASE, request = fetch } = {}) {
  const entries = [...catalog];
  if (extra) {
    const url = new URL(extra);
    check(
      url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1"),
      "Egen server måste ha HTTPS eller använda loopback.",
    );
    check(
      !url.search && !url.hash && !url.username && !url.password,
      "Ange basadressen utan nycklar eller parametrar.",
    );
    entries.push(["custom", "Egen kompatibel server", url.href.replace(/\/$/, ""), "custom"]);
  }
  const list = entries.map(([id, label, base, kind]) => ({
    id,
    label,
    kind,
    host: base ? new URL(base).host : "",
  }));
  const find = (id) => {
    const e = entries.find((x) => x[0] === id);
    check(e, "Okänd leverantör.");
    return e;
  };
  const pending = new Map();
  let busy = false;
  async function send(url, opts) {
    let response;
    try {
      response = await request(url, {
        ...opts,
        signal: opts.signal ?? AbortSignal.timeout(60000),
        redirect: "error",
      });
    } catch {
      check(false, "Ingen kontakt. Kontrollera servern. Anropet upprepas inte automatiskt.");
    }
    check(
      response.ok,
      "Tjänsten svarade med HTTP " + response.status + ". Kontrollera modell, behörighet och kvot.",
    );
    check(Number(response.headers.get("content-length") || 0) < 2000000, "För stort svar.");
    let raw = "";
    for await (const part of response.body.pipeThrough(new TextDecoderStream())) {
      raw += part;
      check(raw.length < 2000000, "För stort svar.");
    }
    return JSON.parse(raw);
  }
  return {
    list,
    async models(id) {
      const [, , base, kind] = find(id);
      check(kind === "local", "Ange modell-id manuellt.");
      const result = await send(base + "/models", { method: "GET" });
      const items = result.data
        ?.map((x) => x.id)
        .filter((x) => modelOk(x) && !/(?:-cloud|:cloud)$/i.test(x))
        .slice(0, 100);
      check(items?.length, "Inga lokala modeller hittades.");
      return items;
    },
    clearReviews() {
      pending.clear();
    },
    prepare(
      d,
      {
        id,
        provider,
        question = "",
        model,
        preset = "quick",
        risk = "balanced",
        sources = "",
        style,
      },
      localPrompt,
    ) {
      const [, label, , kind] = find(provider);
      check(kind === "copy" || modelOk(model), "Ange ett giltigt modell-id.");
      check(
        kind !== "local" || !/(?:-cloud|:cloud)$/i.test(model),
        "Välj en lokalt installerad modell.",
      );
      const context = localPrompt ? {} : brief(d, id);
      if (preset === "trial" || preset === "review") {
        context.avgiftsprofiler = d.accounts.map((a) => ({ name: a.broker, ...a.fees }));
        if (d.pass?.id === id) {
          const {
            id,
            broker,
            risk,
            active,
            capital,
            value,
            cash,
            loss,
            reason,
            samples,
            skipped,
            fees,
            trades,
            lots,
          } = d.pass;
          context.pass = {
            id,
            broker,
            risk,
            active,
            capital,
            value,
            cash,
            loss,
            reason,
            samples,
            skipped,
            fees,
            trades,
            lots,
          };
        } else context.pass = null;
      }
      const text =
        localPrompt ??
        buildPrompt({
          context,
          preset,
          risk,
          question,
          sources,
          provider: kind === "copy" && style ? style : provider,
        });
      if (kind === "copy") return { text };
      const uid = randomUUID(),
        now = Date.now();
      for (const [key, p] of pending) if (now - p.at >= 120000) pending.delete(key);
      check(pending.size < 64, "Vänta en stund innan du förhandsvisar igen.");
      pending.set(uid, { question, model, context, provider, text, at: now });
      return {
        uid,
        text,
        label,
      };
    },
    async complete({ uid, key }, plan, options = {}) {
      const p = pending.get(uid);
      check(p && Date.now() - p.at < 120000, "Granska frågan igen.");
      check(!busy, "En annan fråga väntar redan på svar.");
      pending.delete(uid);
      const [, , base, kind] = find(p.provider);
      check(
        kind === "api" ? typeof key === "string" && key.length >= 8 : kind === "custom" || !key,
        "Kontrollera din egen nyckel.",
      );
      check(!key || (typeof key === "string" && /^[!-~]{1,2048}$/.test(key)), "Ogiltig nyckel.");
      busy = true;
      try {
        if (kind === "plan") {
          check(plan, "Anslut ChatGPT i samma webbläsare.");
          return await plan.ask(
            { model: p.model, question: p.question, prompt: p.text },
            p.context,
            options,
          );
        }
        const headers = { "Content-Type": "application/json" };
        if (key) headers.Authorization = "Bearer " + key;
        const body = {
          model: p.model,
          stream: false,
          messages: [
            {
              role: "user",
              content: p.text,
            },
          ],
          ...(p.provider === "openai"
            ? { max_completion_tokens: 1100, store: false }
            : { max_tokens: 1100 }),
        };
        const result = await send(base + "/chat/completions", {
          signal: options.signal,
          method: "POST",
          headers,
          body: JSON.stringify(body),
        });
        const choice = result.choices?.[0],
          answer = choice?.message?.content;
        check(
          choice?.finish_reason === "stop" &&
            typeof answer === "string" &&
            answer.trim() &&
            answer.length <= 32000,
          "Ofullständigt svar. Kontrollera din modell.",
        );
        return { answer };
      } finally {
        busy = false;
      }
    },
  };
}
