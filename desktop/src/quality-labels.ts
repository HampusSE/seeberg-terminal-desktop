import { time } from "./data";
export const reasons = {
  noFirst: "Första avslutet saknas",
  lateFirst: "Första avslutet kom sent",
  noSecond: "Andra avslutet saknas",
  lateSecond: "Andra avslutet kom sent",
  noControl: "Jämförelsegrupp saknas",
};
export type Missing = keyof typeof reasons;
export type Reason = Missing | "ok" | "pending";
export type Detail = {
  reason: Reason;
  first: number | null;
  second: number | null;
  firstSeen: number | null;
  secondSeen: number | null;
};
export const clock = (t: number | null) => (t == null ? "–" : time(t, true));
export const elapsed = (ms: number | null) => {
  if (ms == null) return "–";
  const s = Math.round(ms / 1000);
  return s < 60 ? s + " s" : Math.floor(s / 60) + " min " + String(s % 60).padStart(2, "0") + " s";
};
export const explain = (d: Detail, start: number) => {
  switch (d.reason) {
    case "ok":
      return "Mätbar";
    case "pending":
      return "Väntar";
    case "lateFirst":
      return "Första efter " + Math.ceil(((d.first ?? start) - start) / 1000) + " s";
    case "lateSecond":
      return "Andra efter " + Math.ceil(((d.second ?? start) - (d.first ?? start)) / 1000) + " s";
    default:
      return reasons[d.reason];
  }
};
