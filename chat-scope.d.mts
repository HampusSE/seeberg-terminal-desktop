export function marketQuestion(value: string): boolean;
export function questionIndex(
  rows: {
    name: string;
    ticker: string;
    companyId?: string | null;
    turnover?: number | null;
    book: string;
  }[],
): (
  question: string,
  focus?: string,
) => { kind: "market" | "compare" | "company" | "free"; books: string[] };
