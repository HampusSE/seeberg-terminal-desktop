import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

// A clean build may not have cached the cargo registry yet. Cargo.lock, not the
// local registry contents, determines which notices go into the Windows build.
export function notices(root, out) {
  const { packages } = JSON.parse(
    execFileSync(
      "cargo",
      [
        "metadata",
        "--locked",
        "--format-version",
        "1",
        "--filter-platform",
        "x86_64-pc-windows-msvc",
        "--manifest-path",
        join(root, "src-tauri/Cargo.toml"),
      ],
      {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024,
        stdio: ["ignore", "pipe", "inherit"],
      },
    ),
  );
  const files = new Map(),
    index = [];
  const text = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n").trim();
  const upstream = {
    "alloc-stdlib": "rust-alloc-no-stdlib",
    "tauri-plugin": "tauri",
    "webview2-com": "webview2-rs",
    "webview2-com-sys": "webview2-rs",
    "webview2-com-macros": "webview2-rs",
  };
  for (const p of packages
    .filter((p) => p.source)
    .sort((a, b) => (a.name + a.version).localeCompare(b.name + b.version, "en"))) {
    const dir = dirname(p.manifest_path);
    const docs = readdirSync(dir)
      .filter((n) => /^(licen[cs]e|copying|notice|copyright)([-_.]|$)/i.test(n))
      .sort()
      .map((n) => text(join(dir, n)));
    if (!docs.length && Object.hasOwn(upstream, p.name))
      docs.push(text(join(root, "desktop/notices", upstream[p.name] + ".txt")));
    if (!docs.length && p.name === "selectors" && p.license === "MPL-2.0") {
      const css = packages.find((x) => x.name === "cssparser" && x.license === "MPL-2.0");
      docs.push(text(join(dirname(css.manifest_path), "LICENSE")));
    }
    if (!docs.length || !docs.some((x) => x.length >= 50) || docs.some((x) => x.includes("\0")))
      throw Error("Kontrollera licens för " + p.name);
    const links = docs.map((doc) => {
      if (!files.has(doc)) files.set(doc, files.size + 1);
      return files.get(doc);
    });
    index.push(
      p.name +
        " " +
        p.version +
        " (" +
        p.license +
        ") [" +
        links.join(", ") +
        "]\nhttps://crates.io/api/v1/crates/" +
        p.name +
        "/" +
        p.version +
        "/download",
    );
  }
  writeFileSync(
    join(out, "THIRD-PARTY.txt"),
    [
      "Seeberg Terminal for Windows | Rust dependencies and build tools",
      "Unmodified source packages are available from the links below. The numbers refer to the notice texts in this file. See NODE-LICENSE.txt, the other license files in this folder, and the individual packages in node_modules for JavaScript, Node.js and fonts.",
      ...index,
      ...[...files].map(([doc, id]) => "[" + id + "]\n" + doc),
    ].join("\n\n") + "\n",
  );
  console.log(index.length, "Rust-paket i THIRD-PARTY.txt");
}
