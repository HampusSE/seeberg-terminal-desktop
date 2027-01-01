import test from "node:test";
import assert from "node:assert/strict";
import { providers } from "../providers.mjs";
import { engine } from "../engine.mjs";
const engine1 = engine(),
  state = engine1.call("state");
engine1.close();
const input = { id: "VOLV B", model: "local-model:small", question: "Förklara den valda kursen." };
const providerHosts = {
  openai: "api.openai.com",
  claude: "api.anthropic.com",
  gemini: "generativelanguage.googleapis.com",
  router: "openrouter.ai",
  mistral: "api.mistral.ai",
  ollama: "127.0.0.1:11434",
  studio: "127.0.0.1:1234",
  custom: "private.example",
};
const output = () =>
  Response.json({ choices: [{ message: { content: "Testat" }, finish_reason: "stop" }] });
for (const [provider, host] of Object.entries(providerHosts))
  test(provider + " får endast sitt granskade underlag en gång", async () => {
    let count = 0,
      snapshot;
    const api = providers({
      extra: "https://private.example/v1",
      request: async (url, opts) => {
        count++;
        assert.equal(new URL(url).host, host);
        assert.equal(opts.redirect, "error");
        assert.ok(url.endsWith("/chat/completions"));
        assert.equal(
          opts.headers.Authorization,
          host.startsWith("127") ? undefined : "Bearer test-only",
        );
        const data = JSON.parse(opts.body);
        assert.equal(data.messages[0].content, snapshot.text);
        assert.equal(data.tools, undefined);
        assert.equal(data.model, input.model);
        return output();
      },
    });
    snapshot = api.prepare({ ...state, private: "forbidden" }, { provider, ...input });
    assert.ok(!snapshot.text.includes("forbidden"));
    const args = { uid: snapshot.uid, key: host.startsWith("127") ? "" : "test-only" };
    assert.equal((await api.complete(args)).answer, "Testat");
    await assert.rejects(api.complete(args));
    assert.equal(count, 1);
  });
test("granskning och kopiera saknar nättrafik och nycklar", async () => {
  const api = providers({ request: () => assert.fail() });
  const copy = api.prepare(state, { provider: "copy", ...input });
  assert.match(copy.text, /VOLV B/);
  assert.equal(copy.uid, undefined);
  assert.throws(() => api.prepare(state, { ...input, provider: "not-a-host" }));
  await assert.rejects(api.complete(api.prepare(state, { ...input, provider: "openai" })));
  await assert.rejects(api.complete(api.prepare(state, { ...input, provider: "chatgpt" })));
  await assert.rejects(api.models("gemini"));
  assert.throws(() => providers({ extra: "http://example.test/" }));
});
test("lokal modellväljare filtrerar molnnamn och avvisar egna värdadresser", async () => {
  const api = providers({
    request: async (url) => {
      assert.equal(url, "http://127.0.0.1:11434/v1/models");
      return Response.json({
        data: [{ id: "one:cloud" }, { id: "model-cloud" }, { id: "my-model" }, { id: "<invalid>" }],
      });
    },
  });
  assert.deepEqual(await api.models("ollama"), ["my-model"]);
  assert.throws(() => api.prepare(state, { ...input, provider: "ollama", model: "test:cloud" }));
});
test("fel från leverantör röjer ingen svarstext och skickas inte om", async () => {
  let n = 0;
  const api = providers({
    request: async () => {
      n++;
      return new Response("private failure", { status: 429 });
    },
  });
  const { uid } = api.prepare(state, { ...input, provider: "studio" });
  await assert.rejects(
    api.complete({ uid }),
    (e) => e.message.includes("429") && !e.message.includes("private"),
  );
  await assert.rejects(api.complete({ uid }));
  assert.equal(n, 1);
});
test("ChatGPT använder bara webbläsarens godkända plan", async () => {
  const api = providers({ request: () => assert.fail() });
  const { uid } = api.prepare(state, { ...input, provider: "chatgpt" });
  const r = await api.complete(
    { uid },
    {
      ask: async (args, ctx) => {
        assert.equal(args.question, input.question);
        assert.equal(ctx.market.id, input.id);
        return { answer: "Plan" };
      },
    },
  );
  assert.equal(r.answer, "Plan");
});
