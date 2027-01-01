import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { embeddedConnection, nativePort } from "./embedded.mjs";
import { serve } from "./server.mjs";
import { Problem } from "./engine.mjs";
import { createServer } from "node:net";
import { createInterface } from "node:readline";
import { isAbsolute } from "node:path";
// The Rust packaging test passes an isolated loopback port to both test
// instances. The installed desktop client always uses its normal port.
const dir = process.argv[2],
  testPort = /^--test-port=([1-9]\d{3,4})$/.exec(process.argv[3] ?? ""),
  port = testPort ? Number(testPort[1]) : 4371;
if (process.argv.length > 3 && (!testPort || port < 1024 || port > 65535)) process.exit(1);
if (!dir || !isAbsolute(dir)) process.exit(1);
const probe = createServer();
await new Promise((ok, fail) =>
  probe.once("error", fail).listen(port, "127.0.0.1", () => probe.close(ok)),
);
// Manuell kvalitetskontroll. Varken svar, tider, belopp, konton eller orderboks-id loggas.
let probing = process.env.SEEBERG_READ_TEST === "1";
const readProbe = probing
  ? (code) => {
      if (
        !probing ||
        ![
          "login",
          "overview",
          "holdings",
          "select",
          "extras",
          "ready",
          "lists_ok",
          "lists_partial",
          "lists_unknown",
          "embedded_signed",
          "read_empty",
          "read_waiting",
          "read_loaded",
          "read_error",
          "read_expired",
          "read_blocked",
          "read_denied",
          "read_repeat",
          "read_response",
          "read_invalid",
          "window_minimized",
          "window_unconfirmed",
          "table_heading",
          "table_main",
          "table_rows",
          "table_ambiguous",
          "table_address",
          "table_unavailable",
          "table_changed",
          "table_pending",
          "table_visible",
          "reason_denied",
          "reason_limited",
          "reason_format",
          "reason_menu",
          "reason_other",
          "reason_timeout",
          "reason_unknown",
          "history_ok",
          "history_unknown",
          "same_session_ok",
          "same_session_partial",
          "same_session_unknown",
          "refresh_ok",
          "failed",
          "closed",
          "expired",
          "offline",
        ].includes(code)
      )
        return;
      appendFileSync(join(dir, "read-check.log"), code + "\n", { mode: 0o600 });
      if (["failed", "closed", "expired", "offline", "refresh_ok"].includes(code)) probing = false;
    }
  : undefined;
const bridge = nativePort((line) => process.stdout.write(line));
const host = await serve({
  dir,
  port,
  ai: true,
  desktop: true,
  readProbe,
  bankConnect: embeddedConnection(bridge),
  protectAI: (cmd, bytes) => bridge.call({ cmd, bytes: Array.from(bytes) }),
});
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
input.once("close", async () => {
  await host.close();
  process.exit(0);
});
input.on("line", async (line) => {
  let id;
  try {
    const msg = JSON.parse(line);
    if (Number.isSafeInteger(msg.bank)) {
      bridge.accept(msg);
      return;
    }
    id = msg.id;
    if (!Number.isSafeInteger(id) || line.length > 50000) throw Error();
    const value = await host.desktopCall(msg.action, msg.args);
    process.stdout.write(JSON.stringify({ id, value }) + "\n");
  } catch (e) {
    process.stdout.write(
      JSON.stringify({
        id,
        error: e instanceof Problem ? e.message : "Tjänsten kunde inte slutföra åtgärden.",
      }) + "\n",
    );
  }
});
console.log("ready");
