import { Head, budget } from "./insights";
import { num, time, tone } from "./data";
import { assumptions, type Costs } from "./execution";
export type LedgerSummary = Costs & {
  id: "selected" | "fee" | "slip" | "wait";
  signals: number;
  buys: number;
  closed: number;
  old: number;
  pending: boolean;
  open: boolean;
  stopped: boolean;
  fees: number;
  slippage: number;
  realized: number;
  unrealized: number | null;
  net: number;
  cash: number;
  drawdown: number;
  firstDifference: number | null;
};
function variant(s: LedgerSummary) {
  switch (s.id) {
    case "fee":
      return s.feeMode === "zero" ? "Utan courtage" : "Med standardcourtage";
    case "slip":
      return s.slip ? "Prisglidning " + s.slip + " bp per sida" : "Utan prisglidning";
    case "wait":
      return s.wait ? "Minst " + s.wait + " s väntan" : "Utan extra väntan";
    default:
      return "Dina val";
  }
}
export function ReplaySummary({
  rows,
  jump,
}: {
  rows: LedgerSummary[];
  jump: (at: number) => void;
}) {
  const base = rows[0];
  if (!base) return null;
  return (
    <section className="i-card i-paper-summary">
      <Head title={rows.length > 1 ? "Vad ändrade resultatet?" : "Resultat i stresstestet"}>
        <small>{num(base.signals, 0)} signaler · övning</small>
      </Head>
      <div className="i-scroll">
        <table aria-label="Övningskassor vid dagens slut">
          <thead>
            <tr>
              <th>Antagande</th>
              <th>Köp / sälj</th>
              <th>Courtage</th>
              <th>Glidning</th>
              <th>Realiserat</th>
              <th>Öppet</th>
              <th>Största fall</th>
              <th>Första skillnad</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td title={assumptions(r)}>
                  {variant(r)}
                  {r.stopped && <small> · stopp</small>}
                  {r.pending && <small> · köp väntar</small>}
                </td>
                <td>
                  {r.buys} / {r.closed}
                </td>
                <td>{budget(r.fees)}</td>
                <td>{budget(r.slippage)}</td>
                <td className={r.closed ? tone(r.realized) : ""}>
                  {r.closed ? budget(r.realized) : "–"}
                </td>
                <td>{r.open ? budget(r.unrealized) : "–"}</td>
                <td>{r.buys ? budget(r.drawdown) : "–"}</td>
                <td>
                  {r.firstDifference ? (
                    <button
                      className="i-name"
                      aria-label={"Granska första skillnad · " + variant(r)}
                      onClick={() => jump(r.firstDifference!)}
                    >
                      {time(r.firstDifference, true)}
                    </button>
                  ) : r.id === "selected" ? (
                    "Referens"
                  ) : (
                    "Ingen"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="i-foot">
        <p>
          {!base.buys
            ? "Din kassa gjorde inga köp."
            : base.old
              ? "Vid " +
                base.old +
                " av " +
                base.buys +
                " köp visade listan inget avslut efter köpsignalen."
              : "Vid varje köp syntes ett avslut efter köpsignalen."}{" "}
          Budens tid och tillgänglig volym är okända.
        </p>
        {rows.length > 1 && (
          <p>
            Varje rad ändrar ett villkor från dina val. Välj en tid för att gå till första
            skillnaden i din återspelning.
          </p>
        )}
      </div>
      <details className="i-guide">
        <summary>Så räknas pengarna</summary>
        <p>
          {assumptions(base)}. Standardcourtaget är ett räkneexempel. Varje kassa gör en egen
          beräkning av antal hela aktier och när en position kan stängas. Det kan ge olika affärer
          trots samma signaler.
        </p>
        <p>
          Realiserat visar bara avslutade affärer. Öppet är den preliminära värdeförändringen i en
          kvarvarande position, inklusive antagen säljkostnad. Skillnaden mellan köp- och säljkurs
          samt prisglidning och courtage är redan medräknade.
        </p>
        <p>
          Största fall visar hur många kronor kassans värde inklusive öppna positioner som mest föll
          från en tidigare topp. En inaktuell värdering kan dölja en större rörelse.
        </p>
      </details>
    </section>
  );
}
