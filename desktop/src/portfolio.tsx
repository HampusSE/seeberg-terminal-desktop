import { useEffect, useState } from "react";
import { assumptions, CostControls, standard, type Costs } from "./execution";
import { LockKeyhole, ArrowUpRight, ShieldCheck, Sparkles } from "lucide-react";
import { Review, type Preview, type Status } from "./review";
import { call, tone, num, time, type Go } from "./data";
import {
  read,
  kr,
  stamp,
  positions,
  typesafe,
  type Portfolio,
  type GoTo,
  type Ticket,
  type Info,
  type Session,
  type JobPlan,
  type Job,
  type Capacity,
  type Scan,
} from "./bank";
import { Metric } from "./profile";
export function PortfolioView({
  p,
  open,
  transactions,
}: {
  p: Portfolio;
  open: GoTo;
  transactions: boolean;
}) {
  const [account, pick] = useState(""),
    [query, filter] = useState("");
  const scope = (a: { account: string }) => !account || a.account === account;
  const accounts = p.accounts.filter(scope),
    rows = p.positions.filter(scope);
  const sum = (key: "cashSek" | "holdingsSek" | "totalSek") =>
    accounts.reduce((v, a) => v + Math.round(a[key] * 100), 0) / 100;
  const total = sum("holdingsSek");
  const matches = (s: string) =>
    s.toLocaleLowerCase("sv").includes(query.trim().toLocaleLowerCase("sv"));
  const periods: Record<string, string> = {
    ONE_WEEK: "1 v",
    ONE_MONTH: "1 mån",
    THREE_MONTHS: "3 mån",
    THIS_YEAR: "I år",
    ONE_YEAR: "1 år",
    THREE_YEARS: "3 år",
    ALL_TIME: "Sedan start",
  };
  return (
    <section className="panel bpanel">
      <div className="brow">
        <h2>{transactions ? "Transaktioner" : "Mina innehav"}</h2>
        <div className="push" />
        <select aria-label="Konto" value={account} onChange={(e) => pick(e.target.value)}>
          <option value="">Alla valda konton</option>
          {p.accounts.map((a) => (
            <option value={a.account} key={a.account}>
              {a.account}
              {a.name || a.kind ? " · " + (a.name || a.kind) : ""}
            </option>
          ))}
        </select>
      </div>
      <small>Portföljbild · {stamp(p.observed)} · SEK</small>
      {!transactions && (
        <>
          <div className="bprice">
            <strong>{num(sum("totalSek"))}</strong> kr
          </div>
          <div className="bmetrics">
            <Metric name="Värdepapper" value={kr(total)} />
            <Metric name="Kontanter" value={kr(sum("cashSek"))} />
            <Metric name="Innehav" value={String(rows.length)} />
          </div>
          {accounts.map((a) => (
            <details key={a.account}>
              <summary>
                {a.account}
                {a.name || a.kind ? " · " + (a.name || a.kind) : ""} · {kr(a.totalSek)} · {a.count}{" "}
                innehav
              </summary>
              {a.bankId && (
                <p>
                  {a.kind} · Avanzas konto-id <b>{a.bankId}</b>
                </p>
              )}
              <p>
                Köputrymme utan kredit {kr(a.availableWithoutCreditSek)} · Bankens kontovärde{" "}
                {kr(a.bankValueSek)}
              </p>
              {p.performance
                .filter((t) => t.account === a.account)
                .map((t) => (
                  <div className="bline" key={t.period}>
                    <span>{periods[t.period] ?? t.period}</span>
                    <b className={tone(t.sek)}>{kr(t.sek)}</b>
                  </div>
                ))}
            </details>
          ))}
          <small>
            Summan är kontanter plus värdepapper och kan avvika från bankens kontovärde.
          </small>
        </>
      )}
      <input
        type="search"
        aria-label="Filtrera rader"
        placeholder="Filtrera på namn eller typ"
        value={query}
        onChange={(e) => filter(e.target.value)}
      />
      {transactions ? (
        !p.history ? (
          <p>Historik valdes inte vid anslutning.</p>
        ) : !p.transactions ? (
          <p>Avanza kunde inte bekräfta historiken. Antalet transaktioner är okänt.</p>
        ) : (
          <>
            <p>
              En sida från Avanza · {p.transactions.filter(scope).length} rader före filtrering.
              Historiken kan vara ofullständig.
            </p>
            <div className="bscroll">
              <table>
                <thead>
                  <tr>
                    <th>Dag</th>
                    <th>Konto</th>
                    <th>Typ</th>
                    <th>Instrument</th>
                    <th>Antal</th>
                    <th>Belopp</th>
                    <th>Avgift</th>
                  </tr>
                </thead>
                <tbody>
                  {p.transactions
                    .filter(scope)
                    .filter((t) => matches((t.name ?? "") + " " + t.type))
                    .map((t) => (
                      <tr key={t.id}>
                        <td>{t.date}</td>
                        <td>{t.account}</td>
                        <td>
                          {(
                            {
                              buy: "Köp",
                              sell: "Sälj",
                              dividend: "Utdelning",
                              deposit: "Insättning",
                              withdrawal: "Uttag",
                            } as Record<string, string>
                          )[t.type] ?? t.type}
                        </td>
                        <td>{t.name ?? "–"}</td>
                        <td>{num(t.quantity)}</td>
                        <td>{kr(t.amount)}</td>
                        <td>{kr(t.fee)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : (
        <>
          <div className="bscroll">
            <table>
              <thead>
                <tr>
                  <th>Namn</th>
                  <th>Konto</th>
                  <th>Antal</th>
                  <th>GAV</th>
                  <th>Värde</th>
                  <th>Orealiserat</th>
                  <th>Vikt</th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .filter((h) => matches(h.name + " " + h.type))
                  .sort((a, b) => b.valueSek - a.valueSek || a.id.localeCompare(b.id))
                  .map((h) => (
                    <tr key={h.id}>
                      <td>
                        {h.book && typesafe(h.type) ? (
                          <button
                            onClick={() => {
                              if (h.book && typesafe(h.type)) open(h.type, h.book);
                            }}
                          >
                            {h.name}
                          </button>
                        ) : (
                          h.name
                        )}
                        <small>{typesafe(h.type) ? positions[h.type] : h.type}</small>
                      </td>
                      <td>{h.account}</td>
                      <td>{h.quantity.toLocaleString("sv-SE", { maximumFractionDigits: 8 })}</td>
                      <td>{num(h.averageCostSek)}</td>
                      <td>{kr(h.valueSek)}</td>
                      <td className={tone(h.unrealizedSek)}>{kr(h.unrealizedSek)}</td>
                      <td>{total > 0 ? num((100 * h.valueSek) / total, 1) + " %" : "–"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {!rows.length && <p>Inga innehav i valt konto.</p>}
          <small>
            Vikten avser värdepapper före textfiltret. Streck betyder att värdet saknas.
          </small>
        </>
      )}
    </section>
  );
}

export function Analyst({ portfolio, go }: { portfolio: boolean; go: Go }) {
  const [ai, set] = useState<Status>(),
    [provider, pick] = useState("copy"),
    [model, choose] = useState(""),
    [question, ask] = useState(""),
    [names, share] = useState(false),
    [preview, view] = useState<Preview>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [answer, respond] = useState("");
  const selected = ai?.choices.find((p) => p.id === provider);
  useEffect(() => {
    call<{ ai: Status }>("state")
      .then((s) => set(s.ai))
      .catch((e) => fail(String(e)));
  }, []);
  async function start() {
    if (!selected) return;
    wait(true);
    fail("");
    try {
      const p = await read<{ text: string; uid?: string }>("prompt", {
        what: portfolio ? "portfolio" : "instrument",
        provider,
        model,
        question,
        names,
      });
      view({
        ...p,
        model,
        question,
        provider: selected,
        id: portfolio ? "Valda konton" : "Instrument",
        book: "",
        preset: "",
      });
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  async function send(key: string) {
    if (!preview?.uid) return;
    view(undefined);
    wait(true);
    fail("");
    try {
      respond((await read<{ answer: string }>("ask", { uid: preview.uid, key })).answer);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel bpanel">
      <h2>
        <Sparkles /> {portfolio ? "Portföljanalys" : "Instrumentanalys"}
      </h2>
      {portfolio && (
        <>
          <p>
            Vikter för alla valda konton, instrumenttyp, bransch och marknad. Summor och antal
            stannar här.
          </p>
          <label className="bcheck">
            <input type="checkbox" checked={names} onChange={(e) => share(e.target.checked)} />
            Ta med namn på innehav
          </label>
        </>
      )}
      <textarea
        placeholder={
          portfolio ? "Vilka risker kan jag ha missat?" : "Vilka uppgifter behöver jag verifiera?"
        }
        aria-label="Fråga till AI"
        rows={3}
        value={question}
        maxLength={800}
        onChange={(e) => ask(e.target.value)}
      />
      <select
        aria-label="AI-tjänst"
        value={provider}
        onChange={(e) => {
          pick(e.target.value);
          choose("");
        }}
      >
        {ai?.choices.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      {selected?.kind === "plan" && !ai?.connected ? (
        <button className="outline" onClick={() => go("analyse")}>
          Anslut via AI-chatten
        </button>
      ) : (
        <>
          {selected?.kind === "plan" ? (
            <select aria-label="Modell" value={model} onChange={(e) => choose(e.target.value)}>
              <option value="">Välj modell</option>
              {ai?.models.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.label}
                </option>
              ))}
            </select>
          ) : (
            selected?.kind !== "copy" && (
              <input
                aria-label="Modell-id"
                placeholder="Modell-id"
                value={model}
                onChange={(e) => choose(e.target.value)}
              />
            )
          )}
          <button className="outline" onClick={start} disabled={busy || !selected}>
            {busy ? "Väntar…" : "Granska AI-underlag"}
          </button>
        </>
      )}
      {error && <p className="warn">{error}</p>}
      {preview && <Review plan={preview} onSend={send} close={() => view(undefined)} />}
      {answer && <p className="banswer">{answer}</p>}
    </section>
  );
}

export function Deal({ v, p, now }: { v: Info; p?: Portfolio; now: number }) {
  const [side, change] = useState("buy"),
    [account, pick] = useState(p?.accounts[0]?.account ?? ""),
    [qty, amount] = useState("1"),
    [price, set] = useState(String(v.last)),
    [fee, cost] = useState("1");
  const [ticket, show] = useState<Ticket>(),
    [busy, wait] = useState(false),
    [message, notify] = useState("");
  const parse = (x: string) => (/^\d+([.,]\d{1,2})?$/.test(x) ? Number(x.replace(",", ".")) : NaN);
  const q = Number(qty),
    limit = parse(price),
    f = parse(fee);
  const owned = p?.positions.find(
    (a) => a.account === account && a.book === v.book && a.type === "STOCK",
  );
  const available = p?.accounts.find((a) => a.account === account)?.availableWithoutCreditSek;
  async function review() {
    wait(true);
    notify("");
    try {
      show(
        await read<Ticket>("preview", {
          book: v.book,
          type: v.type,
          account,
          side,
          quantity: q,
          price: limit,
          fee: f,
        }),
      );
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  async function handoff() {
    if (!ticket || busy) return;
    wait(true);
    show(undefined);
    try {
      await read("handoff", { token: ticket.token });
      notify(
        "Instrumentet är öppet hos Avanza. Ingen order har skickats av terminalen. Kontrollera banken innan du gör något mer.",
      );
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  if (v.type !== "STOCK" || v.exchange !== "XSTO" || v.currency !== "SEK")
    return (
      <section className="panel bpanel">
        <h2>Handel</h2>
        <p>
          Orderförslag i SEK gäller aktier på Stockholmsbörsen.{" "}
          {v.type === "FUND" ? "Fondens andelsvärde kan ändras innan ett fondköp genomförs." : ""}
        </p>
      </section>
    );
  return (
    <section className="panel bpanel">
      <h2>
        <LockKeyhole /> Orderförslag
      </h2>
      {ticket ? (
        <>
          <strong>
            {ticket.side === "buy" ? "Köp" : "Sälj"} {ticket.quantity} {ticket.name} ·{" "}
            {ticket.account}
          </strong>
          <p>
            Limit {kr(ticket.price)} · avgift {kr(ticket.fee)} · netto {kr(ticket.net)}.
          </p>
          <small>
            Senaste avslut {kr(ticket.last)} · {stamp(ticket.asOf)}. Kontobild{" "}
            {stamp(ticket.observed)}.
          </small>
          <p>
            Aktiesidan öppnas i terminalens bankvy. Kontrollera rätt konto, ange ordern och bekräfta
            själv hos Avanza. Dina fält förs inte över.
          </p>
          <button className="primary" disabled={busy || ticket.expires <= now} onClick={handoff}>
            {ticket.expires <= now ? "Förslaget har löpt ut" : "Öppna aktien hos Avanza"}{" "}
            <ArrowUpRight />
          </button>
          <button onClick={() => show(undefined)}>Tillbaka</button>
        </>
      ) : (
        <>
          <div className="bsplit">
            {["buy", "sell"].map((x, i) => (
              <button key={x} aria-pressed={x === side} onClick={() => change(x)}>
                {i === 0 ? "Köp" : "Sälj"}
              </button>
            ))}
          </div>
          {p && (
            <>
              <select
                aria-label="Konto för förslag"
                value={account}
                onChange={(e) => pick(e.target.value)}
              >
                {p.accounts.map((a) => (
                  <option key={a.account}>{a.account}</option>
                ))}
              </select>
              <small>
                {side === "buy"
                  ? "Utan kredit · " + kr(available)
                  : "Antal på kontot · " + (owned?.quantity ?? 0)}
              </small>
            </>
          )}
          <div className="bsplit">
            <label>
              Antal
              <input inputMode="numeric" value={qty} onChange={(e) => amount(e.target.value)} />
            </label>
            <label>
              Limit, kr
              <input inputMode="decimal" value={price} onChange={(e) => set(e.target.value)} />
            </label>
          </div>
          <label>
            Antagen avgift, kr
            <input inputMode="decimal" value={fee} onChange={(e) => cost(e.target.value)} />
          </label>
          <div className="bline">
            <span>Netto</span>
            <strong>
              {Number.isSafeInteger(q) && q > 0 && Number.isFinite(limit + f)
                ? kr((side === "buy" ? -1 : 1) * limit * q - f)
                : "–"}
            </strong>
          </div>
          <button
            disabled={!p || busy || !Number.isSafeInteger(q) || !Number.isFinite(limit + f)}
            className="outline"
            onClick={review}
          >
            Granska förslag
          </button>
          <small>
            {p
              ? "Ingen order skickas av terminalen."
              : "Koppla in ditt konto för att kontrollera förslaget."}
          </small>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}

function remaining(end: number, now: number) {
  const sec = Math.max(0, Math.ceil((end - now) / 1000));
  return sec < 60
    ? sec + " s kvar"
    : Math.floor(sec / 60) + " min " + String(sec % 60).padStart(2, "0") + " s kvar";
}
const entryNames = { cross: "Korsning", breakout: "Utbrott", recovery: "Återhämtning" };
export function EntryRules() {
  return (
    <div className="scan-rules">
      <p>
        <b>Korsning</b> · Snittet för fem minuter passerar snittet för tjugo minuter uppåt.
      </p>
      <p>
        <b>Utbrott</b> · Senaste avslutade minuten stänger högre än alla tjugo föregående minuter.
      </p>
      <p>
        <b>Återhämtning</b> · Stängningskursen går från på eller under sitt tjugominuterssnitt till
        över det.
      </p>
      <small>
        Samma aktie, kurs, avgifter och säljregler. När någon köper följer alla samma aktie tills de
        öppna positionerna har stängts. Kassorna räknas var för sig.
      </small>
    </div>
  );
}
function ScanRows({ j, now }: { j: Scan; now: number }) {
  const active = j.state === "running";
  const age = (a?: number) => (a == null ? "–" : a + " s");
  const [picked, select] = useState(0);
  const ledgers = j.ledgers;
  const index = ledgers?.[picked] ? picked : 0;
  const current = ledgers?.[index] ?? j;
  const decision = (h: Scan["history"][number]) => h.decisions?.[index] ?? h.reason;
  const latest = j.history[0];
  const status = active
    ? "Pågår"
    : j.state === "error"
      ? "Läsfel"
      : j.state === "risk"
        ? "Passgräns nådd"
        : j.state === "stopped"
          ? "Stoppat"
          : "Avslutat";
  return (
    <>
      <div className="scan-line">
        <strong>
          {status} · {kr(j.plan.capital)}
          {ledgers ? " per strategi" : ""}
        </strong>
        <small>
          {j.plan.start ? time(j.plan.start, true) + "–" : "Till "}
          {time(j.plan.end, true)}
        </small>
      </div>
      {active && (
        <small>
          {j.next < j.plan.end ? "Nästa kontroll " + time(j.next, true) : "Passet avslutas snart"} ·{" "}
          {remaining(j.plan.end, now)}
        </small>
      )}
      {ledgers && (
        <>
          <div className="scan-cards" role="group" aria-label="Välj strategi för detaljer">
            {ledgers.map((l, i) => (
              <button type="button" key={l.id} aria-pressed={i === index} onClick={() => select(i)}>
                <span>{entryNames[l.id]}</span>
                <strong className={tone(l.pnl)}>
                  {kr(l.pnl)}
                  {l.quantity ? " *" : ""}
                </strong>
                <small>
                  {l.stopped
                    ? "Stoppad"
                    : l.quantity
                      ? l.quantity + " st · " + l.position
                      : l.fills.length
                        ? l.fills.length + " affärer"
                        : "Inga affärer"}
                </small>
              </button>
            ))}
          </div>
          <small>
            Netto per kassa. Välj en strategi för att se besluten.
            {j.held && " * Öppen position, preliminärt efter säljavgift."}
          </small>
          <details>
            <summary>Så skiljer sig köpreglerna</summary>
            <EntryRules />
          </details>
          <h3>
            {entryNames[current.id]} · {current.fills.length}{" "}
            {current.fills.length === 1 ? "övningsaffär" : "övningsaffärer"}
          </h3>
        </>
      )}
      <div className="bmetrics">
        <Metric name="Övningskassa" value={kr(current.cash)} />
        <Metric name="Antal aktier" value={String(current.quantity)} />
        <Metric name="Avgifter hittills" value={kr(current.fees ?? 0)} />
        <Metric name={current.quantity ? "Preliminärt netto" : "Netto"} value={kr(current.pnl)} />
      </div>
      <p role="status">
        {j.name ? j.name + " · " : ""}
        {current.stopped ? "Kassan har nått sin gräns" : latest ? decision(latest) : j.reason}
      </p>
      <small>
        {j.held
          ? "Följer öppen position"
          : j.eligible == null
            ? "Inväntar första urvalet"
            : j.eligible + " kandidater vid senaste urvalet"}
        {!j.held && j.deferred > 0 && " · " + j.deferred + " väntar på minutdata"}
        {!j.held && j.slower > 0 && " · " + j.slower + " nedprioriterade"}
        {" · "}
        {j.verified} av {j.checks} kurskontroller verifierade
        {!ledgers &&
          " · " +
            current.fills.length +
            (current.fills.length === 1 ? " övningsaffär" : " övningsaffärer")}
      </small>
      {current.quantity > 0 && (
        <small>
          Öppen övningsposition. Senaste godkända avslut {j.at ? stamp(j.at) : "–"}. Beräknad
          säljavgift {kr(current.feesIfClosed ?? 0)}.
        </small>
      )}
      <small>
        {assumptions(j.plan)}. Prisglidning hittills {kr(current.slippage ?? 0)}.
      </small>
      {current.fills.map((f) => (
        <div className="scan-fill" key={f.at}>
          <div>
            {time(f.at, true)} · {f.side === "buy" ? "Köp" : "Sälj"} {f.qty} {f.name} à{" "}
            {kr(f.price)} · avgift {kr(f.fee)}
          </div>
          <small>
            {f.traded && "Senaste avslut " + time(f.traded, true)}
            {f.cause && " · " + f.cause}
            {f.signalAt &&
              " · Signal " +
                time(f.signalAt, true) +
                " · väntan " +
                Math.floor((f.delayMs ?? 0) / 1000) +
                " s"}
            {f.quoted && " · prispar " + time(f.quoted, true)}
            {f.spread != null &&
              " · spread " + kr(f.spread) + " per aktie · glidning " + kr(f.slippage ?? 0)}
          </small>
        </div>
      ))}
      {j.history.length > 0 && (
        <>
          <h3>Senaste kontroller</h3>
          <div className="scan-log" tabIndex={0} role="region" aria-label="Kontrollhistorik">
            <table>
              <thead>
                <tr>
                  <th>Start</th>
                  <th>Aktie</th>
                  <th>Lista</th>
                  <th>Avslut</th>
                  <th>Prispar</th>
                  <th>Beslut</th>
                </tr>
              </thead>
              <tbody>
                {j.history.map((h) => (
                  <tr key={h.at}>
                    <td>{time(h.at, true)}</td>
                    <td>
                      {h.name ?? "–"}
                      {h.book && <small>{h.book}</small>}
                    </td>
                    <td>{age(h.listAge)}</td>
                    <td className={h.verified ? "gain" : ""}>{age(h.age)}</td>
                    <td className={h.verified ? "gain" : ""}>{age(h.pairAge)}</td>
                    <td>
                      {decision(h)}
                      {h.expired && <small>Tidigare köpsignal förföll</small>}
                      {h.bid && h.ask && (
                        <small>
                          Köpbud {kr(h.bid)} · Säljbud {kr(h.ask)}
                        </small>
                      )}
                      {h.retryAt && (
                        <small>Minutlucka · ny prövning tidigast {time(h.retryAt, true)}</small>
                      )}
                      {h.lowerUntil && (
                        <small>Lägre prioritet till {time(h.lowerUntil, true)}</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>
            Ålder vid kontrollen. Den publika listan används för att hitta kandidater. Avslut och
            prispar kontrolleras i den inloggade sessionen. Visar {j.history.length} av{" "}
            {j.attempts ?? j.history.length} kontroller, den senaste först.
          </small>
        </>
      )}
    </>
  );
}
export function ScanTrial({ job, now, stop }: { job: Scan; now: number; stop: () => void }) {
  return (
    <section className="panel bpanel quote-trial">
      <div className="brow">
        <h2>
          <ShieldCheck /> {job.ledgers ? "Strategijämförelse" : "Urvalsprov"} · Stockholm
        </h2>
        <div className="push" />
        <button className="outline" onClick={stop}>
          {job.state === "running" ? "Avbryt och koppla från" : "Stäng resultat"}
        </button>
      </div>
      <ScanRows j={job} now={now} />
      <small>
        {job.state === "running"
          ? "Endast marknadsdata. Sessionen stängs efter provet."
          : "Provet är slut. Anslutningen har avslutats."}{" "}
        Fiktiva pengar · inga bankorder.
      </small>
    </section>
  );
}
export function Scanner({ s, now }: { s: Session; now: number }) {
  const [capital, set] = useState(500),
    [duration, period] = useState(30),
    [compare, setCompare] = useState(false),
    [costs, setCosts] = useState(standard),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [preview, review] = useState<{
    token: string;
    expires: number;
    plan: Costs & { capital: number; end: number; duration: number; compare?: boolean };
  }>();
  const j = s.scan,
    active = j?.state === "running";
  async function action(cmd: "schedule" | "arm" | "halt") {
    wait(true);
    fail("");
    try {
      if (cmd === "schedule")
        review(await read(cmd, { mode: "scan", capital, duration, compare, ...costs }));
      else {
        await read(cmd, cmd === "arm" ? { token: preview?.token } : {});
        review(undefined);
      }
    } catch (e) {
      fail(String(e));
      review(undefined);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel bpanel">
      <h2>
        <ShieldCheck /> Automatiskt urval · Stockholmsbörsen
      </h2>
      <p>
        Fiktiva kronor. Passet letar efter likvida aktier med positiv dagsutveckling. Det kan avstå,
        köpa, sälja och byta aktie enligt fasta regler. Ingen AI eller bankorder.
      </p>
      <details>
        <summary>Så väljer och handlar passet</summary>
        <p>
          Urval ungefär varje minut från den publika listan, som kan visa upp till 20 minuter gamla
          avslut. Inför köp kontrolleras allt igen med BankID. Minst en miljon kronor i beräknad
          omsättning, högst 0,30 % spread och en uppgång på högst 5 %. Högst omsättning först. Vid
          en lucka mellan avslutade minutstaplar får aktien vänta tills det kan finnas 21 nya
          sammanhängande staplar. Detta gäller bara inför köp. De fyra senast prövade aktierna får
          vänta när det finns andra kandidater. Två gamla avslut inom åtta minuter sänker
          prioriteten i sex minuter. En öppen position kontrolleras ungefär var 30:e sekund och var
          15:e sekund de sista två minuterna.
        </p>
        <p>
          Grundregel för köp är att femminuterssnittet korsar tjugominuterssnittet uppåt. Högst 25 %
          av startkapitalet i en aktie åt gången. Sälj vid omvänd korsning, förlustgräns eller nära
          slutet. Köp räknas mot säljbudet, sälj mot köpbudet. Kostnaderna väljer du själv. Ingen
          hänsyn till köplats eller tillgänglig volym. Med extra väntan krävs ett senare prispar.
          Köpsignalen förfaller efter 150 sekunder. Prisglidningen avrundas till din nackdel i hela
          ören.
        </p>
        <p>
          Verifierad realtid krävs för varje affär. Stopp efter sex avslut eller vid 1 % förlust i
          kassan inklusive positionens nettovärde. En position får säljsignal vid 1,5 % förlust.
          Förlust kan bli större. Om priset saknas eller du stoppar passet kan en position bli kvar
          i övningsresultatet.
        </p>
      </details>
      {j && <ScanRows key={j.plan.start} j={j} now={now} />}
      {active ? (
        <button className="outline" onClick={() => action("halt")} disabled={busy}>
          Stoppa urvalspass
        </button>
      ) : preview && preview.expires > now ? (
        <>
          <p>
            {preview.plan.compare ? "Jämför tre strategier med " : "Simulera med "}
            {kr(preview.plan.capital)}
            {preview.plan.compare ? " per kassa" : ""} i{" "}
            {preview.plan.duration
              ? preview.plan.duration + " minuter från start"
              : "återstående handelstid"}
            . Passet stannar senast fem minuter före stängning. Senaste sluttid{" "}
            {time(preview.plan.end, true)}. Terminalen måste vara igång. Passet slutar vid
            frånkoppling. Utfallet sparas inte. {assumptions(preview.plan)}.
          </p>
          <button className="primary" onClick={() => action("arm")} disabled={busy}>
            Starta simulering
          </button>
          <button className="outline" onClick={() => review(undefined)}>
            Avbryt
          </button>
        </>
      ) : (
        <>
          <div className="bsplit">
            <label>
              Övningskassa
              <select value={capital} onChange={(e) => set(+e.target.value)}>
                {[500, 1000, 10000].map((x) => (
                  <option key={x} value={x}>
                    {kr(x)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Längd
              <select value={duration} onChange={(e) => period(+e.target.value)}>
                <option value={10}>10 minuter</option>
                <option value={30}>30 minuter</option>
                <option value={0}>Till handelsstopp</option>
              </select>
            </label>
          </div>
          <CostControls value={costs} change={setCosts} />
          <small>Gäller bara simuleringen. Dina villkor hos Avanza läses inte in.</small>
          <label className="bcheck">
            <input
              type="checkbox"
              checked={compare}
              onChange={(e) => setCompare(e.target.checked)}
            />
            Jämför tre strategier · {kr(capital)} per kassa
          </label>
          {compare && <EntryRules />}
          {s.state !== "ready" ? (
            <small>
              Välj Jämför strategier för ett halvtimmesprov utan konto. Övriga inställningar kräver
              en vanlig BankID-session.
            </small>
          ) : (
            <button
              className="primary"
              disabled={busy || s.job?.state === "running"}
              onClick={() => action("schedule")}
            >
              Granska urvalspass
            </button>
          )}
        </>
      )}
      {error && (
        <p role="status" className="warn">
          {error}
        </p>
      )}
    </section>
  );
}

const checks: Record<string, string> = {
  closed: "Marknaden är stängd",
  unconfirmed: "Avanza bekräftar inte realtid",
  invalid: "Ogiltig kurs eller tid",
  stale: "Avslutet är äldre än 30 sekunder",
  early: "Avslut före passets start",
  duplicate: "Samma avslut som senast",
  verified: "Realtid vid mätningen",
  insufficient: "Realtid · inväntar 21 hela minuter i följd",
};
const decisions: Record<string, string> = {
  waiting: "Ingen köpsignal från SMA 5/20.",
  bars: "Ingen ny signal på ofullständig minutdata.",
  held: "Positionen är öppen.",
  budget: "Köpsignal, men en hel aktie ryms inte i köpgränsen.",
  blocked: "Köpsignal utan simulerat avslut.",
  buy: "Simulerat köp.",
  sell: "Simulerad försäljning.",
};
function BuyingLimit({ capacity }: { capacity?: Capacity }) {
  return capacity && !capacity.fits ? (
    <p className="warn">
      En hel aktie kostar cirka {kr(capacity.minimum)} med påslag och avgift. Köpgränsen är{" "}
      {kr(capacity.limit)}. Med den kursen blir det inga köp.
    </p>
  ) : null;
}
function Checks({ job, now }: { job: Job; now: number }) {
  const running = job.state === "running";
  const next = running && job.next < job.plan.end;
  const last = job.checks?.at(-1);
  return (
    <>
      {job.checks?.map((row) => (
        <div className="checkrow" key={row.at}>
          <span>
            {time(row.at, true)}
            <small>BankID</small>
          </span>
          <span>
            {row.traded ? time(row.traded, true) : "–"}
            <small>Senaste avslut</small>
          </span>
          <span
            className={row.reason === "verified" || row.reason === "insufficient" ? "gain" : ""}
          >
            {row.seconds != null && row.seconds >= 0 ? row.seconds + " s" : "–"}
            <small>{checks[row.reason]}</small>
          </span>
        </div>
      ))}
      {job.state === "error" ? (
        <p className="warn">Kursläsningen avbröts. Senare minuter saknar underlag.</p>
      ) : (
        running && (
          <small>
            {next
              ? "Nästa kontroll " + time(job.next, true)
              : "Avslutas " + time(job.plan.end, true)}{" "}
            · {remaining(job.plan.end, now)}
          </small>
        )
      )}
      {job.capacity && <BuyingLimit capacity={job.capacity} />}
      {last && (last.reason === "verified" || last.reason === "insufficient") && job.decision && (
        <p>{decisions[job.decision]}</p>
      )}
      {job.paper?.quantity ? (
        <small>
          {job.paper.quantity} aktier kvar. Resultatet värderas till senast godkända kurs och
          innehåller en öppen position.
        </small>
      ) : null}
    </>
  );
}
export function QuoteTrial({ job, now, stop }: { job: Job; now: number; stop: () => void }) {
  const running = job.state === "running",
    r = job.reference;
  return (
    <section className="panel bpanel quote-trial">
      <div className="brow">
        <h2>
          <ShieldCheck /> Kursprov · Investor B
        </h2>
        <div className="push" />
        <button className="outline" onClick={stop}>
          {running ? "Avbryt och koppla från" : "Stäng resultat"}
        </button>
      </div>
      <p role="status">
        {running
          ? "Mäter fördröjningen under två minuter"
          : job.state === "finished"
            ? "Provet är klart · Avanza frånkopplat"
            : "Provet avbröts · Avanza frånkopplat"}
      </p>
      <div className="bmetrics">
        <Metric name="Verifierade avslutstider" value={String(job.count)} />
        <Metric name="Överhoppade" value={String(job.skipped)} />
        <Metric name="Övningsaffärer" value={String(job.paper?.fills.length ?? 0)} />
      </div>
      {r ? (
        <div className="checkrow">
          <span>
            {time(r.at, true)}
            <small>Publik lista</small>
          </span>
          <span>
            {r.traded ? time(r.traded, true) : "–"}
            <small>Senaste avslut</small>
          </span>
          <span>
            {r.seconds} s<small>Realtid ej bekräftad</small>
          </span>
        </div>
      ) : (
        <small>Publik jämförelsetid saknas.</small>
      )}
      <Checks job={job} now={now} />
      {job.state === "finished" && !job.count && (
        <p>Ingen godkänd kurs under passet. Inget resultat kan beräknas.</p>
      )}
      <small>
        Åldern mäts från senaste avslut till kontrollen. Den påverkas också av hur ofta aktien
        handlas. 1 000 fiktiva kronor · inga riktiga order.
      </small>
    </section>
  );
}
export function Automation({ s, v, now }: { s: Session; v?: Info; now: number }) {
  const [capital, set] = useState(10000),
    [duration, period] = useState(30),
    [error, fail] = useState(""),
    [preview, show] = useState<{
      token: string;
      expires: number;
      plan: JobPlan;
      capacity?: Capacity;
      name?: string;
    }>();
  const j = s.job;
  async function action(cmd: string) {
    fail("");
    try {
      if (cmd === "schedule" && v)
        show(await read("schedule", { book: v.book, capital, duration }));
      else {
        await read(cmd, cmd === "arm" ? { token: preview?.token } : {});
        show(undefined);
      }
    } catch (e) {
      fail(String(e));
    }
  }
  return (
    <section className="panel bpanel">
      <h2>
        <ShieldCheck /> Automatiskt övningspass
      </h2>
      <p>
        Endast simulerade aktieaffärer i SEK. Varje minut kontrolleras att Avanza visar verifierad
        realtid. SMA 5/20, högst 25 % per köp, 0,10 % avgift (minst 1 kr), 0,05 % påslag per sida.
        Stoppsignal vid 1 % förlust eller tio avslut. Resultatet kan bli sämre.
      </p>
      {j && (
        <>
          <strong>
            {j.plan.name ?? j.plan.book} ·{" "}
            {
              (
                {
                  running: "Pågår",
                  risk: "Riskgräns",
                  error: "Avbrutet",
                  stopped: "Stoppat",
                  finished: "Avslutat",
                } as Record<string, string>
              )[j.state]
            }{" "}
            · {stamp(j.plan.start)} – {stamp(j.plan.end)}
          </strong>
          <div className="bmetrics">
            <Metric name="Verifierade" value={String(j.count)} />
            <Metric name="Överhoppade" value={String(j.skipped)} />
            <Metric name="Netto" value={kr(j.paper?.pnlSek)} />
          </div>
          <small>
            Senaste kontroll ·{" "}
            {
              (
                {
                  waiting: "väntar",
                  no_realtime: "realtid saknas",
                  verified: "bekräftad",
                  insufficient: "för få sammanhängande minuter",
                  duplicate: "samma avslut",
                } as Record<string, string>
              )[j.reason]
            }
          </small>
          <Checks job={j} now={now} />
          {j.paper?.fills.map((f) => (
            <div className="bline" key={f.at}>
              {stamp(f.at)} · {f.side === "buy" ? "Köp" : "Sälj"} {f.quantity} × {kr(f.priceSek)}
            </div>
          ))}
        </>
      )}
      {j?.state === "running" ? (
        <button className="outline" onClick={() => action("halt")}>
          Stoppa provet
        </button>
      ) : preview ? (
        <>
          <p>
            {preview.name ?? "Orderbok " + preview.plan.book} · {kr(preview.plan.capital)} ·{" "}
            {preview.plan.duration
              ? preview.plan.duration + " minuter från start"
              : "handelsdagen ut"}
            . Passet slutar senast vid frånkoppling eller fem minuter före stängning. Håll datorn
            vaken och terminalen öppen.
          </p>
          <BuyingLimit capacity={preview.capacity} />
          <button
            className="primary"
            disabled={preview.expires <= now}
            onClick={() => action("arm")}
          >
            Starta simulering
          </button>
          <button onClick={() => show(undefined)}>Avbryt</button>
        </>
      ) : (
        <>
          <div className="bsplit">
            <label>
              Fiktiv kassa
              <select value={capital} onChange={(e) => set(+e.target.value)}>
                {[1000, 10000, 50000, 100000].map((n) => (
                  <option value={n} key={n}>
                    {kr(n)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Längd
              <select value={duration} onChange={(e) => period(+e.target.value)}>
                {[2, 10, 30, 0].map((n) => (
                  <option key={n} value={n}>
                    {n ? n + " min" : "Handelsdagen"}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            disabled={s.state !== "ready" || v?.exchange !== "XSTO" || v?.type !== "STOCK"}
            className="outline"
            onClick={() => action("schedule")}
          >
            Granska lokalt pass
          </button>
          <small>
            Välj en svensk aktie och logga in. Passet slutar senast vid frånkoppling eller fem
            minuter före stängning. Lokal körning kräver en vaken dator.
          </small>
        </>
      )}
      {error && <p className="warn">{error}</p>}
    </section>
  );
}
