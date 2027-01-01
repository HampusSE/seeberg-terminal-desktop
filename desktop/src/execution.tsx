import "./execution.css";
export type Costs = { feeMode: "base" | "zero"; wait: number; slip: number };
export const standard: Costs = { feeMode: "base", wait: 0, slip: 0 };
export function assumptions(c: Partial<Costs>) {
  return [
    c.feeMode === "zero" ? "0 kr courtage (antagande)" : "0,10 % courtage, minst 1 kr",
    (c.slip || 0) + " punkter prisglidning per sida",
    c.wait ? "minst " + c.wait + " s väntan" : "ingen extra väntan",
  ].join(" · ");
}
export function CostControls({ value, change }: { value: Costs; change: (v: Costs) => void }) {
  return (
    <div className="cost-inputs">
      <label>
        Courtage per affär
        <select
          value={value.feeMode}
          onChange={(e) => change({ ...value, feeMode: e.target.value as Costs["feeMode"] })}
        >
          <option value="base">0,10 % · minst 1 kr</option>
          <option value="zero">0 kr · eget antagande</option>
        </select>
      </label>
      <label>
        Prisglidning per sida
        <select value={value.slip} onChange={(e) => change({ ...value, slip: +e.target.value })}>
          {[0, 5, 15, 50].map((n) => (
            <option key={n} value={n}>
              {(n / 100).toLocaleString("sv-SE")} %
            </option>
          ))}
        </select>
      </label>
      <label>
        Extra väntan
        <select value={value.wait} onChange={(e) => change({ ...value, wait: +e.target.value })}>
          <option value="0">Ingen</option>
          {[5, 30, 60].map((n) => (
            <option key={n} value={n}>
              Minst {n} s
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
