import { serve } from "../server.mjs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "seeberg-pass-"));
let app;
try {
  app = await serve({ dir, ai: false, port: 0, market: null });
  const res = await fetch(app.origin + "/api/start", {
    method: "POST",
    headers: { origin: app.origin, "X-Terminal": "local", "content-type": "application/json" },
    body: JSON.stringify({ id: "INVE B", broker: "Avanza", minutes: 5, capital: 100000, loss: 3 }),
  });
  assert.ok(res.ok);
  await wait(34000);
  app.close();
  app = null;
  const db = new DatabaseSync(join(dir, "portfolio.sqlite"), { readOnly: true });
  const pass = JSON.parse(db.prepare("SELECT body FROM ledger WHERE id=1").get().body).pass;
  db.close();
  assert.ok(pass.samples >= 2 && pass.active && pass.skipped === 0);
  console.log(pass.samples + " serverkontroller utan sidtrafik, inga luckor.");
} finally {
  app?.close();
  rmSync(dir, { recursive: true });
}
