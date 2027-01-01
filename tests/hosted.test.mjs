import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "../server.mjs";
test("privat webbserver kräver ägare och avvisar andra ursprung, AI, bank och MCP", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "seeberg-hosted-")),
    origin = "https://demo.testnet.ts.net",
    owner = "test@example.org";
  await assert.rejects(serve({ dir, privateURL: origin }));
  await assert.rejects(
    serve({ dir, allowedUser: owner, privateURL: "https://public.example.org" }),
  );
  const app = await serve({
    dir,
    privateURL: origin,
    allowedUser: owner,
    market: "should-stay-disabled",
    port: 0,
  });
  t.after(() => {
    app.close();
    rmSync(dir, { recursive: true });
  });
  const headers = {
    "Tailscale-User-Login": owner,
    "Content-Type": "application/json",
    "X-Terminal": "local",
    Origin: origin,
  };
  const req = (path, body = {}, patch = {}) =>
    fetch(app.local + path, {
      method: "POST",
      headers: { ...headers, ...patch },
      body: JSON.stringify(body),
    });
  assert.equal((await fetch(app.local)).status, 403);
  assert.equal((await fetch(app.local, { headers })).status, 200);
  assert.equal((await req("/api/state", {}, { "Tailscale-User-Login": "other" })).status, 403);
  assert.equal(
    (await req("/api/state", {}, { Origin: "https://foreign.example.org" })).status,
    403,
  );
  const d = await (await req("/api/state")).json();
  assert.ok(d.hosted && !d.linked);
  for (const name of ["reference", "research", "news"])
    assert.equal((await req("/api/" + name)).status, 403);
  assert.deepEqual(
    d.ai.choices.map((p) => p.id),
    ["copy"],
  );
  assert.equal((await req("/api/prepare", { id: "VOLV B", provider: "copy" })).status, 200);
  assert.equal(
    (
      await fetch(app.local + "/desk", {
        headers: { "Tailscale-User-Login": owner, "X-Terminal": "read" },
      })
    ).status,
    404,
  );
  for (const op of ["signin", "models", "ask", "reference"])
    assert.equal((await req("/api/" + op)).status, 403);
});
