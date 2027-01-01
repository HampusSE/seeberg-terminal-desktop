import { useState, useRef, useEffect, useMemo } from "react";
import { date, label, num, pct, performance, ranges, tone, type Market, type Stock } from "./data";
import { Check, Maximize2, Minimize2 } from "lucide-react";
const shape = (values: number[], x: (i: number) => number, y: (v: number) => number) =>
  values.map((v, i) => (i ? "L" : "M") + x(i).toFixed(2) + " " + y(v).toFixed(2)).join("");
export function Spark({ values }: { values: number[] }) {
  const last = values.length - 1,
    low = Math.min(...values),
    span = Math.max(...values) - low || 1;
  const path = shape(
    values,
    (i) => (i / last) * 68,
    (v) => 22 - (20 * (v - low)) / span,
  );
  return (
    <svg
      viewBox="0 0 68 24"
      preserveAspectRatio="none"
      className={"spark " + tone(values[last] - values[0])}
      aria-hidden="true"
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
    </svg>
  );
}
function useSpace() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState([650, 270]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setSize([entry.contentRect.width, entry.contentRect.height]),
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return { ref, size };
}
export function Plot({
  peer,
  reference,
  choose,
  stock,
  market,
  months,
  onPeriod,
  big,
  toggle,
}: {
  stock: Stock;
  peer?: Stock;
  reference: number[];
  choose: (book: string) => void;
  market: Market;
  months: number;
  onPeriod: (n: number) => void;
  big: boolean;
  toggle: () => void;
}) {
  const {
    ref,
    size: [width, height],
  } = useSpace();
  const [compare, setCompare] = useState(true),
    [point, setPoint] = useState<number | null>(null);
  const p = stock.prices!,
    values = useMemo(() => performance(p.values), [p.values]);
  const show = compare && reference.length === values.length;
  const n = values.length,
    last = n - 1,
    w = Math.max(150, width - 65),
    h = Math.max(84, height - 43);
  const all = show ? values.concat(reference) : values;
  const a = Math.min(...all),
    b = Math.max(...all);
  const step = (b - a || 1) / Math.max(3, Math.floor(h / 52));
  const order = 10 ** Math.floor(Math.log10(step));
  const unit = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((v) => v * order >= step) ?? 10) * order;
  const hi = Math.ceil(b / unit) * unit,
    lo = Math.floor(a / unit) * unit;
  const x = (i: number) => (i / last) * w + 2,
    y = (v: number) => 12 + ((hi - v) / (hi - lo || 1)) * h;
  const line = useMemo(() => shape(values, x, y), [values, w, h, lo, hi]),
    comparison = useMemo(
      () => (show ? shape(reference, x, y) : ""),
      [reference, w, h, lo, hi, show, last],
    ),
    idx = Math.max(0, Math.min(last, point ?? last));
  const labels = Math.min(n, Math.max(3, Math.floor(w / (n > 400 ? 88 : 69))));
  return (
    <div className="plot">
      <div className="plot-tools">
        <div className="periods">
          {ranges.map(([k, title]) => (
            <button
              type="button"
              key={k}
              aria-pressed={months === k}
              onClick={() => {
                setPoint(null);
                onPeriod(k);
              }}
            >
              {title}
            </button>
          ))}
        </div>
        <button
          className="expand"
          onClick={toggle}
          title={big ? "Återställ diagram (Esc)" : "Förstora diagram"}
        >
          {big ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div
        className="surface"
        ref={ref}
        tabIndex={0}
        role="slider"
        aria-label="Historisk kurs. Använd piltangenterna."
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={idx}
        aria-valuetext={date(market.dates[idx]) + " " + num(p.values[idx]) + " kr"}
        onPointerMove={(e) =>
          setPoint(
            Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - 2) / w) * last),
          )
        }
        onPointerLeave={() => setPoint(null)}
        onBlur={() => setPoint(null)}
        onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            setPoint(
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? last
                  : Math.max(0, Math.min(last, idx + (e.key === "ArrowLeft" ? -1 : 1))),
            );
          }
        }}
      >
        <svg width="100%" height="100%" aria-hidden="true">
          <defs>
            <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--blue)" stopOpacity=".22" />
              <stop offset="100%" stopColor="var(--blue)" stopOpacity=".008" />
            </linearGradient>
          </defs>
          {Array.from({ length: Math.round((hi - lo) / unit) + 1 }, (_, i) => {
            const v = hi - i * unit;
            return (
              <g key={i}>
                <line
                  x1="2"
                  x2={w + 4}
                  y1={y(v)}
                  y2={y(v)}
                  stroke={Math.abs(v) < 0.00001 ? "var(--dim)" : "var(--grid)"}
                  strokeDasharray={Math.abs(v) < 0.00001 ? "3 5" : "2 3"}
                />
                {Math.abs(y(v) - y(p.change)) > 19 && (
                  <text x={width - 2} y={y(v) + 4} textAnchor="end">
                    {num(Math.abs(v) < 1e-8 ? 0 : v, unit % 1 === 0 ? 0 : unit < 0.1 ? 2 : 1)} %
                  </text>
                )}
              </g>
            );
          })}
          {Array.from({ length: labels }, (_, i) => {
            const j = Math.round((i * last) / (labels - 1));
            return (
              <g key={i}>
                {!!i && (
                  <line
                    x1={x(j)}
                    x2={x(j)}
                    y1={12}
                    y2={h + 12}
                    stroke="var(--grid)"
                    opacity=".55"
                  />
                )}
                <text
                  x={x(j)}
                  y={height - 4}
                  textAnchor={i === 0 ? "start" : i === labels - 1 ? "end" : "middle"}
                >
                  {label(market.dates[j], n)}
                </text>
              </g>
            );
          })}
          <path d={line + " L" + x(last) + " " + (h + 12) + " H2 Z"} fill="url(#wash)" />
          {show && (
            <path
              d={comparison}
              fill="none"
              stroke="var(--gold)"
              strokeWidth="1.5"
              strokeDasharray="5 4"
              strokeLinejoin="round"
            />
          )}
          <path
            d={line}
            fill="none"
            stroke="var(--blue)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle
            cx={x(last)}
            cy={y(p.change)}
            r="4"
            fill="var(--blue)"
            stroke="var(--panel)"
            strokeWidth="1.5"
          />
          <rect
            x={width - 56}
            y={y(p.change) - 10}
            width="56"
            height="20"
            rx="3"
            fill="var(--blue)"
          />
          <text
            x={width - 28}
            y={y(p.change) + 4}
            style={{ fill: "var(--contrast)", fontWeight: 700 }}
            textAnchor="middle"
          >
            {num(p.change, 1)}%
          </text>
          {point !== null && (
            <g>
              <line
                x1={x(idx)}
                x2={x(idx)}
                y1={8}
                y2={h + 13}
                stroke="var(--muted)"
                strokeDasharray="3 3"
              />
              <circle cx={x(idx)} cy={y(values[idx])} r="4" fill="var(--blue)" />
              {show && <circle cx={x(idx)} cy={y(reference[idx])} r="3" fill="var(--gold)" />}
            </g>
          )}
        </svg>
        {point !== null && (
          <div
            className="tooltip"
            style={{
              left: Math.max(0, Math.min(width - 181, x(idx) + (idx > last / 2 ? -188 : 14))),
            }}
          >
            <small>{date(market.dates[idx])}</small>
            <strong>{num(p.values[idx])} kr</strong>
            <span>
              {stock.id} <b>{pct(values[idx])}</b>
            </span>
            {show && (
              <span>
                {peer?.id ?? "Korgen"} <b>{pct(reference[idx])}</b>
              </span>
            )}
          </div>
        )}
      </div>
      <div className="legend">
        <span>
          <i />
          {stock.id} <b>{pct(values[idx])}</b>
        </span>
        {market.rows.some((t) => t !== stock && t.prices) && (
          <div className="compare">
            <button
              aria-pressed={show}
              aria-label="Visa jämförelselinjen"
              disabled={!reference.length}
              onClick={() => setCompare(!compare)}
              title="Visa eller dölj jämförelsen"
            >
              <span className="check">{show && <Check />}</span>
              <i />
            </button>
            <select
              aria-label="Jämför med"
              value={peer?.book ?? ""}
              onChange={(e) => {
                choose(e.target.value);
                setCompare(true);
              }}
              title={peer ? peer.name : "Lika stor vikt per aktie vid periodens början"}
            >
              <option value="" disabled={!market.basket.length}>
                {market.basket.length ? "Korgen" : "Välj bolag"}
              </option>
              {market.rows
                .filter((t) => t !== stock && t.prices)
                .map((t) => (
                  <option key={t.book} value={t.book}>
                    {t.id}
                  </option>
                ))}
            </select>
            {show && <b>{pct(reference[idx])}</b>}
          </div>
        )}
        <small>
          {date(market.dates[0])} – {date(market.dates[last])}
        </small>
      </div>
    </div>
  );
}
