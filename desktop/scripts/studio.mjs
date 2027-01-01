import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const base = fileURLToPath(new URL("../", import.meta.url));
const dist = join(base, "dist");
const target = join(dist, "studio");
const runtime = join(base, "../src-tauri/runtime");
const publicDir = join(base, "../public");
mkdirSync(target, { recursive: true });
mkdirSync(join(dist, "icons"), { recursive: true });
const modules = [
  "ideas",
  "watch",
  "studies",
  "ui",
  "charts",
  "decision",
  "events",
  "evidence-ui",
  "guide",
  "imports",
  "lab",
  "market",
  "overview",
  "profiles",
  "scenario",
];
const styles = ["style", "workspace", "evidence", "ideas", "watch", "studies"];
const icons = new Set();
for (const file of [
  ...modules.map((k) => k + ".mjs"),
  ...styles.map((k) => k + ".css"),
  "index.html",
  "ideas.html",
  "watch.html",
  "studies.html",
]) {
  const text = readFileSync(join(publicDir, file), "utf8");
  for (const match of text.matchAll(/["']([a-z][-a-z0-9]*)["']/g)) icons.add(match[1]);
  if (file.endsWith(".html")) {
    const html = text
      .replaceAll('href="/', 'href="/studio/')
      .replaceAll('src="/', 'src="/studio/')
      .replace(
        '<script type="module"',
        '<link rel="stylesheet" href="/studio/embedded.css"><script type="module" src="/studio/link.mjs"></script><script type="module"',
      );
    writeFileSync(join(target, file), html);
  } else copyFileSync(join(publicDir, file), join(target, file));
}
for (const name of icons) {
  try {
    copyFileSync(
      join(runtime, "node_modules/lucide-static/icons", name + ".svg"),
      join(dist, "icons", name + ".svg"),
    );
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
for (const file of ["embedded.css", "link.mjs"])
  copyFileSync(join(base, "studio", file), join(target, file));
for (const file of ["logo.svg", "exempel.csv"])
  copyFileSync(join(publicDir, file), join(target, file));
const font = join(
  base,
  "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2",
);
copyFileSync(font, join(dist, "inter.woff2"));
copyFileSync(font, join(target, "inter.woff2"));
