// Identical calculations for the interactive preview and the locked local case.
const n = Number.isFinite;
const positive = (x) => n(x) && x > 0;
const ratio = (a, b) => (n(a) && positive(b) && n(a / b) ? a / b : null);

export const initialScenario = {
  years: 5,
  required: 8,
  growth: [-3, 4, 9],
  multiple: [10, 15, 20],
};

export function outline(row) {
  const f = row.fund ?? {};
  const conversion = ratio(f.cash, f.earnings);
  const multiple = ratio(row.price, f.eps);
  const coherent =
    row.currency === "SEK" &&
    positive(row.price) &&
    positive(row.pe) &&
    positive(multiple) &&
    multiple < 1000 &&
    Math.abs(row.pe / multiple - 1) <= 0.05;
  const checks = [
    ["Kapitalavkastning minst 10 %", n(f.roce) ? f.roce >= 10 : null],
    [
      "Positiv vinst och rörelsekassaflöde minst i nivå med vinsten",
      n(f.earnings) && n(f.cash) ? f.earnings > 0 && conversion >= 1 : null,
    ],
    [
      "Nettoskuld/EBITDA mellan 0 och 2,5",
      // A negative ratio can also reflect negative earnings. Do not guess its cause.
      n(f.debt) && f.debt >= 0 ? f.debt <= 2.5 : null,
    ],
    ["Positiv vinstmarginal", n(f.margin) ? f.margin > 0 : null],
  ];
  const coverage = checks.filter(([, ok]) => ok != null).length;
  return {
    conversion,
    coherent,
    multiple,
    checks,
    coverage,
    passed: checks.filter(([, ok]) => ok === true).length,
  };
}

export function scenarios(row, plan) {
  if (
    !outline(row).coherent ||
    ![3, 5, 10].includes(plan.years) ||
    !n(plan.required) ||
    plan.required < 0 ||
    plan.required > 50 ||
    ![plan.growth, plan.multiple].every(
      (t, i) =>
        Array.isArray(t) &&
        t.length === 3 &&
        t.every(
          (v, k) => n(v) && v >= (i ? 1 : -50) && v <= (i ? 100 : 50) && (!k || v >= t[k - 1]),
        ),
    )
  )
    return null;
  const {
    price,
    fund: { eps },
  } = row;
  const discount = (1 + plan.required / 100) ** plan.years;
  const rows = plan.growth.map((growth, i) => {
    const multiple = plan.multiple[i];
    const terminal = eps * (1 + growth / 100) ** plan.years * multiple;
    const value = terminal / discount;
    const implied = 100 * (((price * discount) / (eps * multiple)) ** (1 / plan.years) - 1);
    const annual = 100 * ((terminal / price) ** (1 / plan.years) - 1);
    return { growth, multiple, value, terminal, annual, implied, gap: 100 * (value / price - 1) };
  });
  return rows.every((x) => Object.values(x).every(n)) ? rows : null;
}
