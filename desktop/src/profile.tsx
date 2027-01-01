import { useState, useMemo } from "react";
import { Star, RefreshCw, ChartCandlestick, ChartSpline } from "lucide-react";
import { num, pct, time, date, tone, readArticle } from "./data";
import { spans, stamp, positions, type Info, type GoTo } from "./bank";

export function Metric({
  name,
  value,
  mark,
}: {
  name: string;
  value: string;
  mark?: number | null;
}) {
  return (
    <div className="bm">
      <small>{name}</small>
      <strong className={tone(mark)}>{value}</strong>
    </div>
  );
}

function Curve({ v }: { v: Info }) {
  const [cursor, at] = useState<number>(),
    [candle, toggle] = useState(false);
  const bars = v.bars,
    n = bars.length,
    relative = v.type === "FUND";

  const candles = candle && !relative;
  const low = Math.min(...bars.map((b) => (candles ? b.low! : b.close))),
    high = Math.max(...bars.map((b) => (candles ? b.high! : b.close)));
  const dx = 680 / n,
    x = (i: number) => 10 + (i + 0.5) * dx,
    y = (p: number) => (high === low ? 106 : 190 - ((p - low) / (high - low)) * 166);
  const i = Math.min(n - 1, cursor ?? n - 1),
    hit = bars[i];
  const axis = (t: number) =>
    relative || bars.at(-1)!.timestamp - bars[0].timestamp > 86400000 ? date(t, true) : time(t);
  const value = (p: number) => (relative ? pct(p) : num(p));
  const series = useMemo(
    () =>
      n < 2 ? null : (
        <>
          {" "}
          <defs>
            <linearGradient id="bank-curve" x2="0" y2="1">
              <stop stopColor="var(--blue)" stopOpacity=".22" />
              <stop offset="1" stopColor="var(--blue)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((t) => (
            <g key={t}>
              <path
                stroke="var(--line)"
                strokeDasharray="3 4"
                d={"M10 " + (24 + 41.5 * t) + " H690"}
              />
              <text x={772} y={28 + 41.5 * t} textAnchor="end">
                {value(high - (t * (high - low)) / 4)}
              </text>
              <text
                x={10 + 170 * t}
                y={216}
                textAnchor={t === 0 ? "start" : t === 4 ? "end" : "middle"}
              >
                {axis(bars[Math.round(((n - 1) * t) / 4)].timestamp)}
              </text>
            </g>
          ))}
          {candles ? (
            bars.map((b, j) => {
              const c = b.close >= b.open! ? "var(--green)" : "var(--red)";
              return (
                <g key={j} stroke={c}>
                  <path d={"M" + x(j) + " " + y(b.low!) + "V" + y(b.high!)} />
                  <path
                    strokeWidth={Math.max(0.7, Math.min(11, dx * 0.73))}
                    d={
                      "M" +
                      x(j) +
                      " " +
                      y(b.open!) +
                      "V" +
                      (y(b.close) + (b.close === b.open ? 1 : 0))
                    }
                  />
                </g>
              );
            })
          ) : (
            <>
              <polygon
                points={
                  x(0) +
                  ",194 " +
                  bars.map((b, j) => x(j) + "," + y(b.close)).join(" ") +
                  " " +
                  x(n - 1) +
                  ",194"
                }
                fill="url(#bank-curve)"
              />
              <polyline
                stroke="var(--blue)"
                strokeWidth="1.85"
                fill="none"
                points={bars.map((b, j) => x(j) + "," + y(b.close)).join(" ")}
              />
            </>
          )}
        </>
      ),
    [bars, candles, relative],
  );
  if (n < 2) return <p>Ingen bekräftad serie för perioden.</p>;
  return (
    <div className="bcurve">
      <div className="brow">
        <small>
          {axis(hit.timestamp)} · {value(hit.close)}{" "}
          {candles && " · Ö " + num(hit.open) + " H " + num(hit.high) + " L " + num(hit.low)}
        </small>
        <div className="push" />
        {!relative && (
          <>
            <button title="Linje" aria-pressed={!candles} onClick={() => toggle(false)}>
              <ChartSpline />
            </button>
            <button title="Prisljus" aria-pressed={candles} onClick={() => toggle(true)}>
              <ChartCandlestick />
            </button>
          </>
        )}
      </div>
      <svg
        role="slider"
        aria-label="Kursgraf. Bläddra med piltangenterna."
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={i}
        aria-valuetext={stamp(hit.timestamp) + " " + value(hit.close)}
        viewBox="0 0 775 224"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          at(
            Math.min(
              n - 1,
              Math.max(0, Math.floor((((e.clientX - box.left) * 775) / box.width - 10) / dx)),
            ),
          );
        }}
        onPointerLeave={() => at(undefined)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            at(Math.max(0, Math.min(n - 1, i + (e.key === "ArrowLeft" ? -1 : 1))));
          }
        }}
      >
        {series}
        <path d={"M" + x(i) + " 10V196"} stroke="var(--muted)" strokeDasharray="3 3" />
        <circle cx={x(i)} cy={y(hit.close)} r={4} fill="var(--blue)" />
      </svg>
      <small>
        {relative
          ? "Avanza · utveckling i procent, ett år"
          : "Avanza · " + n + " staplar i tidsordning. Tidsluckor tar ingen plats i grafen."}
      </small>
    </div>
  );
}

