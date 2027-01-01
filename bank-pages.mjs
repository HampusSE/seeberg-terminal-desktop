// Använd bara den isolerade Chrome som öppnats av terminalen. Ingen kopiering av QR-kod eller inloggning.
const site = "https://www.avanza.se";
const pages = new Map([
  ["overview", "/min-ekonomi/oversikt.html"],
  ["holdings", "/min-ekonomi/innehav.html"],
  ["transactions", "/min-ekonomi/transaktioner.html"],
  ["deposit", "/overforingar/insattningar.html"],
]);
export function bankUrl(key) {
  const path = pages.get(key);
  if (!path) throw Error();
  return site + path;
}
// Behåll adressfältet synligt och placera inloggningen över terminalfönstret.
// Om fönsterhanteringen saknas fungerar inloggning i ett vanligt Chrome-fönster ändå.
export async function windowMode(page, mode, frame) {
  let client,
    minimized = false;
  try {
    client = await page.context().newCDPSession(page);
    const { windowId, bounds } = await client.send("Browser.getWindowForTarget");
    const place = (bounds) => client.send("Browser.setWindowBounds", { windowId, bounds });
    if (mode === "hide") {
      if (bounds.windowState !== "minimized") await place({ windowState: "minimized" });
      minimized =
        (await client.send("Browser.getWindowForTarget")).bounds.windowState === "minimized";
    } else {
      if (
        bounds.windowState !== "normal" &&
        (mode === "login" || bounds.windowState === "minimized")
      )
        await place({ windowState: "normal" });
      if (mode === "login" && frame) {
        const width = Math.min(frame.width, 1230),
          height = Math.min(frame.height, 910);
        await place({
          left: Math.round(frame.left + (frame.width - width) / 2),
          top: Math.round(frame.top + (frame.height - height) / 2),
          width,
          height,
        });
      }
    }
  } catch {
  } finally {
    await client?.detach().catch(() => {});
  }
  if (mode !== "hide") await page.bringToFront().catch(() => {});
  return minimized;
}
// Avanzas inloggade länk under Marknaden. Besök bara basadressen.
// Efter sidladdning kan Avanza själv välja en lista. Dess id lämnar aldrig fliken.
const listAddress = site + "/hall-koll/bevakningslistor.html";
export function validListAddress(url) {
  return (
    url === listAddress ||
    (url.startsWith(listAddress + "?id=") && /^\d{1,20}$/.test(url.slice(listAddress.length + 4)))
  );
}
async function visibleRows(page) {
  const result = await page.evaluate(() => {
    const visible = (n) =>
      n.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      n.getClientRects().length > 0 &&
      !n.closest("aside,form,[hidden],[inert],[aria-hidden=true],[aria-busy=true]");
    const main = [...document.querySelectorAll("main,[role=main]")].filter(visible);
    if (main.length !== 1) return "main";
    const tables = [...main[0].querySelectorAll("table,[role=table],[role=grid]")].filter(visible);
    const groups = [];
    for (const table of tables) {
      const seen = new Map();
      for (const a of table.querySelectorAll("a[href]")) {
        if (
          !(a instanceof HTMLAnchorElement) ||
          !visible(a) ||
          a.origin !== location.origin ||
          a.username ||
          a.password ||
          a.search ||
          a.hash
        )
          continue;
        const match =
          /^\/(aktier\/om-aktien|fonder\/om-fonden|index\/om-indexet|borshandlade-produkter\/etf-torg\/om-fonden)\.html\/([1-9]\d{0,14})(?:\/[^/]+)?\/?$/.exec(
            a.pathname,
          );
        if (!match) continue;
        const row = a.closest("tr,[role=row]");
        if (!row || !table.contains(row) || row.closest("thead,tfoot")) continue;
        const type = match[1].startsWith("aktier/")
          ? "STOCK"
          : match[1].startsWith("fonder/")
            ? "FUND"
            : match[1].startsWith("index/")
              ? "INDEX"
              : "EXCHANGE_TRADED_FUND";
        const old = seen.get(row);
        if (old && (old.book !== match[2] || old.type !== type)) return "ambiguous";
        seen.set(row, { book: match[2], type });
        if (seen.size > 1000) return "ambiguous";
      }
      if (seen.size) groups.push([...seen.values()]);
    }
    if (!groups.length) return "rows";
    if (groups.length !== 1 || new Set(groups[0].map((x) => x.book)).size !== groups[0].length)
      return "ambiguous";
    return groups[0];
  });
  if (typeof result === "string")
    return ["main", "rows", "ambiguous"].includes(result) ? result : "ambiguous";
  return Array.isArray(result) &&
    result.length > 0 &&
    result.length <= 1000 &&
    result.every(
      (x) =>
        /^[1-9]\d{0,14}$/.test(x.book) &&
        ["STOCK", "FUND", "INDEX", "EXCHANGE_TRADED_FUND"].includes(x.type),
    )
    ? result
    : "ambiguous";
}
export async function readLists(source, m, observer, report = () => {}) {
  const fail = (reason, code = "read_failed") => {
    report("table_" + reason);
    return { watchlists: null, watchlistsError: code };
  };
  const known = async () => {
    await observer.settle();
    const lists = observer.current(),
      observation = observer.observation();
    if (!lists || observation.rejected)
      return {
        watchlists: null,
        watchlistsError: observation.result === "format" ? "format" : "read_failed",
        listObservation: observation,
      };
    return {
      watchlists: lists,
      listIssues: observer.issues(),
      watchlistProbe: { source: "early" },
    };
  };
  if (observer.seen()) return known();
  let p;
  try {
    p = await source.context().newPage();
    let rejection,
      matching = false;
    const isList = (req) =>
      /\/(?:watch-?lists?|bevakningslistor)(?:[/?-]|$)/i.test(new URL(req.url()).pathname) &&
      ["fetch", "xhr"].includes(req.resourceType());
    p.on("request", (req) => {
      if (isList(req) && new URL(req.url()).pathname === "/_api/watchlist/watchlist")
        matching = true;
    });
    p.on("response", (r) => {
      if (isList(r.request()) && r.status() >= 400)
        rejection = [401, 403].includes(r.status())
          ? "denied"
          : r.status() === 429
            ? "limited"
            : "error";
    });
    await p.route("**/*", (route) => {
      const req = route.request();
      const target =
        req.isNavigationRequest() && validListAddress(req.url()) ? req.url() : listAddress;
      return m.views.readResource(req, target) ? route.fallback() : route.abort();
    });
    const response = await p.goto(listAddress, { waitUntil: "domcontentloaded", timeout: 14000 });
    if (!response?.ok() || !validListAddress(p.url())) return fail("address");
    await m.nav.signedIn(p, 6000);
    const heading = p
      .getByRole("heading", { name: /^Mina bevakningar$/i })
      .filter({ visible: true });
    const stop = Date.now() + 6500;
    let last,
      why = "heading";
    do {
      if (!validListAddress(p.url())) return fail("address");
      if (rejection)
        return {
          watchlists: null,
          watchlistsError: "read_failed",
          listObservation: { result: rejection },
        };
      if (observer.seen()) return await known();
      if ((await heading.count()) === 1) {
        const before = p.url();
        const rows = await visibleRows(p);
        if (typeof rows === "string") {
          if (rows === "ambiguous") return fail("ambiguous");
          why = rows;
          last = undefined;
        } else if (!matching && before === p.url() && validListAddress(before)) {
          const current = JSON.stringify(rows);
          if (last?.key === current && last.address === before && Date.now() - last.at >= 750) {
            if ((await heading.count()) !== 1 || before !== p.url() || rejection || matching)
              return fail("changed");
            if (observer.seen()) return await known();
            report("table_visible");
            return {
              watchlists: [{ id: "L1", books: rows.map((x) => x.book) }],
              visibleTypes: Object.fromEntries(rows.map((x) => [x.book, x.type])),
              watchlistProbe: { source: "visible" },
            };
          }
          if (last?.key !== current || last.address !== before)
            last = { key: current, address: before, at: Date.now() };
        }
      } else last = undefined;
      await p.waitForTimeout(260);
    } while (Date.now() < stop);
    return fail(matching ? "pending" : why, "timeout");
  } catch {
    return fail("unavailable");
  } finally {
    await p?.close().catch(() => {});
  }
}
export function listReason(extra) {
  if (Array.isArray(extra.watchlists)) return;
  const p = extra.watchlistProbe ?? {};
  const result = extra.listObservation?.result ?? p.responseType;
  if (["denied", "limited"].includes(result)) return result;
  if (extra.watchlistsError === "format") return "format";
  if (p.otherListRead) return "other";
  if (["ambiguous", "blocked", "no_target"].includes(p.automaticStep)) return "menu";
  return extra.watchlistsError === "timeout" ? "timeout" : "unknown";
}
