declare module "*valuation.mjs" {
  export type Scenario = { years: number; required: number; growth: number[]; multiple: number[] };
  export type Value = {
    growth: number;
    multiple: number;
    value: number;
    terminal: number;
    annual: number;
    implied: number;
    gap: number;
  };
  export const initialScenario: Scenario;
  export function outline(row: import("./stockholm").Security): {
    coverage: number;
    passed: number;
    coherent: boolean;
    multiple: number | null;
    conversion: number | null;
    checks: [string, boolean | null][];
  };
  export function scenarios(row: import("./stockholm").Security, plan: Scenario): Value[] | null;
}
