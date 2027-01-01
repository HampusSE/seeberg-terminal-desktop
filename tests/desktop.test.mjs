import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "../server.mjs";
import { windowFor } from "../public/decision.mjs";

async function fixture(t, desktop = true) {
  const dir = mkdtempSync(join(tmpdir(), "seeberg-desktop-"));
  let connected = false;
  const questions = [];
  const app = await serve({
    dir,
    port: 0,
    desktop,
    market: null,
    assistantFactory: () => ({
      status: () => ({ connected, models: connected ? [{ slug: "test", label: "Test" }] : [] }),
      start: () => ({ url: "https://example.invalid/" }),
      finish: async (params) => {
        if (params.get("code") !== "ok") throw Error("Avbrutet");
        connected = true;
      },
      clear: () => {
        connected = false;
        return { connected };
      },
      ask: async (args) => {
        assert.ok(connected);
        questions.push(args);
        return { answer: "Provsvar" };
      },
    }),
  });
  t.after(() => {
    app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const get = (path, cookie = "") =>
    fetch(app.local + path, { redirect: "manual", headers: { Cookie: cookie } });
  const post = async (path, args = {}, cookie = "") =>
    fetch(app.local + "/api/" + path, {
      method: "POST",
      headers: {
        Origin: app.origin,
        "X-Terminal": "local",
        "Content-Type": "application/json",
        Cookie: cookie,
      },
      body: JSON.stringify(args),
    });
  const call = (action, args = {}) => app.desktopCall(action, args);
  const start = async () => {
    const { ticket } = await call("signin");
    const path = "/auth/desktop?ticket=" + ticket;
    const redirect = await get(path);
    assert.equal(redirect.status, 303);
    assert.equal(redirect.headers.get("location"), "https://example.invalid/");
    assert.equal((await get(path)).status, 403);
    const value = redirect.headers.get("set-cookie");
    assert.match(value, /HttpOnly/);
    assert.match(value, /Path=\/auth;/);
    assert.doesNotMatch(value, /seeberg_session/);
    return value.split(";")[0];
  };
  return { get, post, call, start, questions };
}
test("Appen granskar, skickar en gång och delar inte AI-behörighet med webbläsaren", async (t) => {
  const { call, get, post, start, questions } = await fixture(t);
  const cookie = await start();
  const callback = "/auth/callback?code=ok";
  assert.equal((await get(callback)).status, 403);
  assert.equal((await call("loginStatus")).status, "waiting");
  const response = await get(callback, cookie);
  assert.equal(response.headers.get("location"), "/auth/desktop-done");
  assert.match(response.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal((await call("loginStatus")).connected, true);
  assert.equal((await call("state")).ai.connected, true);
  assert.equal((await (await post("state", {}, cookie)).json()).ai.connected, false);
  const input = {
    id: "VOLV B",
    model: "test",
    provider: "chatgpt",
    preset: "earnings",
    sources: "Lokalt rapportprov",
    question: "Vad har ändrats?",
  };
  const inaccessible = await call("prepare", input);
  assert.equal((await post("ask", { uid: inaccessible.uid }, cookie)).status, 400);
  const { text, uid } = await call("prepare", input);
  assert.ok(text.includes(input.sources));
  assert.deepEqual(questions, []);
  assert.deepEqual(await call("ask", { uid }), { answer: "Provsvar" });
  assert.equal(questions[0].prompt, text);
  await assert.rejects(call("ask", { uid }));
  assert.equal(questions.length, 1);
  await call("signout");
  assert.equal((await call("state")).ai.connected, false);
});
test("En avbruten eller nekad inloggning lämnar plats för ett nytt försök", async (t) => {
  const { call, start, get } = await fixture(t);
  const cookie = await start();
  await assert.rejects(call("signin"));
  await call("cancelLogin");
  assert.notEqual(
    (await get("/auth/callback?code=ok", cookie)).headers.get("location"),
    "/auth/desktop-done",
  );
  assert.equal((await call("loginStatus")).status, "idle");
  const next = await start();
  assert.equal((await get("/auth/callback?code=ok", cookie)).status, 403);
  await get("/auth/callback?error=denied", next);
  assert.equal((await call("loginStatus")).status, "failed");
  const retry = await start();
  await get("/auth/callback?code=ok", retry);
  assert.equal((await call("loginStatus")).status, "done");
});
test("Biljett och retur upphör även när användaren stänger webbläsaren", async (t) => {
  const { get, call, start } = await fixture(t);
  const time = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: time });
  const { ticket } = await call("signin");
  t.mock.timers.setTime(time + 61000);
  assert.equal((await get("/auth/desktop?ticket=" + ticket)).status, 403);
  assert.equal((await call("loginStatus")).status, "failed");
  const cookie = await start();
  t.mock.timers.setTime(time + 362000);
  await get("/auth/callback?code=ok", cookie);
  const result = await call("loginStatus");
  assert.equal(result.connected, false);
  assert.equal(result.status, "failed");
});
test("En vanlig webbserver saknar skrivrätt via appens ingång", async (t) => {
  const { get, call } = await fixture(t, false);
  await assert.rejects(call("signin"));
  await assert.rejects(call("preview"));
  assert.equal((await get("/auth/desktop?ticket=wrong")).status, 404);
});
test("Simulator, bevakning, journal och analys delar en lokal arbetsmapp", async (t) => {
  const { call, questions } = await fixture(t);
  const [board, ideas, studies, plan] = await Promise.all([
    call("board/view"),
    call("ideas/view"),
    call("studies/view"),
    call("prepare", { id: "VOLV B", provider: "copy", preset: "company" }),
  ]);
  assert.equal(board.linked, false);
  assert.equal(ideas.linked, false);
  assert.equal(studies.examples.length, 3);
  assert.match(plan.text, /VOLV B/);
  assert.deepEqual(questions, []);
  const intent = await call("preview", {
    id: "VOLV B",
    broker: "Avanza",
    side: "buy",
    qty: 1,
    limit: null,
  });
  assert.equal((await call("confirm", intent)).waiting, false);
  assert.equal((await call("confirm", intent)).duplicate, true);
  const dates = windowFor(ideas.today, 5);
  if (dates) {
    const idea = {
      request: randomUUID(),
      id: "VOLV B",
      thesis: "En avgränsad testidé",
      against: "Svagare utveckling",
      source: "Lokalt prov",
      buy: true,
      start: dates[0],
      end: dates.at(-1),
      horizon: 5,
      prob: 65,
      ai: null,
      budget: 1000000,
      fee: 100,
      bps: 5,
    };
    await call("ideas/register", idea);
    assert.ok(JSON.stringify(await call("ideas/view")).includes(idea.thesis));
    assert.ok(!JSON.stringify(await call("state")).includes(idea.thesis));
  }
  await assert.rejects(call("../api/state"));
});

test("Genvägar från en rapport behåller aktiens id och skickar externa länkar separat", () => {
  const location = new URL("http://tauri.localhost/studio/watch.html");
  const routes = [],
    links = [],
    shortcuts = [];
  const host = {
    go: (...args) => routes.push(args),
    link: (url) => links.push(url),
    shortcut: (key) => shortcuts.push(key),
  };
  const frame = { terminal: host, dataset: { mode: "dark" }, hidden: false };
  const window = { frameElement: frame, dispatchEvent() {} };
  const document = new EventTarget();
  document.documentElement = { dataset: {} };
  document.hidden = false;
  const source = readFileSync(new URL("../desktop/studio/link.mjs", import.meta.url), "utf8");
  runInNewContext(source, {
    URL,
    Event,
    window,
    document,
    location,
    MutationObserver: class {
      observe() {}
    },
  });
  function click(href) {
    const link = { href: new URL(href, location).href, download: "", hasAttribute: () => false };
    document.closest = () => link;
    const event = new Event("click", { cancelable: true });
    document.dispatchEvent(event);
    assert.ok(event.defaultPrevented);
  }
  click("/ideer#ny.5269");
  click("/studio/ideer#ny.5247");
  click("/#kallor-5269");
  click("/bevakning#reports");
  click("https://example.invalid/ideer#ny.5431");
  assert.deepEqual(routes, [["idea", "5269"], ["idea", "5247"], ["sources", "5269"], ["reports"]]);
  assert.deepEqual(links, ["https://example.invalid/ideer#ny.5431"]);
  const event = Object.assign(new Event("keydown", { cancelable: true }), {
    key: "8",
    altKey: true,
  });
  document.dispatchEvent(event);
  assert.ok(event.defaultPrevented);
  assert.deepEqual(shortcuts, ["8"]);
  assert.equal(window.seeberg.hidden(), false);
  frame.hidden = true;
  assert.equal(window.seeberg.hidden(), true);
});
