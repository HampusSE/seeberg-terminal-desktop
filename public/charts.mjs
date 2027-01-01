import { series, step, mid } from "./market.mjs";
const palette = () => {
  const css = getComputedStyle(document.documentElement);
  return [
    "--chart-up",
    "--chart-down",
    "--ma",
    "--muted",
    "--line",
    "--ink",
    "--surface",
    "--up",
    "--down",
  ].map((v) => css.getPropertyValue(v).trim());
};
export function spark(s, t) {
  let pts = Array.from({ length: 36 }, (_, i) => mid(s, t - Math.round(((35 - i) * 480) / 35)));
  let min = Math.min(...pts),
    max = Math.max(...pts);
  let xy = pts.map((v, i) => 2 * i + "," + (23 - (21 * (v - min)) / (max - min || 1))).join(" ");
  let col = pts.at(-1) >= mid(s, t - 480) ? "var(--chart-up)" : "var(--chart-down)";
  return (
    '<svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 70 26"><polygon points="0,26 ' +
    xy +
    ' 70,26" fill="' +
    col +
    '" opacity=".08"/><polyline fill="none" vector-effect="non-scaling-stroke" stroke="' +
    col +
    '" stroke-width="1.5" points="' +
    xy +
    '"/></svg>'
  );
}
export function chart(canvas, s, t, span, line, ma, mouse) {
  if (!canvas) return;
  const [green, red, blue, muted, grid, ink, surface, up, down] = palette();
  const b = canvas.getBoundingClientRect(),
    w = b.width,
    h = b.height,
    dpr = devicePixelRatio;
  if (w < 160 || h < 100) return;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const a = series(s, t, span),
    low = Math.min(...a.map((v) => v.l)),
    high = Math.max(...a.map((v) => v.h)),
    top = Math.max(...a.map((v) => v.v));
  const dx = (w - 71) / a.length,
    x = (i) => 9 + (i + 0.5) * dx,
    y = (v) => 20 + ((h * 0.71 - 30) * (high - v)) / (high - low || 1);
  const path = (pts, c, l = 1, dash = []) => {
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.lineWidth = l;
    ctx.strokeStyle = c;
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const label = (value, x, y, c = muted, align = "left") => {
    ctx.fillStyle = c;
    ctx.font = "11px ui-monospace, Consolas, monospace";
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };
  const money = (n) => (n / 100).toFixed(2).replace(".", ",");
  const time = (n) =>
    new Date(n * step).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
  for (let i = 0; i < 6; i++) {
    const v = Math.round(low + ((high - low) * i) / 5);
    path(
      [
        [5, y(v)],
        [w - 62, y(v)],
      ],
      grid,
    );
    if (Math.abs(y(v) - y(a.at(-1).c)) > 16) label(money(v), w - 54, y(v) + 3);
  }
  for (let i = 4; i < 96; i += Math.max(14, Math.ceil(5000 / w))) {
    path(
      [
        [x(i), 1],
        [x(i), h - 26],
      ],
      grid,
    );
    label(time(a[i].end), x(i), h - 6, undefined, "center");
  }
  for (const [i, v] of a.entries()) {
    const color = v.c >= v.o ? green : red;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.48;
    ctx.fillRect(x(i) - dx * 0.34, h - 25, Math.max(1, dx * 0.68), (-h * 0.146 * v.v) / top);
    ctx.globalAlpha = 1;
    if (!line) {
      path(
        [
          [x(i), y(v.l)],
          [x(i), y(v.h)],
        ],
        color,
      );
      ctx.fillRect(
        x(i) - dx * 0.33,
        Math.min(y(v.c), y(v.o)),
        Math.max(1, dx * 0.66),
        Math.max(1, Math.abs(y(v.c) - y(v.o))),
      );
    }
  }
  if (line) {
    path(
      a.map((v, i) => [x(i), y(v.c)]),
      green,
      2,
    );
    ctx.lineTo(x(95), h * 0.74);
    ctx.lineTo(x(0), h * 0.74);
    ctx.closePath();
    const gr = ctx.createLinearGradient(0, 0, 0, h * 0.74);
    gr.addColorStop(0, "#31d9ae44");
    gr.addColorStop(1, "#31d9ae00");
    ctx.fillStyle = gr;
    ctx.fill();
  }
  if (ma)
    path(
      a
        .slice(11)
        .map((_, i) => [x(i + 11), y(a.slice(i, i + 12).reduce((sum, p) => sum + p.c, 0) / 12)]),
      blue,
      1.5,
    );
  const last = a.at(-1).c,
    col = last >= a[0].o ? up : down;
  path(
    [
      [4, y(last)],
      [w - 62, y(last)],
    ],
    col,
    1,
    [3, 4],
  );
  ctx.fillStyle = col;
  ctx.fillRect(w - 61, y(last) - 10, 60, 20);
  label(money(last), w - 31, y(last) + 4, surface, "center");
  let v = a.at(-1);
  if (mouse != null) {
    const i = Math.max(0, Math.min(95, Math.floor((mouse - b.left - 9) / dx)));
    v = a[i];
    path(
      [
        [x(i), 4],
        [x(i), h - 24],
      ],
      "#8daac8",
      1,
      [4, 3],
    );
    path(
      [
        [4, y(v.c)],
        [w - 61, y(v.c)],
      ],
      "#8daac8",
      1,
      [4, 3],
    );
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(x(i), y(v.c), 3.7, 0, 7);
    ctx.fill();
  }
  document.querySelector("#ohlc").textContent =
    time(v.end) +
    "   Ö " +
    money(v.o) +
    "   H " +
    money(v.h) +
    "   L " +
    money(v.l) +
    "   S " +
    money(v.c) +
    "   Vol " +
    v.v.toLocaleString("sv-SE");
}
