// Bara användarens skyddade förnyelseuppgift. Ingen hemlighet får skickas till WebView.
import { readFileSync, writeFileSync, existsSync, renameSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { check } from "./simulation.mjs";
export function planStore(dir, profile, protect) {
  const file = join(dir, "chatgpt.dpapi");
  let version = 0;
  const valid = (x) =>
    profile.client &&
    profile.account &&
    x?.client === profile.client &&
    x.account === profile.account &&
    x.host === profile.host &&
    typeof x.refresh === "string" &&
    x.refresh.length > 0 &&
    x.refresh.length <= 16000;
  return {
    has: () => existsSync(file),
    clear() {
      version++;
      if (existsSync(file)) unlinkSync(file);
    },
    async read() {
      if (!existsSync(file)) return;
      const n = version;
      const bytes = readFileSync(file);
      check(bytes.length < 24576, "Anslut ChatGPT igen.");
      const x = JSON.parse(Buffer.from(await protect("open-ai", bytes)).toString("utf8"));
      check(n === version && valid(x), "Anslutningen tillhör en annan profil. Anslut på nytt.");
      return x.refresh;
    },
    async write(refresh) {
      const n = ++version;
      const x = { client: profile.client, account: profile.account, host: profile.host, refresh };
      check(valid(x), "Ingen förnybar anslutning. Logga in igen.");
      const bytes = Buffer.from(await protect("seal-ai", Buffer.from(JSON.stringify(x))));
      check(
        n === version && bytes.length > 20 && bytes.length < 24576,
        "Kunde inte spara den skyddade anslutningen.",
      );
      const temp = file + "." + randomUUID();
      try {
        writeFileSync(temp, bytes, { flag: "wx", mode: 0o600 });
        renameSync(temp, file);
      } finally {
        if (existsSync(temp)) unlinkSync(temp);
      }
    },
  };
}
