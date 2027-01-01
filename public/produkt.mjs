const $ = (s) => document.querySelector(s);
const show = (n) => (n > 0 ? "+" : "") + n.toLocaleString("sv-SE") + " kr";
function update() {
  const change = Number($("#change").value);
  const color = change < 0 ? "#ab3547" : change > 0 ? "#08765d" : "#3e5e81";
  $("#effect").textContent = show(change * 42);
  $("#effect").style.color = color;
  $("#pct").textContent = (change > 0 ? "+" : "") + change.toLocaleString("sv-SE") + " %";
  $("#curve").setAttribute("d", "M2 62 L395 " + (62 - 2.6 * change));
  $("#point").setAttribute("cy", 62 - 2.6 * change);
  $("#point").setAttribute("fill", color);
  $("#curve").setAttribute("stroke", color);
  for (const [id, n] of [
    ["#a", 8],
    ["#b", 4],
    ["#c", 2],
  ])
    $(id).textContent = show(change * 3 * n);
}
$("#change").oninput = update;
update();
