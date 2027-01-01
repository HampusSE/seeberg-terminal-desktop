import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("Alla moduler i webbläsaren kan tolkas, även de som kräver ett öppet fönster", () => {
  const folder = new URL("../public/", import.meta.url);
  const scripts = readdirSync(folder).filter((file) => file.endsWith(".mjs"));
  assert.ok(scripts.includes("ui.mjs") && scripts.includes("watch.mjs"));
  for (const file of scripts) {
    const path = fileURLToPath(new URL(file, folder));
    const result = spawnSync(process.execPath, ["--check", path], { encoding: "utf8" });
    assert.equal(result.status, 0, file + "\n" + (result.error ?? result.stderr));
  }
});
