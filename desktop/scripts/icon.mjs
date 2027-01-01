import { Resvg } from "@resvg/resvg-js";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const folder = new URL("../../src-tauri/icons/", import.meta.url);
mkdirSync(folder, { recursive: true });
const mark = readFileSync(new URL("../../public/logo.svg", import.meta.url), "utf8");
const svg = mark.replace(
  'viewBox="0 0 32 32">',
  'width="256" height="256" viewBox="-6 -6 44 44"><rect x="-6" y="-6" width="44" height="44" rx="9" fill="#121c2c"/>',
);
const png = new Resvg(svg).render().asPng();
const h = Buffer.alloc(22);
for (const [p, n] of [
  [2, 1],
  [4, 1],
  [10, 1],
  [12, 32],
])
  h.writeUInt16LE(n, p);
h.writeUInt32LE(png.length, 14);
h.writeUInt32LE(22, 18);
writeFileSync(new URL("icon.ico", folder), Buffer.concat([h, png]));
writeFileSync(new URL("icon.png", folder), png);