export function Profile({
  v,
  onLoad,
  toggle,
  star,
  now,
  auto,
  follow,
  open,
}: {
  v: Info;
  onLoad: (span: string) => void;
  toggle: () => void;
  star: boolean;
  now: number;
  auto: boolean;
  follow: (b: boolean) => void;
  open: GoTo;
}) {
  const equity = v.type === "STOCK",
    fund = v.type === "FUND";
  const fresh = (at?: number) => !!at && now >= at && now - at <= 30000;
  const live = v.freshness === "realtime" && fresh(v.at) && now >= v.asOf && now - v.asOf < 90000;
  const dims = [
    ["ONE_WEEK", "1 v"],
    ["ONE_MONTH", "1 mån"],
    ["THREE_MONTHS", "3 mån"],
    ["ONE_YEAR", "1 år"],
  ];
  return (
    <>
      <section className="panel bpanel">
        <div className="brow">
          <h2>{v.name}</h2>
          <small>
            {v.ticker} · {v.exchange ?? positions[v.type]}
          </small>
          <div className="push" />
          <button
            title={star ? "Ta bort från favoriter" : "Lägg till i favoriter"}
            onClick={toggle}
            aria-pressed={star}
          >
            <Star fill={star ? "currentColor" : "none"} />
          </button>
          <button title="Hämta igen" onClick={() => onLoad(v.span ?? "today")}>
            <RefreshCw />
          </button>
        </div>
        {v.access && <small>{v.access === "session" ? "Inloggad kurskälla" : "Publik graf"}</small>}
        <div className="bprice">
          <strong>{num(v.last)}</strong> {v.type === "INDEX" ? "punkter" : v.currency}{" "}
          {v.change != null && <b className={tone(v.change)}>{pct(v.change)}</b>}
        </div>
        <div className="brow">
          <small className={live ? "gain" : ""}>
            {fund
              ? "NAV · " + (v.navDate ?? "datum saknas")
              : (live
                  ? "Verifierad realtid"
                  : v.freshness === "closed"
                    ? "Stängd marknad"
                    : "Ögonblicksbild") +
                " · " +
                stamp(v.at)}{" "}
            · hämtad {time(v.asOf, true)}
          </small>
          <div className="push" />
          {!fund && (v.span ?? "today") === "today" && (
            <label className="bcheck">
              <input type="checkbox" checked={auto} onChange={(e) => follow(e.target.checked)} />
              Följ varje minut
            </label>
          )}
        </div>
        {equity && (
          <div className="brow brange">
            {Object.entries(spans).map(([k, label]) => (
              <button key={k} aria-pressed={v.span === k} onClick={() => onLoad(k)}>
                {label}
              </button>
            ))}
          </div>
        )}
        <Curve v={v} key={v.book + v.span} />
        {equity ? (
          <div className="bmetrics">
            <Metric name="SMA 5" value={num(v.sma5)} />
            <Metric name="SMA 20" value={num(v.sma20)} />
            <Metric name="RSI 14" value={num(v.rsi, 1)} />
            <Metric name="P/E" value={num(v.pe)} />
          </div>
        ) : fund ? (
          <div className="bmetrics">
            <Metric name="Total avgift" value={v.fee != null ? num(v.fee) + " %" : "–"} />
            <Metric name="Risk" value={v.risk ? String(v.risk) + " / 7" : "–"} />
          </div>
        ) : (
          <div className="bmetrics">
            {dims.map(([k, label]) => (
              <Metric key={k} name={label} value={pct(v.changes?.[k])} mark={v.changes?.[k]} />
            ))}
          </div>
        )}
        {v.benchmark && (
          <p>
            {fund ? "Jämförelseindex" : "Utgivare"} · {v.benchmark}
          </p>
        )}
        {v.type === "EXCHANGE_TRADED_FUND" && v.fee != null && <p>Avgift · {num(v.fee)} %</p>}
      </section>
      {equity && (
        <section className="panel bpanel">
          <div className="brow">
            <h2>Orderdjup</h2>
            <small>{v.depth ? stamp(v.depth.at) : "Ingen bekräftad nivå"}</small>
          </div>
          {v.depth?.levels.length ? (
            <>
              <small>
                {live && fresh(v.depth.at) ? "Nyligen observerat" : "Historisk bild av orderboken"}
              </small>
              <table>
                <thead>
                  <tr>
                    <th>Antal</th>
                    <th>Köp</th>
                    <th>Sälj</th>
                    <th>Antal</th>
                  </tr>
                </thead>
                <tbody>
                  {v.depth.levels.map((d, i) => (
                    <tr key={i}>
                      <td>{num(d.buySide?.volume, 0)}</td>
                      <td className="gain">{num(d.buySide?.price)}</td>
                      <td className="loss">{num(d.sellSide?.price)}</td>
                      <td>{num(d.sellSide?.volume, 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p>
              Köp och sälj ·{" "}
              {live && fresh(v.pairAt) ? num(v.bid) + " / " + num(v.ask) : "inga färska sidpriser"}
            </p>
          )}
        </section>
      )}
      {!!v.weights?.length && (
        <section className="panel bpanel">
          <h2>Rapporterade fondinnehav</h2>
          <small>{v.portfolioDate ?? "Datum saknas"} · högst 20 rader</small>
          {v.weights.map((h, i) => (
            <div className="bline" key={i}>
              <span>{h.label}</span>
              <b>{num(h.value)} %</b>
            </div>
          ))}
        </section>
      )}
      {!!v.constituents?.length && (
        <section className="panel bpanel">
          <h2>Indexmedlemmar</h2>
          {v.constituents.map((c, i) => (
            <div key={i} className="bline">
              <button onClick={() => open("STOCK", c.book)}>{c.name}</button>
              <b className={tone(c.change)}>{pct(c.change)}</b>
            </div>
          ))}
        </section>
      )}
      {equity && (
        <section className="panel bpanel">
          <h2>Bolagsrapporter & nyheter</h2>
          {v.reports?.map((r, i) => (
            <details key={i}>
              <summary>
                {r.year} · {r.period}
              </summary>
              <p>{r.text || "Sammanfattning saknas."}</p>
            </details>
          ))}
          {v.newsAt && (
            <small className={v.newsStale ? "warn" : ""}>
              {v.newsStale
                ? "Uppdateringen misslyckades · visar rubriker från"
                : "Rubriker kontrollerade"}{" "}
              {stamp(v.newsAt)}
            </small>
          )}
          {v.news?.map((n, i) => (
            <div className="bnews" key={i}>
              <small>
                {stamp(n.at)} · {n.source}
              </small>
              {n.url ? (
                <button className="story-link" onClick={() => readArticle(n.url!)}>
                  {n.title}
                </button>
              ) : (
                <div>{n.title}</div>
              )}
            </div>
          ))}
          {!v.news?.length && !v.reports?.length && (
            <p>
              {v.span === "today"
                ? "Inga verifierade rubriker i det här svaret."
                : "Välj 1 d för bolagsuppgifter."}
            </p>
          )}
        </section>
      )}
    </>
  );
}
