import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  ChartNoAxesCombined,
  RotateCcw,
  LineChart,
  FlaskConical,
  ChevronRight,
} from "lucide-react";
import { example } from "./example";
import "./walkthrough.css";

const format = new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 1 });
const signed = (n: number) => (n > 0 ? "+" : "") + format.format(n);
const tone = (n: number) => (n > 0 ? "gain" : n < 0 ? "loss" : "");
function Curve({ levels }: { levels: number[] }) {
  const peak = Math.max(100, ...levels);
  const low = Math.min(-100, ...levels);
  const tick = Math.ceil((peak - low) / 400) * 100;
  const max = Math.ceil(peak / tick) * tick,
    min = Math.floor(low / tick) * tick;
  const y = (v: number) => 16 + (168 * (max - v)) / (max - min);
  const x = (index: number) => 52 + index * 56;
  const net = levels.at(-1)!;
  const path = levels.map((v, i) => (i ? "L" : "M") + x(i) + " " + y(v)).join(" ");
  const ticks = Array.from({ length: 1 + (max - min) / tick }, (_, i) => max - i * tick);
  return (
    <svg
      viewBox="0 0 628 221"
      className={"ex-chart " + tone(net)}
      role="img"
      aria-label={
        "Sammanlagt resultat efter varje affär i kronor. " + levels.slice(1).map(signed).join(", ")
      }
    >
      <defs>
        <linearGradient id="ex-fill" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".15" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      {ticks.map((v) => (
        <g key={v}>
          <text x="41" y={y(v) + 4} textAnchor="end">
            {format.format(v)}
          </text>
          <path
            d={"M52 " + y(v) + " H612"}
            stroke={v ? "var(--line)" : "var(--dim)"}
            strokeDasharray={v ? undefined : "4 4"}
          />
        </g>
      ))}
      <path d={path + " V184 H52 Z"} fill="url(#ex-fill)" />
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      {levels.map((v, i) => (
        <g key={i}>
          <circle
            cx={x(i)}
            cy={y(v)}
            r={i === 10 ? 5 : 3.5}
            stroke="currentColor"
            strokeWidth="2"
            fill={i === 10 ? "currentColor" : "var(--panel)"}
          />
          <text x={x(i)} y="209" textAnchor="middle">
            {i || "Start"}
          </text>
        </g>
      ))}
    </svg>
  );
}

function Control({
  label,
  value,
  set,
  max,
  min = 0,
  step = 1,
  unit,
}: {
  label: string;
  value: number;
  set: (v: number) => void;
  max: number;
  min?: number;
  step?: number;
  unit: string;
}) {
  const display = format.format(value) + unit;
  return (
    <label className="ex-control">
      <span>
        {label}
        <b>{display}</b>
      </span>
      <input
        type="range"
        style={{ backgroundSize: ((value - min) / (max - min)) * 100 + "% 4px" }}
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={display}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
    </label>
  );
}

export default function Walkthrough({
  enter,
  start,
  simulate,
  lab,
  running,
  online,
}: {
  enter: () => void;
  start: () => void;
  simulate: () => void;
  lab: () => void;
  running: boolean;
  online?: boolean;
}) {
  const [wins, setWins] = useState(6),
    [up, setUp] = useState(2),
    [down, setDown] = useState(4),
    [fee, setFee] = useState(0);
  const model = example(wins, up, down, fee);
  return (
    <main className="lesson">
      <div className="ex-inner">
        <div className="ex-header">
          <div>
            <small>
              Min dag <span>/</span> Räkneexempel
            </small>
            <h1>Hur många vinster räcker?</h1>
            <p>
              Du köper 100 aktier för 100 kr styck i varje affär. Ändra villkoren och se när du går
              jämnt upp.
            </p>
          </div>
          <button className="outline" onClick={enter}>
            Till Min dag <ArrowRight />
          </button>
        </div>
        {online === false && (
          <p role="alert">
            Den lokala tjänsten kunde inte starta. Kontrollera att port 4371 är ledig och starta om
            appen. Räkneexemplet fungerar ändå.
          </p>
        )}
        <div className="ex-split">
          <section className="ex-figure">
            <div className="ex-overview">
              <div>
                <small>Resultat efter 10 affärer</small>
                <strong aria-live="polite" className={tone(model.net)}>
                  {signed(model.net)} kr
                </strong>
              </div>
              <div>
                <small>Minst för att undvika förlust</small>
                <b>
                  {model.required} av 10 <span>uppgångar</span>
                </b>
              </div>
            </div>
            <Curve levels={model.levels} />
            <div className="ex-tape">
              {model.trades.map((v, i) => (
                <div
                  key={i}
                  className={tone(v)}
                  title={"Affär " + (i + 1) + " · " + signed(v) + " kr"}
                >
                  {v > 0 ? <ArrowUpRight /> : v < 0 ? <ArrowDownRight /> : null}
                  {signed(v)}
                </div>
              ))}
            </div>
            <div className="ex-caption">
              Resultat per affär i kronor efter courtage. Samma insats varje gång.
            </div>
          </section>
          <section className="ex-settings">
            <div>
              <h2>Villkor</h2>
              <button
                onClick={() => {
                  setWins(6);
                  setUp(2);
                  setDown(4);
                  setFee(0);
                }}
              >
                <RotateCcw /> Återställ
              </button>
            </div>
            <Control label="Antal uppgångar" value={wins} set={setWins} max={10} unit=" av 10" />
            <Control
              label="Uppgång per affär"
              value={up}
              set={setUp}
              min={0.5}
              max={6}
              step={0.5}
              unit=" %"
            />
            <Control
              label="Nedgång per affär"
              value={down}
              set={setDown}
              min={0.5}
              max={6}
              step={0.5}
              unit=" %"
            />
            <Control label="Courtage per order" value={fee} set={setFee} max={25} unit=" kr" />
            <p>
              Totalt courtage <b>{model.fees} kr</b>
            </p>
          </section>
        </div>
        <div className="ex-actions">
          <button disabled={!online} aria-label="Öppna simulatorn" onClick={simulate}>
            <ChartNoAxesCombined />
            <span>
              <b>Öppna simulatorn</b>
              <small>Öva med fiktiva pengar</small>
            </span>
            <ChevronRight />
          </button>
          <button disabled={!online} aria-label="Strategilaboratoriet" onClick={lab}>
            <FlaskConical />
            <span>
              <b>Strategilaboratoriet</b>
              <small>Jämför 10 000 regler</small>
            </span>
            <ChevronRight />
          </button>
          <button
            aria-label={running ? "Till marknaden" : "Starta marknadsflödet"}
            disabled={!online}
            onClick={start}
          >
            <LineChart />
            <span>
              <b>{running ? "Till marknaden" : "Starta marknadsflödet"}</b>
              <small>Stockholmsbörsen och nyheter</small>
            </span>
            <ChevronRight />
          </button>
        </div>
        <p className="ex-fine">
          Fiktivt exempel med fasta köp- och säljpriser. Spread, skatt och prisglidning ingår inte.
        </p>
      </div>
    </main>
  );
}
