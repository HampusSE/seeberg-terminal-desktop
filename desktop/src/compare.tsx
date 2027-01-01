import { useState, type ReactNode } from "react";
import { Table2, Plus, X, ArrowRight, ArrowLeftRight, Search } from "lucide-react";
import { date, time, num, tone, pct, type Go } from "./data";
import type { Board, Security } from "./stockholm";
import { initial, fields, captions, alignedDay, price, comparisonIds } from "./workflow";
import { Follow, type Favorites } from "./favorites";
import { Companies } from "./chat-context";
import "./compare.css";

export function Compare({
  board,
  favorites,
  ids,
  pick,
  go,
  running,
  offline,
  archive,
  onArchive,
  analyse,
  children,
}: {
  board?: Board;
  favorites: Favorites;
  ids: string[];
  pick: (ids: string[]) => void;
  go: Go;
  running: boolean;
  offline: boolean;
  archive: boolean;
  onArchive: (x: boolean) => void;
  analyse: () => void;
  children: ReactNode;
}) {
  const [adding, add] = useState<number>();
  const rows = board?.rows ?? [];
  const byBook = new Map(rows.map((r) => [r.book, r]));
  const choices = rows.filter((r) => !ids.includes(r.book));
  const selected = ids.map((book) => byBook.get(book));
  const mine = favorites.ids.filter((id) => !ids.includes(id) && byBook.has(id));
  const align = alignedDay(rows);
  const ready = selected.filter((r) => r && align.fresh(r)).length;
  const options =
    ids.length === 4 ? [] : mine.length ? mine.map((id) => byBook.get(id)!) : initial(choices);
  const choose = (book: string) => {
    pick(comparisonIds(ids, book, adding));
    add(undefined);
  };
  const sidebar = ids.length === 0;
  const metrics: { label: string; cell: (r: Security) => ReactNode }[] = [
    {
      label: "Senast",
      cell: (r) => (
        <>
          {price(r.price)} {r.currency}
        </>
      ),
    },
    {
      label: "Avslut",
      cell: (r) => (r.time ? date(r.time, true) + " · " + time(r.time, true) : "–"),
    },
    ...fields.map((key) => {
      const max = Math.max(
        0.01,
        ...selected.map((r) => (r && align.fresh(r) ? Math.abs(r[key] ?? 0) : 0)),
      );
      return {
        label: captions[key],
        cell: (r: Security) => {
          const v = align.fresh(r) ? r[key] : null;
          return v == null ? (
            "–"
          ) : (
            <span className={"versus-bar " + tone(v)}>
              <b>{pct(v)}</b>
              <span aria-hidden="true">
                <i
                  style={{
                    left: 50 + (Math.min(0, v) * 50) / max + "%",
                    width: (Math.abs(v) * 50) / max + "%",
                  }}
                />
              </span>
            </span>
          );
        },
      };
    }),
    { label: "P/E", cell: (r) => (align.fresh(r) ? num(r.pe, 1) : "–") },
    { label: "Direktavkastning", cell: (r) => (align.fresh(r) ? pct(r.yield) : "–") },
    { label: "Nästa rapport", cell: (r) => (r.report ? date(r.report) : "–") },
  ];
  return (
    <section className="work-desk versus" aria-label="Jämför">
      <header className="desk-top">
        <h1>
          <Table2 />
          Jämför
        </h1>
        <div role="navigation" aria-label="Jämförelser">
          <button aria-current={!archive ? "page" : undefined} onClick={() => onArchive(false)}>
            Aktier
          </button>
          <button aria-current={archive ? "page" : undefined} onClick={() => onArchive(true)}>
            Sparade dagskurser
          </button>
        </div>
      </header>
      {archive ? (
        children
      ) : (
        <div className="desk-body">
          <div className="desk-status">
            <span
              className={offline || !running || board?.stale ? "desk-caution" : ""}
              role="status"
            >
              {offline
                ? "Lokal tjänst saknas"
                : !running
                  ? "Uppdatering pausad"
                  : !board
                    ? "Kurslistan saknas"
                    : board.stale
                      ? "Visar tidigare lista"
                      : "Avanza · publika uppgifter"}
            </span>
            <span>
              {board
                ? "Hämtad " +
                  date(board.fetched, true) +
                  " kl. " +
                  time(board.fetched, true) +
                  " · realtid ej bekräftad"
                : ""}
            </span>
          </div>
          <article className="desk-card versus-main">
            <div className="desk-cardtop">
              <div>
                <h2>
                  {sidebar ? "Vilka aktier vill du jämföra?" : "Sida vid sida"}{" "}
                  <small>{ids.length ? ids.length + " av 4" : ""}</small>
                </h2>
                <p>
                  {sidebar
                    ? "Välj upp till fyra aktier ur den svenska listan."
                    : ready +
                      " av " +
                      ids.length +
                      " har avslut " +
                      (align.stamp ? date(align.stamp) : "på senaste handelsdagen") +
                      "."}
                </p>
              </div>
              <div className="versus-tools">
                {!!ids.length && (
                  <button className="desk-link" onClick={() => pick([])}>
                    Rensa urval
                  </button>
                )}
                {ids.length >= 2 && (
                  <button
                    className="outline"
                    onClick={analyse}
                    disabled={!board || board.stale || selected.some((r) => !r?.ticker)}
                    title="Förbered en fråga utan att skicka den"
                  >
                    Jämför i AI-chatten <ArrowRight />
                  </button>
                )}
                {ids.length < 4 && (
                  <button
                    className="primary"
                    disabled={!choices.length}
                    onClick={() => add(ids.length)}
                  >
                    {sidebar ? <Search /> : <Plus />}
                    {sidebar ? "Sök aktie" : "Lägg till aktie"}
                  </button>
                )}
              </div>
            </div>
            {!sidebar && (
              <div className="versus-scroll">
                <table aria-label="Aktier sida vid sida">
                  <thead>
                    <tr>
                      <th scope="col">Aktie</th>
                      {ids.map((id, i) => {
                        const r = selected[i];
                        return (
                          <th key={id} scope="col">
                            <div className="versus-id">
                              {r && <Follow row={r} list={favorites} />}
                              <button
                                className="desk-icon"
                                title={"Byt " + (r?.name ?? id)}
                                onClick={() => add(i)}
                                disabled={!choices.length}
                              >
                                <ArrowLeftRight />
                              </button>
                              <button
                                className="desk-icon"
                                title={"Ta bort " + (r?.name ?? id) + " ur jämförelsen"}
                                onClick={() => pick(ids.filter((x) => x !== id))}
                              >
                                <X />
                              </button>
                            </div>
                            {r ? (
                              <>
                                <button className="desk-link" onClick={() => go("study", id)}>
                                  {r.name}
                                </button>
                                <small>
                                  {r.ticker} · {r.venue}
                                </small>
                              </>
                            ) : (
                              <>
                                Orderbok {id}
                                <small>Saknas i listan</small>
                              </>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.map((m) => (
                      <tr key={m.label}>
                        <th scope="row">{m.label}</th>
                        {ids.map((id, i) => (
                          <td key={id}>{selected[i] ? m.cell(selected[i]!) : "–"}</td>
                        ))}
                      </tr>
                    ))}
                    <tr>
                      <th scope="row">Simulator</th>
                      {ids.map((id, i) => (
                        <td key={id}>
                          {selected[i]?.currency === "SEK" ? (
                            <button
                              className="desk-link"
                              onClick={() => go("estimate", id)}
                              aria-label={"Räkna på " + selected[i]?.name}
                            >
                              Räkna <ArrowRight />
                            </button>
                          ) : (
                            "–"
                          )}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            {ready < ids.length && (
              <p className="desk-caution">
                Utveckling och nyckeltal utelämnas för aktier utan avslut på listans senaste
                handelsdag.
              </p>
            )}
            {ids.length < 4 && !!options.length && (
              <div className="versus-options">
                <h3>
                  {mine.length ? "Från min lista" : "Mest omsatta i SEK"}
                  {sidebar && mine.length > 1 && (
                    <button className="desk-link" onClick={() => pick(mine.slice(0, 4))}>
                      Jämför {mine.length > 4 ? "första fyra" : "alla " + mine.length}{" "}
                      <ArrowRight />
                    </button>
                  )}
                </h3>
                <div>
                  {options.slice(0, sidebar ? 8 : 4).map((r) => (
                    <button key={r.book} onClick={() => choose(r.book)}>
                      <Plus />
                      <span>
                        {r.name}
                        <small>
                          {r.ticker} · {r.venue}
                        </small>
                      </span>
                      <b>
                        {price(r.price)} {r.currency}
                      </b>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {!board && <p>Kontrollera anslutningen i Marknad eller använd sparade dagskurser.</p>}
            {!sidebar && (
              <p className="versus-note">
                Välj ett bolagsnamn för att öppna studien. Staplarna använder samma skala inom varje
                rad. Belopp visas i respektive valuta.
              </p>
            )}
          </article>
          {adding !== undefined && board && (
            <Companies
              title="Välj aktie att jämföra"
              board={{ ...board, rows: choices }}
              allowPrevious
              rows={[]}
              book=""
              choose={choose}
              close={() => add(undefined)}
            />
          )}
        </div>
      )}
    </section>
  );
}
