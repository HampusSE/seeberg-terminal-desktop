import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronRight,
  ArrowRight,
  FlaskConical,
} from "lucide-react";
import { date, time, pct, tone, num, type Stock, type Market, type Tool } from "./data";
export function Fundamentals({ stock, open }: { stock: Stock; open: Tool }) {
  const card = stock.card,
    ratios = card?.ratios;
  const percent = (x?: number | null) => (x == null ? "–" : num(x * 100, 1) + " %");
  return (
    <section className="facts panel">
      <div className="minor">
        <h3>Bolagsdata</h3>
        <button title="Visa rapporter i Bevakning" onClick={() => open("reports")}>
          <ArrowRight />
        </button>
      </div>
      {card ? (
        <>
          <div className="quote">
            <small>Senast hämtade kurs</small>
            <span>
              <b>
                {num(card.last)} <small>SEK</small>
              </b>
              <small>
                {card.quoteAt
                  ? date(card.quoteAt, true) + " · " + time(card.quoteAt)
                  : "Tid saknas"}
              </small>
            </span>
          </div>
          <dl>
            {[
              ["P/E", num(ratios?.priceEarningsRatio)],
              ["P/B", num(ratios?.priceBookRatio)],
              ["ROE", percent(ratios?.returnOnEquity)],
              ["ROCE", percent(ratios?.returnOnCapitalEmployed)],
              ["Nettoskuld / EBITDA", num(ratios?.netDebtEbitdaRatio)],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="report">
            <CalendarDays />
            <span>
              Nästa rapport<b>{date(card.event)}</b>
            </span>
          </div>
          <small className="footnote">Avanza MCP · {date(card.at)}</small>
        </>
      ) : (
        <p>Ingen sparad bolagsbild. Öppna Bevakning för att hämta underlag.</p>
      )}
    </section>
  );
}
export function Range({
  stock,
  basket,
  label,
}: {
  stock: Stock;
  basket: number[];
  label?: string;
}) {
  const p = stock.prices!,
    f = (p.last - p.low) / (p.high - p.low || 1);
  return (
    <section className="panel risk">
      <div className="minor">
        <h3>Risk & intervall</h3>
      </div>
      <div className="band">
        <div>
          <b style={{ left: f * 100 + "%" }} />
        </div>
        <span>
          {num(p.low)}
          <small>Stängning, SEK</small>
          {num(p.high)}
        </span>
      </div>
      <dl>
        <div title="Största fall mellan en tidigare topp och en senare stängning">
          <dt>Största nedgång</dt>
          <dd className={tone(p.drawdown)}>{pct(p.drawdown, 1)}</dd>
        </div>
        <div title="Standardavvikelse i dagsavkastning, omräknad med 252 handelsdagar">
          <dt>Årsvolatilitet</dt>
          <dd>{num(p.volatility, 1)} %</dd>
        </div>
        {!!basket.length && (
          <div title="Skillnad mot vald jämförelse, i procentenheter">
            <dt>Mot {label ?? "korgen"}</dt>
            <dd className={tone(p.change - basket.at(-1)!)}>
              {pct(p.change - basket.at(-1)!, 1).replace(" %", " pp")}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
export function Screen({
  market,
  show,
  period,
}: {
  market: Market;
  show: (s: Stock) => void;
  period: string;
}) {
  const [sort, setSort] = useState(2),
    [asc, setAsc] = useState(false);
  const cols = [
    "Bolag",
    "Slutkurs",
    period,
    "Största fall",
    "Volatilitet",
    "P/E",
    "ROE",
    "Rapport",
  ];
  function cells(s: Stock) {
    const p = s.prices,
      c = s.card;
    return [
      s.name,
      p?.last,
      p?.change,
      p?.drawdown,
      p?.volatility,
      c?.ratios?.priceEarningsRatio,
      c?.ratios?.returnOnEquity,
      c?.event,
    ];
  }
  const sorted = market.rows.slice().sort((a, b) => {
    const x = cells(a)[sort],
      y = cells(b)[sort];
    return (
      (x == null || y == null
        ? Number(x == null) - Number(y == null)
        : (asc ? 1 : -1) * (x > y ? 1 : x < y ? -1 : 0)) || a.id.localeCompare(b.id)
    );
  });
  return (
    <>
      <div className="section-title">
        <h2>Jämför bolag</h2>
        <small>Kurser till {date(market.dates.at(-1))} · Nyckeltal från senaste bolagsbild</small>
      </div>
      <table>
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th key={i} aria-sort={sort !== i ? "none" : asc ? "ascending" : "descending"}>
                <button
                  onClick={() => {
                    setSort(i);
                    setAsc(i === sort ? !asc : i === 0 || i === 7);
                  }}
                >
                  {c}
                  {sort === i && (asc ? <ArrowUp /> : <ArrowDown />)}
                </button>
              </th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {sorted.map((s) => {
            const p = s.prices,
              r = s.card?.ratios;
            return (
              <tr key={s.book} onClick={() => show(s)}>
                <td>
                  <button>{s.name}</button>
                  <small>
                    {s.sector} · {s.id}
                  </small>
                </td>
                <td>{num(p?.last)}</td>
                <td className={tone(p?.change)}>{pct(p?.change)}</td>
                <td>{pct(p?.drawdown, 1)}</td>
                <td>{p ? num(p.volatility, 1) + " %" : "–"}</td>
                <td>{num(r?.priceEarningsRatio)}</td>
                <td>{r?.returnOnEquity == null ? "–" : num(r.returnOnEquity * 100, 1) + " %"}</td>
                <td>{date(s.card?.event)}</td>
                <td>
                  <ChevronRight />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
export function Study({ market, open }: { market: Market; open: Tool }) {
  const [check, setCheck] = useState(true),
    [stress, setStress] = useState(false);
  const study = market.study,
    r = study?.runs.filter((x) => x.period.id === (check ? "check" : "development"))[
      stress ? 1 : 0
    ];
  const max = r ? Math.max(1, Math.abs(r.result.pct), Math.abs(r.benchmark.pct)) : 1;
  return (
    <>
      <div className="section-title">
        <h2>Strategier</h2>
        <button className="outline" onClick={() => open("test")}>
          Hela provet <ArrowRight />
        </button>
      </div>
      <div className="study-grid">
        <div className="study">
          <div className="eyebrow">
            <FlaskConical /> Prov 01 · Historisk simulering
          </div>
          {r ? (
            <>
              <h2>{pct(r.result.pct - r.benchmark.pct).replace(" %", " pp")} mot jämförelsen</h2>
              <p>
                {date(r.period.from)} – {date(r.period.to)} · {r.result.orders} order · största fall{" "}
                {num(r.result.drawdown, 1)} %
              </p>
              <div className="periods">
                {["Utveckling", "Kontrollperiod"].map((k, i) => (
                  <button key={k} aria-pressed={check === !!i} onClick={() => setCheck(!!i)}>
                    {k}
                  </button>
                ))}
              </div>
              {[
                [r.result, "Strategi"],
                [r.benchmark, "Jämförelse"],
              ].map(([v, k], i) => {
                const p = typeof v === "string" ? 0 : v.pct;
                return (
                  <div key={i} className="bar">
                    <span>
                      {String(k)}
                      <b>{pct(p)}</b>
                    </span>
                    <i
                      style={{
                        width: (Math.abs(p) / max) * 100 + "%",
                        background: p < 0 ? "var(--red)" : i ? "var(--gold)" : "var(--blue)",
                      }}
                    />
                  </div>
                );
              })}
              <label className="stress">
                <input
                  type="checkbox"
                  checked={stress}
                  onChange={(e) => setStress(e.target.checked)}
                />{" "}
                Dubbla handelskostnader
              </label>
              <p>
                {num(r.c.fee / 100)} kr per order och {r.c.bps} baspunkter.{" "}
                {r.passed ? "Delprovet klarade villkoren." : "Delprovet klarade inte alla villkor."}
              </p>
            </>
          ) : (
            <p>Kör prov 01 i Bevakning för att se utfallet här.</p>
          )}
        </div>
        <div className="study-links">
          <h3>Fortsätt undersöka</h3>
          {[
            ["forward", "Framåttest", "Följ ett låst urval över tid."],
            ["breadth", "Marknadsbredd", "Undersök fler Stockholmsbolag."],
            ["owners", "Insynshandel", "Läs anmälningar hos FI."],
            ["model", "Modellprov", "Granska regler och testperioder."],
            ["live", "Realtidsprov", "Pröva ett simulerat avslut."],
          ].map(([id, name, desc]) => (
            <button key={id} onClick={() => open(id)}>
              <span>
                {name}
                <small>{desc}</small>
              </span>
              <ArrowRight />
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
