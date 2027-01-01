import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
  existsSync,
  readFileSync,
  lstatSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { notices } from "./notices.mjs";
import { stocks } from "../../public/market.mjs";
const root = fileURLToPath(new URL("../../", import.meta.url));
const out = join(root, "src-tauri/runtime");
if (process.platform !== "win32" || Number(process.versions.node.split(".")[0]) !== 24)
  throw Error("Bygg med Node 24 i Windows.");
for (const dir of [out, join(out, "public"), join(out, "node_modules")]) {
  if (existsSync(dir) && (!lstatSync(dir).isDirectory() || lstatSync(dir).isSymbolicLink()))
    throw Error("Osäker byggmapp");
}
mkdirSync(join(out, "public"), { recursive: true });
const catalog = stocks.map(({ id, name, book, sector }) => ({ id, name, book, sector }));
if (
  JSON.stringify(catalog) !==
  JSON.stringify(JSON.parse(readFileSync(join(root, "src-tauri/catalog.json"), "utf8")))
)
  throw Error("Instrumentlistorna skiljer sig.");
const src =
  "LICENSE desktop-host.mjs server.mjs briefing.mjs outlook-store.mjs outlook.mjs outlook-model.json pulse.mjs plan-store.mjs stockholm.mjs scan.mjs speed.mjs hub.mjs bank-link.mjs bank-pages.mjs embedded.mjs day-run.mjs active.mjs minutes.mjs engine.mjs simulation.mjs market-link.mjs monitor.mjs trial.mjs forward.mjs momentum.mjs archive.mjs breadth.mjs nasdaq.json filings.mjs radar.mjs intraday.mjs ideas.mjs evidence.mjs sources.mjs providers.mjs chat.mjs chat-job.mjs analysis-kit.mjs chat-scope.mjs market-chat.mjs research.mjs package.json package-lock.json".split(
    " ",
  );
src.push("strategy-lab.mjs", "signal-window.mjs", "lab-breadth.mjs");
src.push(
  "execution.mjs",
  "replay.mjs",
  "contest.mjs",
  "timeline.mjs",
  "event-study.mjs",
  "investments.mjs",
  "insights.mjs",
  "coverage-rule.mjs",
  "quality.mjs",
  "forward-report.mjs",
  "replay-audit.mjs",
);
copyFileSync(join(root, "public/valuation.mjs"), join(out, "public/valuation.mjs"));
const experiments = join(out, "experiments");
if (
  existsSync(experiments) &&
  (!lstatSync(experiments).isDirectory() || lstatSync(experiments).isSymbolicLink())
)
  throw Error("Osäker byggmapp");
mkdirSync(experiments, { recursive: true });
const analysisFiles = new Set([
  "signal-grid.mjs",
  "coverage-window.json",
  "coverage-window.mjs",
  "verify-session.mjs",
  "market-report.mjs",
  "market-report.css",
  "avstamning.mjs",
  "report-task.mjs",
  "rule-panel.mjs",
  "panel-review.mjs",
]);
for (const name of readdirSync(experiments)) {
  if (!analysisFiles.has(name) || !lstatSync(join(experiments, name)).isFile())
    throw Error("Okända filer bland experimenten.");
}
for (const name of analysisFiles)
  copyFileSync(join(root, "experiments", name), join(experiments, name));
const assets = Object.values(
  Object.fromEntries(
    Array.from(
      readFileSync(join(root, "server.mjs"), "utf8")
        .split("const assets = {")[1]
        .split("};")[0]
        .matchAll(/"([^"]+)": "([a-z.-]+)"/g),
      (m) => [m[1], m[2]],
    ),
  ),
);
if (!assets.includes("index.html") || assets.length < 20)
  throw Error("Kontrollera serverns lista över resurser.");
for (const f of [...src, ...assets.map((a) => "public/" + a), "public/exempel.csv"])
  copyFileSync(join(root, f), join(out, f));
copyFileSync(process.execPath, join(out, "node.exe"));
const license = await fetch(
  "https://raw.githubusercontent.com/nodejs/node/" + process.version + "/LICENSE",
  { signal: AbortSignal.timeout(30000) },
);
if (!license.ok) throw Error("Kunde inte hämta licens för Node.");
writeFileSync(join(out, "NODE-LICENSE.txt"), await license.text());
for (const dep of [
  "@fontsource-variable/dm-sans",
  "@fontsource-variable/newsreader",
  "react",
  "react-dom",
  "lucide-react",
  "@tauri-apps/api",
]) {
  const dir = join(root, "desktop/node_modules", dep);
  for (const name of readdirSync(dir).filter((x) => /^(license|licence)/i.test(x)))
    copyFileSync(join(dir, name), join(out, dep.split("/").pop() + "-" + name + ".txt"));
}
// En gammal fil i den lokala byggmappen får aldrig följa med av misstag.
const allowed = new Set([
  ...src,
  "experiments",
  "public",
  "node.exe",
  "node_modules",
  "NODE-LICENSE.txt",
  "THIRD-PARTY.txt",
  "dm-sans-LICENSE.txt",
  "newsreader-LICENSE.txt",
  "lucide-react-LICENSE.txt",
  "react-LICENSE.txt",
  "react-dom-LICENSE.txt",
  "api-LICENSE-APACHE-2.0.txt",
  "api-LICENSE-MIT.txt",
]);
for (const [dir, files] of [
  [out, allowed],
  [join(out, "public"), new Set([...assets, "exempel.csv", "valuation.mjs"])],
])
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (
      !files.has(item.name) ||
      item.isSymbolicLink() ||
      (!item.isFile() && !["node_modules", "public", "experiments"].includes(item.name))
    )
      throw Error("Okända filer i src-tauri/runtime. Kontrollera byggmappen.");
  }
const npm =
  process.env.npm_execpath || resolve(process.execPath, "../node_modules/npm/bin/npm-cli.js");
execFileSync(
  process.execPath,
  [npm, "ci", "--ignore-scripts", "--omit=dev", "--no-audit", "--no-fund"],
  { cwd: out, stdio: "inherit" },
);
if (!existsSync(join(out, "node_modules/@modelcontextprotocol/client"))) throw Error("MCP saknas");
notices(root, out);
console.log("Lokal tjänst klar för", stocks.length, "instrument.");
