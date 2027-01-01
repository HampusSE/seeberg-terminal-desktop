import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../public/style.css", import.meta.url), "utf8");
function luminance(c) {
  const [r, g, b] = c
    .match(/[\da-f]{2}/gi)
    .map((v) => parseInt(v, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
for (const [i, block] of [...css.matchAll(/:root[^{]*\{([^}]+)\}/g)].entries())
  test("kontrast i " + (i ? "mörkt" : "ljust") + " läge", () => {
    const c = Object.fromEntries(
      [...block[1].replace(/#fff\b/g, "#ffffff").matchAll(/--([\w-]+):\s*(#[\da-f]{6})/gi)].map((x) => [
        x[1],
        x[2],
      ]),
    );
    function check(a, b, threshold = 4.5) {
      const x = luminance(c[a]),
        y = luminance(c[b]),
        ratio = (0.05 + Math.max(x, y)) / (0.05 + Math.min(x, y));
      assert.ok(ratio >= threshold, a + " på " + b + " har kontrast " + ratio.toFixed(2));
    }
    for (const fg of ["ink", "muted", "accent", "up", "down"])
      for (const bg of ["surface", "soft", "selected"]) check(fg, bg);
    check("action-text", "action");
    check("up", "gain");
    check("down", "loss");
    for (const fg of ["focus", "ma", "chart-up", "chart-down"]) check(fg, "surface", 3);
  });
test("gränssnittet har synligt fokus, rörelsereducering och en namngiven dialog", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /:focus-visible/);
  assert.match(html, /aria-labelledby="modal-heading"/);
});
