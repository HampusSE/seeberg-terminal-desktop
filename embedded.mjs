// Intern kanal mellan den lokala Node-processen och Windows-vyn. Inga anrop från HTTP.
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { redact, describeStock, describeOther } from "./bank-link.mjs";
import { check } from "./engine.mjs";

export function nativePort(send) {
  let index = 0;
  const requests = new Map();
  return {
    accept(msg) {
      const request = requests.get(msg.bank);
      if (!request) return;
      requests.delete(msg.bank);
      clearTimeout(request.timer);
      if (msg.ok) request.resolve(msg.value);
      else request.reject(Error());
    },
    call(payload) {
      return new Promise((resolve, reject) => {
        const bank = ++index;
        const timer = setTimeout(() => {
          requests.delete(bank);
          reject(Error());
        }, 6500);
        requests.set(bank, { timer, resolve, reject });
        send(JSON.stringify({ ...payload, bank }) + "\n");
      });
    },
  };
}
const tidy = (v) => (typeof v === "string" ? v.slice(0, 160) : undefined);
export function embeddedConnection(port, { wait = sleep, clock = Date.now } = {}) {
  return async (m, options, ended) => {
    const session = randomUUID();
    let stopped = false,
      first = true,
      selected = [],
      busy = false,
      panel = null;
    const send = (cmd, args = {}) => port.call({ ...args, cmd, session });
    async function close() {
      if (stopped) return;
      stopped = true;
      panel = null;
      selected = [];
      await send("close");
    }
    try {
      await send("begin");
      panel = "login";
    } catch {
      await close().catch(() => {});
      throw Error();
    }
    const missing = Symbol("missing");
    let report = () => {};
    async function load(kind, keys, book, optional = []) {
      check(!busy && !stopped, "En annan läsning pågår.");
      busy = true;
      const ticket = randomUUID();
      const parts = Object.create(null);
      const accountPage = kind === "overview" || kind === "holdings";
      const deadline = clock() + (accountPage ? 12000 : 20000);
      let navigation = "waiting";
      let empty = false;
      let grace = Infinity;
      try {
        await send("read", { kind, book, ticket });
        while (!stopped && clock() < deadline) {
          await wait(240);
          if (stopped) throw Error();
          const packet = await send("poll", {
            ticket,
            news: optional.includes("news") && !parts.news,
          });
          if (packet.navigation === "expired") {
            report("read_expired");
            ended();
            throw Error();
          }
          if (packet.navigation === "blocked" || packet.navigation === "error") {
            report(packet.navigation === "blocked" ? "read_blocked" : "read_error");
            if (accountPage && packet.navigation === "error") throw missing;
            throw Error();
          }
          if (packet.navigation === "loaded") navigation = "loaded";
          for (const row of packet.items ?? []) {
            if (!keys.includes(row.key) && !optional.includes(row.key)) continue;
            if (row.status !== 200 || row.data == null) {
              if (accountPage)
                report([401, 403].includes(row.status) ? "read_denied" : "read_invalid");
              if ([401, 403].includes(row.status) && accountPage) {
                ended();
                throw Error();
              }
              if (keys.includes(row.key)) throw Error();
              continue;
            }
            if (
              row.key === "accounts" &&
              Array.isArray(row.data.accounts) &&
              !row.data.accounts.length
            ) {
              empty = true;
              continue;
            }
            parts[row.key] = row.data;
          }
          if (keys.every((k) => Object.hasOwn(parts, k))) {
            if (optional.every((k) => Object.hasOwn(parts, k))) return parts;
            grace = Math.min(grace, clock() + (optional.includes("news") ? 4200 : 1400));
            if (clock() >= grace) return parts;
          }
        }
        if (accountPage) {
          report(empty ? "read_empty" : navigation === "loaded" ? "read_loaded" : "read_waiting");
          throw missing;
        }
        throw Error();
      } finally {
        if (!stopped) await send("end-read", { ticket }).catch(() => {});
        busy = false;
      }
    }
    // Bara uteblivna lässvar får ett extra försök. Avslag, okänt format och
    // utloggning ska aldrig leda till ett nytt automatiskt anrop.
    async function account(kind, key) {
      for (let attempt = 0; ; attempt++) {
        try {
          const result = await load(kind, [key]);
          report("read_response");
          return result[key];
        } catch (e) {
          if (e !== missing || stopped) throw Error();
          if (attempt) throw missing;
          report("read_repeat");
        }
      }
    }
    let signed = false;
    async function signIn() {
      const end = clock() + 240000;
      while (!stopped && clock() < end) {
        await wait(550);
        if (stopped) break;
        const reply = await send("login");
        if (reply.signed) {
          panel = null;
          signed = true;
          report("embedded_signed");
          return;
        }
      }
      throw Error();
    }
    async function opening(book, quick) {
      const p = await load(
        "STOCK",
        ["info", "quote", "today"],
        book,
        quick ? ["marketplace"] : ["marketplace", "details", "orderdepth", "news"],
      );
      const s = m.stock.parseOpeningStock(book, { ...p, chart: p.today });
      return quick ? s : { ...s, ...m.research.normalizeResearch(p, Date.now(), book) };
    }
    async function show(kind, book) {
      check(!stopped && !first && !panel, "Återgå till terminalen först.");
      await send("show", { kind, book });
      if (!stopped) panel = kind;
    }
    return {
      embedded: true,
      panel: () => panel,
      close,
      async leave() {
        check(panel && panel !== "login", "Ingen bankvy är öppen.");
        await send("hide");
        panel = null;
      },
      async marketLogin() {
        check(options.mode === "test" && !signed, "Kontrollera kursprovet.");
        await signIn();
      },
      async read(select, step, notify = () => {}) {
        check(options.mode !== "test", "Kursprovet läser inga konton.");
        report = notify;
        if (!signed) await signIn();
        let accounts, holdings;
        try {
          step("overview");
          accounts = await account("overview", "accounts");
          step("holdings");
          holdings = await account("holdings", "holdings");
        } catch (e) {
          if (e === missing && first && !stopped) return null;
          throw Error();
        }
        const observed = clock();
        const api = m.read.snapshot(accounts, holdings);
        let chosen;
        const rows = await m.read.selectedPortfolios(
          api,
          async (items, counts) => {
            if (first) {
              const picked = await select(
                items.map((a, index) => ({
                  index,
                  label: [
                    tidy(a.name?.userDefinedName || a.name?.defaultName),
                    tidy(a.type),
                    "…" + a.id.slice(-4),
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  count: counts.get(a.id) ?? 0,
                })),
              );
              chosen = picked.map((i) => items[i]);
            } else chosen = selected.map((id) => items.find((a) => a.id === id));
            return chosen;
          },
          true,
          true,
        );
        if (first) selected = rows.map((r) => r.id);
        if (
          !chosen ||
          rows.length !== selected.length ||
          rows.some((r, i) => r.id !== selected[i] || r.id !== chosen[i]?.id)
        )
          throw Error();
        step("extras");
        const extra = {};
        if (options.history) {
          try {
            extra.transactions = m.projection.historyRows(
              (await load("history", ["history"])).history,
              selected,
            );
          } catch {
            extra.transactions = null;
          }
        }
        if (options.lists) {
          try {
            const result = m.lists.parseLists((await load("lists", ["lists"])).lists);
            extra.watchlists = result.lists;
            extra.listIssues = { omitted: result.omitted, conflicts: result.conflicts };
          } catch {
            extra.watchlists = null;
          }
        }
        if (stopped) throw Error();
        const data = redact(
          m.projection.project(
            rows.map((r) => r.portfolio),
            extra,
          ),
          options,
        );
        data.accounts.forEach((a, i) => {
          const b = chosen[i];
          a.name = tidy(b.name?.userDefinedName || b.name?.defaultName);
          a.kind = tidy(b.type);
          a.bankId = b.id;
        });
        first = false;
        return { observed, ...data };
      },
      opening,
      async instrument(item, quick) {
        if (item.type === "STOCK")
          return describeStock(m, item, "today", await opening(item.book, quick));
        const p = await load(
          item.type,
          ["main"],
          item.book,
          item.type === "FUND"
            ? ["today", "extra", "fee"]
            : item.type === "INDEX"
              ? ["today"]
              : ["today", "extra"],
        );
        return describeOther(item, m.instruments.normalizeInstrument(item, p), p.today);
      },
      openInstrument: ({ type, book }) => show(type, book),
      openBank: (page) => show(page),
    };
  };
}
