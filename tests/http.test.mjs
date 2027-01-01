import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { serve } from "../server.mjs";
import { assistant, collect, newProfile } from "../chat.mjs";
async function local(t) {
  const dir = mkdtempSync(join(tmpdir(), "nord-"));
  const app = await serve({ dir, port: 0, ai: false });
  t.after(() => {
    app.close();
    rmSync(dir, { recursive: true });
  });
  const headers = { origin: app.origin, "X-Terminal": "local", "content-type": "application/json" };
  const post = (path, data = {}, extra = {}) =>
    fetch(app.origin + "/api/" + path, {
      method: "POST",
      headers: { ...headers, ...extra },
      body: JSON.stringify(data),
    });
  return { origin: app.origin, post };
}
test("startsida, produktvisning och lokala resurser går att öppna från en ren installation", async (t) => {
  const { origin } = await local(t);
  for (const path of [
    "/",
    "/produkt",
    "/produkt.css",
    "/produkt.mjs",
    "/workspace.css",
    "/overview.mjs",
    "/profiles.mjs",
    "/inter.woff2",
    "/logo.svg",
    "/icons/layout-dashboard.svg",
  ]) {
    const r = await fetch(origin + path);
    assert.equal(r.status, 200, path);
    assert.ok((await r.arrayBuffer()).byteLength > 50, path);
  }
});
test("ingen åtkomst från andra ursprung, godtyckliga sökvägar eller avstängda tjänster", async (t) => {
  const { origin, post } = await local(t);
  assert.equal((await post("state")).status, 200);
  for (const h of [
    { origin: "https://example.test" },
    { "X-Terminal": "" },
    { "content-type": "text/plain" },
  ])
    assert.equal((await post("state", {}, h)).status, 403);
  for (const path of [
    "/state/portfolio.sqlite",
    "/state/host.json",
    "/engine.mjs",
    "/desk",
    "/api/state",
  ])
    assert.equal((await fetch(origin + path)).status, 404);
  for (const action of ["reference", "ask", "signin", "trade", "order"])
    assert.equal((await post(action)).status, 400);
  const page = await fetch(origin);
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.ok((await (await fetch(origin + "/icons/search.svg")).text()).includes("<svg"));
});
test("granskning och dubbla anrop via HTTP", async (t) => {
  const { post } = await local(t);
  const p = await (
    await post("preview", { id: "INVE B", broker: "Nordnet", side: "buy", qty: 1, limit: null })
  ).json();
  let r = await Promise.all([post("confirm", { uid: p.uid }), post("confirm", { uid: p.uid })]);
  assert.ok(r.every((r) => r.ok));
  assert.equal((await (await post("state")).json()).fills.length, 1);
});
test("riktig MCP över stdio, tre läsverktyg utan orderåtkomst", async (t) => {
  const { origin } = await local(t);
  const client = new Client({ name: "qa", version: "1.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve("mcp.mjs")],
    env: { PORT: new URL(origin).port },
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((x) => x.name).sort(), [
      "demo_market",
      "demo_portfolio",
      "demo_session",
    ]);
    for (const tool of tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      const result = await client.callTool({
        name: tool.name,
        arguments: tool.name === "demo_market" ? { id: "VOLV B" } : {},
      });
      assert.ok(result.structuredContent?.synthetic);
    }
  } finally {
    await client.close();
  }
});
const sse =
  'data: {"type":"response.output_text.delta","delta":"Övning"}\n\ndata: {"type":"response.completed"}\n\n';
test("ofullständig, felaktig eller avbruten AI-ström avvisas", async () => {
  for (const data of [
    sse.split("\n")[0],
    sse.replace("completed", "failed"),
    sse.replace("completed", "incomplete"),
  ])
    await assert.rejects(collect(new Response(data).body));
  assert.equal(await collect(new Response(sse).body), "Övning");
});
function flow({ wrongNonce = false, denied = false } = {}) {
  let nonce, requestBody, issued;
  const ctx = newProfile();
  const api = assistant({
    origin: "http://127.0.0.1:4371",
    profile: ctx,
    save: (p) => {
      issued = p.client;
      assert.ok(!("access_token" in p));
    },
    validate: async () => ({ sub: "local-test", nonce: wrongNonce ? "bad" : nonce }),
    request: async (url, params) => {
      if (url.endsWith("/oauth/token")) {
        assert.equal(params.body.get("client_id"), "oaiapp_mock");
        assert.ok(params.body.get("code_verifier"));
        return Response.json({
          scope: denied ? "openid" : "chatgpt.tokens.use.direct",
          access_token: "memory",
          expires_in: 3600,
        });
      }
      if (url.endsWith("/models"))
        return Response.json({
          models: [{ slug: "example", display_name: "Test", visibility: "list" }, { slug: "hidden" }],
        });
      assert.equal(url, "https://api.openai.com/v1/responses");
      requestBody = JSON.parse(params.body);
      return new Response(sse);
    },
  });
  const start = new URL(api.start().url);
  nonce = start.searchParams.get("nonce");
  const params = new URLSearchParams({
    state: start.searchParams.get("state"),
    code: "sample",
    client_id: "oaiapp_mock",
  });
  return { api, params, start, get: () => ({ issued, requestBody }) };
}
test("inloggningen kräver rätt state, nonce, utfärdat klient-id och modellbehörighet", async () => {
  for (const opts of [{ wrongNonce: true }, { denied: true }]) {
    const { api, params } = flow(opts);
    await assert.rejects(api.finish(params));
    assert.equal(api.status().connected, false);
  }
  const { api, params } = flow();
  params.set("state", "fel");
  await assert.rejects(api.finish(params));
  const bad = flow();
  bad.params.delete("client_id");
  await assert.rejects(bad.api.finish(bad.params));
});
test("simulerad OAuth och strömning utan orderverktyg eller återanvändbar kod", async () => {
  const { api, params, start, get } = flow();
  assert.equal(start.searchParams.get("code_challenge_method"), "S256");
  await api.finish(params);
  await assert.rejects(api.finish(params));
  assert.equal(api.status().models.length, 1);
  assert.equal(
    (await api.ask({ question: "Beskriv", model: "example" }, { synthetic: true })).answer,
    "Övning",
  );
  const { issued, requestBody } = get();
  assert.equal(issued, "oaiapp_mock");
  assert.equal(requestBody.stream, true);
  assert.equal(requestBody.store, false);
  assert.equal(requestBody.tools, undefined);
  await assert.rejects(api.ask({ question: "Förklara", model: "hidden" }, {}));
  api.clear();
  assert.equal(api.status().connected, false);
});
