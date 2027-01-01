import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => readFileSync(resolve(root, file), "utf8");
const manifest = (file) => JSON.parse(read(file));
const docs = [
  "README.md",
  "README.en.md",
  ...readdirSync(join(root, "docs"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => join("docs", name)),
];

test("Both guides match the desktop, installer and source versions", () => {
  const { version } = manifest("src-tauri/tauri.conf.json");
  for (const dir of ["", "desktop/"]) {
    assert.equal(manifest(dir + "package.json").version, version);
    assert.equal(manifest(dir + "package.json").license, "MIT");
    assert.equal(manifest(dir + "package-lock.json").packages[""].license, "MIT");
    assert.equal(manifest(dir + "package-lock.json").packages[""].version, version);
  }
  assert.ok(read("mcp.mjs").includes('version: "' + version + '"'));
  assert.match(read("src-tauri/Cargo.toml"), /^license = "MIT"$/m);
  assert.match(read("LICENSE"), /^MIT License\r?\n/);
  assert.equal(read("src-tauri/Cargo.toml").match(/^version = "(.+)"$/m)[1], version);
  assert.equal(
    read("src-tauri/Cargo.lock").match(/name = "seeberg-terminal"\r?\nversion = "(.+)"/)[1],
    version,
  );
  for (const file of docs.slice(0, 2)) {
    const text = read(file);
    const release =
      "https://github.com/HampusSE/seeberg-terminal-desktop/releases/download/v" + version + "/";
    assert.ok(text.includes(release + "Seeberg-Terminal_" + version + "_x64-setup.exe"), file);
    assert.ok(text.includes(release + "SHA256SUMS.txt"), file);
    assert.ok(text.includes("](LICENSE)"), file);
    assert.ok(text.includes(manifest("src-tauri/tauri.conf.json").identifier), file);
    for (const script of [
      "npm ci --ignore-scripts",
      "npm --prefix desktop ci --ignore-scripts",
      "npm test",
      "npm --prefix desktop run windows",
    ])
      assert.ok(text.includes(script), file);
  }
});

test("Documentation links resolve with GitHub casing and local heading fragments", () => {
  const errors = [];
  for (const file of docs) {
    for (const [, url] of read(file).matchAll(/\]\(([^)]+)\)/g)) {
      if (/^https:\/\//.test(url)) continue;
      const [path, fragment] = decodeURIComponent(url).split("#");
      const target = resolve(root, dirname(file), path || file.split(sep).at(-1));
      let dir = root;
      for (const part of relative(root, target).split(sep)) {
        if (part === ".." || !readdirSync(dir).includes(part)) {
          errors.push(file + " → " + url);
          break;
        }
        dir = join(dir, part);
      }
      if (fragment && dir === target) {
        const ids = [...read(target).matchAll(/^#+ (.+)$/gm)].map(([, s]) =>
          s
            .toLowerCase()
            .trim()
            .replace(/[^\p{L}\p{M}\p{N} _-]/gu, "")
            .replaceAll(" ", "-"),
        );
        if (!ids.includes(fragment)) errors.push(file + " → " + url);
      }
    }
  }
  assert.deepEqual(errors, []);
});
