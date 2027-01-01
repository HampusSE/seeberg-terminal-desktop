import { serve } from "./server.mjs";
import { spawn } from "node:child_process";
const origin = "http://127.0.0.1:4371";
try {
  const app = await serve();
  console.log(
    "Seeberg Terminal · Endast simulering · " +
      app.origin +
      "\nLåt fönstret vara öppet för dagspass. Avsluta med Ctrl+C.",
  );
  process.on("SIGINT", () => {
    app.close();
    process.exit();
  });
} catch (err) {
  if (err.code !== "EADDRINUSE") throw err;
  const res = await fetch(origin + "/", { redirect: "error", signal: AbortSignal.timeout(2000) });
  if (!(await res.text()).includes("<title>Seeberg Terminal · Övningshandel</title>"))
    throw Error("Port 4371 används av ett annat program.");
}
if (process.platform === "win32") spawn("explorer.exe", [origin], { windowsHide: true }).unref();
