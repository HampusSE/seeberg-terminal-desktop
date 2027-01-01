// Smoke-test the actual staged Windows host and its worker on a private
// temporary tape. There is no request for lab/feed, market data, AI or a bank.
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { setup, start, minute } from "./insights-fixture.mjs";

const runtime = fileURLToPath(new URL("../src-tauri/runtime/", import.meta.url));
const exe = join(runtime, "node.exe");
assert(existsSync(exe), "Förbered den lokala Windows-versionen först.");
const dir = mkdtempSync(join(tmpdir(), "st-report-bygge-"));
let child, safety, closed;
try {
  const c = setup(dir);
  const key = { run: 1, day: "2026-12-30" };
  try {
    c.begin();
    c.news("Privat syntetisk rubrik som ska stanna i testet.");
    for (let i = 0; i < 50; i++) assert.ok(c.frame(i));
    c.set(start + 540 * minute);
    c.lab.handle("view", {});
    await c.run("rounds");
    assert.equal(c.calls, 0);
  } finally {
    c.close();
  }
  copyFileSync(c.file, join(dir, "insights.sqlite"));
  copyFileSync(c.archive, join(dir, "strategies.sqlite"));
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const env = { ...process.env };
  for (const name of ["AVANZA_MCP_DIR", "NODE_OPTIONS", "NODE_PATH", "SEEBERG_READ_TEST"])
    delete env[name];
  child = spawn(exe, ["desktop-host.mjs", dir, "--test-port=" + port], {
    cwd: runtime,
    env,
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
  });
  closed = once(child, "close");
  safety = setTimeout(() => child.kill(), 24000);
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })[
    Symbol.asyncIterator
  ]();
  assert.equal((await lines.next()).value, "ready");
  let next = 0;
  async function ask(action, args) {
    const id = ++next;
    child.stdin.write(JSON.stringify({ id, action, args }) + "\n");
    const line = await lines.next();
    assert.equal(line.done, false);
    const msg = JSON.parse(line.value);
    assert.equal(msg.id, id);
    return msg;
  }
  assert.ok((await ask("insights/export", { ...key, file: "other" })).error);
  const q = (await ask("insights/quality", key)).value;
  assert.equal(q.done, 44);
  const group = (await ask("insights/panel", { run: 1 })).value;
  assert.ok(["learning", "ready"].includes(group.state));
  assert.equal(group.rule, "S05000");
  const result = await ask("insights/export", key);
  assert(!result.error, result.error);
  const { done, pending, html, stamp } = result.value;
  assert.equal(done, q.done);
  assert.equal(pending, 0);
  assert.match(stamp, /^\d{14}$/);
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(html, /syntetisk rubrik|TEST 1|<script|https?:|\.sqlite/i);
  assert.ok(html.endsWith("</html>"));
  assert.ok(Buffer.byteLength(html) < 180000);
  assert.deepEqual((await ask("insights/quality", key)).value.rows, q.rows);
  child.stdin.end();
  const [code] = await closed;
  assert.equal(code, 0);
  console.log(
    "Paketerad tjänst · 44 beslut, kontrollerad HTML, oförändrade val och normal avstängning.",
  );
} finally {
  if (child && child.exitCode === null) {
    child.kill();
    await closed?.catch(() => {});
  }
  clearTimeout(safety);
  rmSync(dir, { recursive: true, force: true });
}
