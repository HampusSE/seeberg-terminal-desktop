// Every trade uses the same position. Values are whole SEK per trade, except
// for the return per share (the controls use half-percentage-point increments).
const order = [0, 3, 5, 1, 8, 2, 6, 9, 4, 7];
export function example(wins: number, upside: number, downside: number, fee: number) {
  if (
    !Number.isInteger(wins) ||
    wins < 0 ||
    wins > 10 ||
    ![upside, downside].every((v) => Number.isInteger(v * 2) && v >= 0.5 && v <= 6) ||
    !Number.isInteger(fee) ||
    fee < 0 ||
    fee > 25
  )
    throw Error("Ogiltigt räkneexempel");
  const gain = upside * 100;
  const loss = downside * 100;
  const fees = 2 * fee * order.length;
  const levels = [0];
  const trades = order.map((rank) => {
    const value = (rank < wins ? gain : -loss) - fee * 2;
    levels.push(levels.at(-1)! + value);
    return value;
  });
  const required = Math.ceil((10 * loss + fees) / (gain + loss));
  return { levels, trades, fees, required, net: levels.at(-1)! };
}
