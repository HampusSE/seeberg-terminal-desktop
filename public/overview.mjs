import { mid, getStock, step } from "./market.mjs";
const label = (epoch) =>
  new Date(epoch * step).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
// Räkna om dagens antal mot tidigare demopriser, utan att låtsas ha historiska innehav.
export function projection(p, t, span) {
  const positions = p.rows.map((r) => [getStock(r.id), r.qty]);
  return Array.from({ length: 193 }, (_, i) => {
    const time = t - Math.round((span * (192 - i)) / 192);
    return { time, sum: positions.reduce((total, [s, qty]) => total + mid(s, time) * qty, p.cash) };
  });
}
export function lineGraph(canvas, data, kr) {
  const rect = canvas.getBoundingClientRect(),
    width = rect.width,
    height = rect.height,
    r = devicePixelRatio;
  if (width < 100 || height < 100) return;
  const ctx = canvas.getContext("2d");
  const dark = document.documentElement.dataset.mode === "dark";
  const color = dark ? "#90b8ff" : "#315ecf",
    text = dark ? "#aec0d2" : "#647388",
    stroke = dark ? "#303b4a" : "#e5e9f1",
    surface = dark ? "#171d25" : "#ffffff";
  const values = data.map((x) => x.sum),
    hi = Math.max(...values),
    lo = Math.min(...values);
  const axis = width >= 480 && hi !== lo ? 72 : 0;
  const plotWidth = width - 12 - axis;
  const x = (i) => 2 + (plotWidth * i) / (values.length - 1);
  const y = (i) => 18 + (height - 62) * (hi === lo ? 0.5 : (hi - values[i]) / (hi - lo));
  canvas.width = width * r;
  canvas.height = height * r;
  ctx.scale(r, r);
  function paint(mouse) {
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = 1;
    ctx.font = "11px Inter, sans-serif";
    for (let i = 0; i < 4; i++) {
      const pos = 18 + Math.round(((height - 62) * i) / 3) + 0.5;
      if (axis) {
        ctx.textAlign = "right";
        ctx.fillStyle = text;
        ctx.fillText(kr(Math.round(hi - ((hi - lo) * i) / 3)).replace(" kr", ""), width - 1, pos + 4);
      }
      ctx.beginPath();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = stroke;
      ctx.moveTo(1, pos);
      ctx.lineTo(width - axis, pos);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (let i = 0; i <= 192; i += width < 460 ? 48 : 32) {
      ctx.textAlign = i === 0 ? "left" : i === 192 ? "right" : "center";
      ctx.fillStyle = text;
      ctx.fillText(label(data[i].time), x(i), height - 4);
    }
    ctx.beginPath();
    ctx.moveTo(x(0), y(0));
    for (let i = 1; i < values.length; i++) ctx.lineTo(x(i), y(i));
    ctx.lineJoin = "round";
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.lineTo(x(192), height - 26);
    ctx.lineTo(x(0), height - 26);
    ctx.closePath();
    const fill = ctx.createLinearGradient(0, 0, 0, height - 24);
    fill.addColorStop(0, color + "36");
    fill.addColorStop(1, color + "00");
    ctx.fillStyle = fill;
    ctx.fill();
    let i =
      mouse == null ? 192 : Math.min(192, Math.max(0, Math.round(((mouse - 2) / plotWidth) * 192)));
    current = i;
    canvas.setAttribute("aria-valuenow", String(i));
    canvas.setAttribute("aria-valuetext", label(data[i].time) + ", " + kr(values[i]));
    if (mouse != null) {
      ctx.strokeStyle = text;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x(i), 8);
      ctx.lineTo(x(i), height - 26);
      ctx.stroke();
      const message = label(data[i].time) + "   " + kr(values[i]);
      ctx.font = "12px Inter, sans-serif";
      const size = ctx.measureText(message).width + 18,
        left = Math.min(width - size, Math.max(0, x(i) - size / 2)),
        top = y(i) < 58 ? y(i) + 16 : y(i) - 44;
      ctx.fillStyle = dark ? "#dae7ff" : "#17263d";
      ctx.fillRect(left, top, size, 28);
      ctx.fillStyle = surface;
      ctx.textAlign = "left";
      ctx.fillText(message, left + 9, top + 18);
    }
    for (const [rad, c] of [
      [9, color + "22"],
      [5, surface],
      [3.6, color],
    ]) {
      ctx.beginPath();
      ctx.fillStyle = c;
      ctx.arc(x(i), y(i), rad, 0, 7);
      ctx.fill();
    }
  }
  let current = 192;
  paint();
  canvas.onkeydown = (e) => {
    const amount = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowDown: -1,
      ArrowUp: 1,
      PageDown: -16,
      PageUp: 16,
      Home: -192,
      End: 192,
    }[e.key];
    if (typeof amount !== "number") return;
    e.preventDefault();
    paint(x(Math.max(0, Math.min(192, current + amount))));
  };
  canvas.onblur = () => paint();
  canvas.onpointermove = (e) => paint(e.clientX - canvas.getBoundingClientRect().left);
  canvas.onpointerleave = () => {
    if (document.activeElement !== canvas) paint();
  };
}
