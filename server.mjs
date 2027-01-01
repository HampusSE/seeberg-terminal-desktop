import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { engine, check, Problem } from "./engine.mjs";
import { providers } from "./providers.mjs";
import { assistant, newProfile } from "./chat.mjs";
import { createNews, createNotices } from "./sources.mjs";
import { ideas } from "./ideas.mjs";
import { archive, monthlyFiles } from "./archive.mjs";
import { history } from "./breadth.mjs";
import { events } from "./filings.mjs";
import { replay } from "./intraday.mjs";
import { activeDesk } from "./active.mjs";
import { monitor } from "./monitor.mjs";
import { radar } from "./radar.mjs";
import { reference, compare, snapshot, headlines } from "./market-link.mjs";
const root = dirname(fileURLToPath(import.meta.url));
const assets = {
  "/": "index.html",
  "/studier": "studies.html",
  "/studies.mjs": "studies.mjs",
  "/events.mjs": "events.mjs",
  "/studies.css": "studies.css",
  "/bevakning": "watch.html",
  "/watch.mjs": "watch.mjs",
  "/watch.css": "watch.css",
  "/scenario.mjs": "scenario.mjs",
  "/ideer": "ideas.html",
  "/ideas.mjs": "ideas.mjs",
  "/decision.mjs": "decision.mjs",
  "/ideas.css": "ideas.css",
  "/produkt": "produkt.html",
  "/produkt.css": "produkt.css",
  "/produkt.mjs": "produkt.mjs",
  "/evidence-ui.mjs": "evidence-ui.mjs",
  "/guide.mjs": "guide.mjs",
  "/evidence.css": "evidence.css",
  "/ui.mjs": "ui.mjs",
  "/lab.mjs": "lab.mjs",
  "/overview.mjs": "overview.mjs",
  "/workspace.css": "workspace.css",
  "/profiles.mjs": "profiles.mjs",
  "/market.mjs": "market.mjs",
  "/charts.mjs": "charts.mjs",
  "/imports.mjs": "imports.mjs",
  "/style.css": "style.css",
  "/logo.svg": "logo.svg",
  "/exempel.csv": "exempel.csv",
};
const types = {
  mjs: "text/javascript",
  html: "text/html",
  svg: "image/svg+xml",
  css: "text/css",
  csv: "text/csv",
};
export async function serve({
  dir = resolve(root, "state"),
  port = 4371,
  market = process.env.AVANZA_MCP_DIR,
  ai = true,
  privateURL,
  allowedUser,
  news = createNews(),
  desktop = false,
  readProbe,
  bankConnect,
  protectAI,
  assistantFactory = assistant,
} = {}) {
  const hosted = privateURL !== undefined || allowedUser !== undefined;
  if (hosted) {
    check(
      /^https:\/\/[a-z\d][a-z\d-]+\.[a-z\d-]+\.ts\.net$/.test(privateURL || "") &&
        /^[a-z0-9._+@-]{3,254}$/i.test(allowedUser || ""),
      "Ange privat Tailscale-adress och ägare.",
    );
    market = null;
    ai = false;
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const linkedProject = join(dir, "market-root.txt");
  if (market === undefined && existsSync(linkedProject))
    market = readFileSync(linkedProject, "utf8").trim();
  if (desktop && market && (!isAbsolute(market) || !existsSync(join(market, "src", "market.ts"))))
    market = null;
  const connections = ai || hosted ? providers() : null;
  const db = engine(join(dir, "portfolio.sqlite"));
  const journal = hosted ? null : ideas(join(dir, "ideas.sqlite"));
  // Ett bakgrundsanrop får aldrig förbruka nästa manuella uppslag.
  const background = { loading: false, next: 0 };
  const manual = { loading: false, next: 0 };
  async function limited(read, channel = manual) {
    check(market, "Anslut Avanza MCP för att hämta kurser.");
    check(!channel.loading && Date.now() > channel.next, "Vänta minst en minut mellan uppslag.");
    channel.loading = true;
    channel.next = Date.now() + 60000;
    try {
      return await read();
    } finally {
      channel.loading = false;
    }
  }
  async function historyFor(stock) {
    let series;
    await limited(() =>
      reference(market, stock.id, true, (_, data) => {
        series = data;
      }),
    );
    return series;
  }
  const filename = join(dir, "host.json");
  const save = (p) => writeFileSync(filename, JSON.stringify(p), { mode: 0o600 });
  const profile = existsSync(filename) ? JSON.parse(readFileSync(filename, "utf8")) : newProfile();
  if (ai) save(profile);
  let origin, chat, owner, pending;
  // Ett separat app-id stannar i processen. Webbläsaren får enbart en kortlivad
  // kaka för återresan från OpenAI, aldrig appens rätt att ställa frågor.
  const nativeSession = desktop && !hosted && ai ? randomUUID() : null;
  const months = nativeSession ? monthlyFiles(dir) : null;
  const jobs = nativeSession
    ? (await import("./chat-job.mjs")).chatJobs(connections, () =>
        owner === nativeSession ? chat : null,
      )
    : null;
  const notices = nativeSession ? createNotices() : null;
  const marketList = nativeSession ? (await import("./stockholm.mjs")).stockList() : null;
  const active = nativeSession ? activeDesk({ root: market, dir }) : null;
  const hub = nativeSession
    ? (await import("./hub.mjs")).deskHub({
        root: market,
        models: providers(),
        notify: readProbe,
        connect: bankConnect,
        marketList,
        probe: !!readProbe,
        plan: () => (owner === nativeSession ? chat : null),
      })
    : null;
  let digest, planVault, restoring, outlook, strategies, research;
  let login,
    returnId,
    loginResult = "idle";
  function cancelLogin(status) {
    if (!login) return;
    if (pending === nativeSession) {
      chat.clear();
      pending = null;
    }
    login = null;
    returnId = null;
    loginResult = status;
  }
  function expireLogin() {
    if (login && login.expires <= Date.now()) cancelLogin("failed");
  }
  const studies = hosted ? null : radar(join(dir, "radar.sqlite"));
  const board = hosted
    ? null
    : monitor({
        store: studies,
        linked: !!market,
        available: () =>
          manual.loading ? Math.max(Date.now() + 1000, manual.next + 1) : manual.next + 1,
        read: (s, live) => limited(() => snapshot(market, s, live)),
      });
  const kit = nativeSession
    ? (await import("./analysis-kit.mjs")).analysisKit({
        root: market,
        models: connections,
        blocked: () => !!board?.busy() || manual.loading,
        onEvidence: (...args) => research?.evidence(...args),
      })
    : null;
  const app = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
    );
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    function json(body, status = 200) {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    }
    try {
      if (
        (hosted
          ? req.headers["tailscale-user-login"] !== allowedUser ||
            !["127.0.0.1:" + app.address().port, new URL(origin).host].includes(req.headers.host)
          : "http://" + req.headers.host !== origin) ||
        !req.url.startsWith("/") ||
        req.url.startsWith("//")
      )
        return json({}, 403);
      const { pathname, searchParams } = new URL(req.url, origin);
      const cookies = (req.headers.cookie || "").split(";").map((c) => c.trim());
      const session = cookies.find((c) => c.startsWith("seeberg_session="))?.split("=")[1];
      expireLogin();
      const mine = !!session && session === owner;
      if (req.method === "GET") {
        if (hosted && ["/ideer", "/bevakning", "/studier"].includes(pathname)) return json({}, 404);
        if (pathname === "/auth/desktop" && nativeSession && chat) {
          if (
            !login?.ticket ||
            login.ticket !== searchParams.get("ticket") ||
            (chat.status().connected && owner !== nativeSession)
          )
            return json({}, 403);
          login = { expires: Date.now() + 300000 };
          returnId = randomUUID();
          pending = nativeSession;
          res.setHeader(
            "Set-Cookie",
            "seeberg_return=" + returnId + "; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=300",
          );
          res.writeHead(303, { location: chat.start().url });
          return res.end();
        }
        if (pathname === "/auth/callback" && chat) {
          if (nativeSession && pending === nativeSession) {
            if (!returnId || !cookies.includes("seeberg_return=" + returnId)) return json({}, 403);
            const attempt = login;
            returnId = null;
            res.setHeader(
              "Set-Cookie",
              "seeberg_return=; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=0",
            );
            try {
              await chat.finish(searchParams);
              if (attempt === login) {
                owner = nativeSession;
                loginResult = "done";
                login = null;
                pending = null;
              }
            } catch {
              if (attempt === login) cancelLogin("failed");
            }
            res.writeHead(303, { location: "/auth/desktop-done" });
            return res.end();
          }
          let ok = false;
          try {
            check(session && session === pending, "Fel webbläsare.");
            await chat.finish(searchParams);
            owner = session;
            pending = null;
            ok = true;
          } catch {}
          res.writeHead(303, { location: ok ? "/#connected" : "/#failed" });
          return res.end();
        }
        if (
          !hosted &&
          pathname === "/desk" &&
          req.headers["x-terminal"] === "read" &&
          !req.headers.origin &&
          !req.headers["sec-fetch-site"]
        )
          return json(db.call("state"));
        if (pathname === "/auth/desktop-done" && nativeSession) {
          res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
          return res.end(
            "Gå tillbaka till Seeberg Terminal för att kontrollera anslutningen. Du kan stänga den här fliken.",
          );
        }
        const file = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
        const icon = /^\/icons\/[a-z0-9-]+\.svg$/.test(pathname);
        if (pathname === "/inter.woff2") {
          res.writeHead(200, {
            "Content-Type": "font/woff2",
            "Cache-Control": "private, max-age=86400",
          });
          return res.end(
            readFileSync(
              join(
                root,
                "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
              ),
            ),
          );
        }
        if (!file && !icon) return json({}, 404);
        const f = icon
          ? join(root, "node_modules/lucide-static", pathname)
          : join(root, "public", file);
        if (!existsSync(f)) return json({}, 404);
        res.writeHead(200, { "Content-Type": types[f.split(".").at(-1)] + "; charset=utf-8" });
        return res.end(readFileSync(f));
      }
      if (
        req.method !== "POST" ||
        !pathname.startsWith("/api/") ||
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json" ||
        req.headers["x-terminal"] !== "local"
      )
        return json({}, 403);
      let raw = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        raw += part;
        check(raw.length < 32768, "För stor förfrågan.");
      }
      const args = JSON.parse(raw),
        action = pathname.slice(5);
      check(args && typeof args === "object" && !Array.isArray(args), "Ogiltig förfrågan.");
      if (action === "state")
        return json({
          ...db.call("state"),
          hosted,
          ai: hosted
            ? {
                connected: false,
                models: [],
                choices: connections.list.filter((p) => p.kind === "copy"),
              }
            : chat && {
                ...(mine ? chat.status() : { connected: false, models: [] }),
                choices: connections.list,
              },
          linked: !!market,
        });
      if (
        hosted &&
        (["ask", "models", "signin", "signout", "reference", "research", "news"].includes(action) ||
          (action === "prepare" && args.provider !== "copy"))
      )
        return json({ error: "Webbläget stöder endast kopiering av underlag." }, 403);
      if (action.startsWith("studies/")) {
        if (!studies) return json({}, 403);
        if (
          action === "studies/insider" &&
          Object.keys(args).length === 1 &&
          typeof args.id === "string"
        )
          return json(await studies.register.page(args.id));
        if (action === "studies/shorts" && Object.keys(args).length === 0)
          return json(await studies.register.refresh());
        if (
          action !== "studies/view" ||
          Object.keys(args).some((k) => k !== "month") ||
          ("month" in args && !(typeof args.month === "string" && /^\d{4}-\d\d$/.test(args.month)))
        )
          return json({}, 400);
        const info = studies.view();
        return json({
          history: history(archive(dir), args.month),
          shorts: studies.register.view(),
          events: events(studies.histories(), Date.now()),
          combined: info.combined,
          until: info.forward?.dates.at(-1),
          canLock:
            info.forward?.day === "2026-12-28" &&
            info.ready.length === 10 &&
            Date.now() < Date.parse("2026-12-28T23:00:00Z"),
          recordings: studies.recordings(),
          examples: ["normal", "limited", "stale"].map(replay),
        });
      }
      if (action.startsWith("board/")) {
        if (!board) return json({ error: "Bevakning finns bara lokalt." }, 403);
        return json(await board.handle(action.slice(6), args));
      }
      if (action.startsWith("ideas/")) {
        if (!journal) return json({ error: "Idéer finns bara lokalt." }, 403);
        if (action === "ideas/begin") return json(await journal.begin(args, historyFor));
        if (action === "ideas/answer") return json(journal.finish(args));
        if (action === "ideas/market") {
          check(Object.keys(args).length === 0, "Urvalet är låst.");
          return json(await limited(() => compare(market)));
        }
        let count = 0;
        if (action === "ideas/resolve") {
          const stock = journal.lookup(args);
          count = journal.settle(stock, await historyFor(stock));
        } else if (action === "ideas/register") journal.register(args);
        else check(action === "ideas/view" && Object.keys(args).length === 0, "Okänd åtgärd.");
        return json({ ...journal.view(), linked: !!market, count });
      }
      if (action === "signin" && chat) {
        check(!restoring && !planVault?.has(), "Hantera den sparade anslutningen i terminalen.");
        check(!chat.status().connected || mine, "En annan session är redan aktiv.");
        check(!login, "En anslutning pågår i appen.");
        pending = randomUUID();
        res.setHeader(
          "Set-Cookie",
          "seeberg_session=" + pending + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=4200",
        );
        return json(chat.start());
      }
      if (action === "signout" && chat && mine) {
        owner = null;
        res.setHeader("Set-Cookie", "seeberg_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
        if (nativeSession && session === nativeSession) {
          digest?.clear();
          jobs?.clear();
          connections.clearReviews();
          return json(chat.disconnect ? await chat.disconnect(planVault) : chat.clear());
        }
        return json(chat.clear());
      }
      if (action === "prepare" && connections)
        return json(connections.prepare(db.call("state"), args));
      if (action === "models" && connections) return json(await connections.models(args.provider));
      if (action === "ask" && connections)
        return json(await connections.complete(args, mine ? chat : null));
      if (action === "news") {
        check(Object.keys(args).length === 0, "Nyhetskällorna är förvalda.");
        return json(await news());
      }
      if (action === "reference" || action === "research") {
        return json(
          await limited(() => reference(market, args.id, action === "research", journal.settle)),
        );
      }
      return json(db.call(action, args));
    } catch (err) {
      return json(
        {
          error:
            err instanceof Problem
              ? err.message
              : err instanceof ZodError
                ? "Kontrollera val och belopp."
                : "Begäran kunde inte slutföras.",
        },
        400,
      );
    }
  });
  try {
    await new Promise((ok, fail) => app.once("error", fail).listen(port, "127.0.0.1", ok));
  } catch (e) {
    board?.close();
    journal?.close();
    db.close();
    throw e;
  }
  origin = privateURL || "http://127.0.0.1:" + app.address().port;
  if (ai) chat = assistantFactory({ origin, profile, save });
  if (nativeSession) {
    try {
      strategies = (await import("./strategy-lab.mjs")).strategyLab({
        file: join(dir, "strategies.sqlite"),
        marketList,
        onObservation: (list) => research?.observe(list),
        onDecision: (point) => research?.decision(point),
      });
    } catch {
      // Låt övriga arbetsytor fungera även om laboratoriets fil är låst.
    }
    try {
      research = (await import("./insights.mjs")).insights({
        file: join(dir, "insights.sqlite"),
        archive: strategies ? join(dir, "strategies.sqlite") : undefined,
        models: providers(),
        session: () => (owner === nativeSession ? chat : null),
        recap: () => digest?.recap(),
      });
    } catch {
      /* En separat analysfil får inte stoppa ett redan låst prov. */
    }
    try {
      outlook = (await import("./outlook-store.mjs")).lab({ file: join(dir, "outlook.sqlite") });
    } catch {
      /* Om en lokal fil är skadad ska resten av terminalen fungera. */
    }
    if (protectAI)
      planVault = (await import("./plan-store.mjs")).planStore(dir, profile, protectAI);
    const restore = async () => {
      check(
        !login && !pending && (!owner || owner === nativeSession) && !restoring,
        "En annan inloggning pågår.",
      );
      restoring = true;
      try {
        await chat.restore(planVault);
        owner = nativeSession;
      } finally {
        restoring = false;
      }
    };
    const forget = async () => {
      check(
        !restoring && !pending && (!owner || owner === nativeSession),
        "Vänta på pågående anslutning.",
      );
      owner = null;
      jobs.clear();
      connections.clearReviews();
      return chat.disconnect ? chat.disconnect(planVault) : chat.clear();
    };
    try {
      digest = (await import("./briefing.mjs")).briefing({
        file: join(dir, "briefing.sqlite"),
        onNews: (events) => research?.news(events),
        models: providers(),
        session: () => (owner === nativeSession ? chat : null),
        store: planVault,
        restore,
        forget,
      });
    } catch {
      /* En felaktig översiktsfil får inte slå ut marknadsdata. */
    }
  }
  const timer = setInterval(() => {
    expireLogin();
    board?.tick().catch(() => console.error("Kontrollera lagringen av bevakningen."));
    try {
      db.call("state");
    } catch {
      console.error("Pausad kontroll. Verifiera klocka och lagring.");
    }
  }, 1000);
  return {
    origin,
    local: "http://127.0.0.1:" + app.address().port,
    async desktopCall(action, args) {
      check(nativeSession && chat, "Skrivbordsläge saknas.");
      if (action === "studies/files") return months(args);
      if (action.startsWith("insights/")) {
        check(research, "Analysfilen kan inte öppnas. Kontrollera datamappen.");
        return research.handle(action.slice(9), args);
      }
      if (action.startsWith("lab/")) {
        check(strategies, "Laboratoriet kan inte öppnas. Kontrollera datamappen.");
        return strategies.handle(action.slice(4), args);
      }
      if (action === "chat/context" || action === "chat/prepare")
        return kit.handle(action.slice(5), args);
      if (action.startsWith("chat/")) return jobs.handle(action.slice(5), args);
      if (action.startsWith("outlook/")) {
        check(outlook, "Modelltestet kunde inte öppnas. Kontrollera datamappen.");
        return outlook.handle(action.slice(8), args);
      }
      if (action.startsWith("brief/")) {
        check(digest, "Översikten kan inte läsas. Kontrollera lokal lagring.");
        return digest.handle(action.slice(6), args);
      }
      const capture = async (read) => {
        const value = await read;
        kit.record(action, value);
        if (action === "stockholm") {
          strategies?.capture(value);
          research?.observe(value);
          outlook?.record(value);
        }
        if (digest) digest.record(action, value, args);
        return value;
      };
      if (action === "stockholm") {
        check(Object.keys(args).length === 0, "Bara svenska aktier stöds.");
        return capture(marketList());
      }
      if (action === "notices") {
        check(Object.keys(args).length === 0, "Förvalda källor krävs.");
        return capture(notices());
      }
      if (action === "headlines") {
        check(!board?.busy(), "Bevakning pågår. Rubrikerna väntar tills passet är slut.");
        check(!manual.loading, "Ett uppslag pågår. Rubrikerna hämtas vid nästa kontroll.");
        return capture(limited(() => headlines(market, args, { marketList }), background));
      }
      if (action === "hub/instrument") return capture(hub.handle("instrument", args));
      if (action.startsWith("hub/")) return hub.handle(action.slice(4), args);
      if (action.startsWith("active/")) return active.handle(action.slice(7), args);
      expireLogin();
      if (action === "cancelLogin") {
        cancelLogin("idle");
        return { status: loginResult };
      }
      if (action === "signin") {
        check(
          !restoring && !planVault?.has(),
          "Använd eller ta bort sparad anslutning i Översikt.",
        );
        check(!login, "En anslutning pågår redan.");
        check(!chat.status().connected, "En anslutning är redan aktiv.");
        login = { ticket: randomUUID(), expires: Date.now() + 60000 };
        loginResult = "waiting";
        return { ticket: login.ticket };
      }
      if (action === "loginStatus") {
        return {
          status: loginResult,
          ...(owner === nativeSession ? chat.status() : { connected: false, models: [] }),
        };
      }
      if (action === "signout") loginResult = "idle";
      check(/^[a-z]+(?:\/[a-z]+)?$/.test(action), "Okänd åtgärd.");
      const r = await fetch(origin + "/api/" + action, {
        method: "POST",
        headers: {
          Origin: origin,
          "X-Terminal": "local",
          "Content-Type": "application/json",
          Cookie: "seeberg_session=" + nativeSession,
        },
        body: JSON.stringify(args),
        redirect: "error",
        signal: AbortSignal.timeout(80000),
      });
      const value = await r.json();
      check(r.ok, value.error ?? "Kunde inte läsa svaret.");
      if (action === "state" && value.ai) value.ai.remembered = !!planVault?.has();
      if (action === "news") digest?.record(action, value);
      if (action === "studies/shorts" || action === "studies/insider")
        research?.filings(action, value);
      return value;
    },
    close() {
      jobs?.clear();
      outlook?.close();
      research?.close();
      strategies?.close();
      digest?.close();
      clearInterval(timer);
      app.close();
      board?.close();
      journal?.close();
      db.close();
      return Promise.all([active?.close(), hub?.close()]);
    },
  };
}
if (import.meta.main) {
  const app = await serve({
    port: Number(process.env.PORT || 4371),
    privateURL: process.env.SEEBERG_PRIVATE_URL,
    allowedUser: process.env.SEEBERG_OWNER,
    ai: process.env.LOCAL_AI !== "off",
  });
  console.log("Seeberg Terminal · Endast simulering · " + app.origin);
  for (const sig of ["SIGTERM", "SIGINT"])
    process.on(sig, () => {
      app.close();
      process.exit();
    });
}
