import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick, setTimeout as wait } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { collect } from "../chat.mjs";
import { chatJobs } from "../chat-job.mjs";
import { providers } from "../providers.mjs";

test("texten visas i delar även med kluven UTF-8. Metadata och verktyg stannar utanför", async () => {
  const data = [
    { type: "response.reasoning.delta", delta: "privat" },
    { type: "response.output_text.delta", delta: "Ö" },
    { type: "response.function_call_arguments.delta", delta: "privat" },
    { type: "response.output_text.delta", delta: "vning" },
    { type: "response.completed" },
  ]
    .map((e) => "data: " + JSON.stringify(e) + "\r\n\r\n")
    .join("");
  const bytes = new TextEncoder().encode(data);
  const body = new ReadableStream({
    start(c) {
      for (const b of bytes) c.enqueue(Uint8Array.of(b));
      c.close();
    },
  });
  const visible = [];
  assert.equal(await collect(body, (s) => visible.push(s)), "Övning");
  assert.deepEqual(visible, ["Ö", "vning"]);
  await assert.rejects(collect(new Response(data.repeat(2)).body));
  await assert.rejects(collect(new Response(data.replace("Ö", "A".repeat(64001))).body));
});

function setup(timeout = 15000) {
  const connections = providers();
  let calls = 0,
    stream,
    resolve,
    reject;
  const plan = {
    ask: async (args, ctx, opts) => {
      calls++;
      stream = opts;
      return new Promise((ok, bad) => {
        resolve = ok;
        reject = bad;
      });
    },
  };
  const jobs = chatJobs(connections, () => plan, timeout);
  const prepare = () =>
    connections.prepare(null, { provider: "chatgpt", model: "test" }, "godkänt").uid;
  const uid = prepare();
  const run = (action, args = {}) => jobs.handle(action, { uid, ...args });
  return {
    jobs,
    run,
    prepare,
    send: (s) => stream.onText(s),
    aborted: () => stream.signal.aborted,
    calls: () => calls,
    finish: () => resolve({ answer: "Test" }),
    fail: () => reject(Error("känsligt")),
  };
}
test("granskad fråga skickas en gång. Pollning kräver rätt id och avslöjar ingen nyckel", async () => {
  const t = setup();
  assert.equal(t.run("start").state, "waiting");
  assert.equal(t.run("start").state, "waiting");
  assert.throws(() => t.run("start", { uid: t.prepare() }));
  assert.throws(() => t.run("poll", { uid: randomUUID() }));
  assert.throws(() => t.run("stop", { key: "x" }));
  assert.throws(() => t.run("order"));
  t.send("Te");
  assert.deepEqual(t.run("poll"), { text: "Te", state: "writing", error: "" });
  t.send("st");
  t.finish();
  await tick();
  assert.equal(t.run("poll").state, "done");
  assert.equal(t.run("stop").state, "done");
  assert.equal(t.run("start").text, "Test");
  assert.equal(t.calls(), 1);
  t.jobs.clear();
  assert.throws(() => t.run("poll"));
  t.run("start");
  await tick();
  assert.equal(t.run("poll").state, "error");
  assert.equal(t.calls(), 1);
});
test("stopp fryser delsvaret och kopplar bort försenade textdelar", async () => {
  const t = setup();
  t.run("start");
  t.send("Te");
  t.run("stop");
  assert.ok(t.aborted());
  t.send("st");
  t.finish();
  await tick();
  assert.deepEqual(t.run("poll"), { text: "Te", state: "cancelled", error: "" });
});
test("fel visar aldrig råa undantag. Frånkoppling avbryter och tar bort svaret", async () => {
  const t = setup();
  t.run("start");
  t.send("Te");
  t.fail();
  await tick();
  const r = t.run("poll");
  assert.equal(r.state, "error");
  assert.equal(r.text, "Te");
  assert.doesNotMatch(r.error, /känsligt/);
  const u = setup();
  u.run("start");
  u.jobs.clear();
  assert.ok(u.aborted());
  u.finish();
  await tick();
  assert.throws(() => u.run("poll"));
});
test("tidsgränsen avbryter utan att försöka igen", async () => {
  const t = setup(5);
  t.run("start");
  await wait(25);
  assert.equal(t.run("poll").state, "error");
  assert.ok(t.aborted());
  assert.equal(t.calls(), 1);
  t.finish();
});
test("andra leverantörer får samma stoppsignal utan att starta om frågan", async () => {
  let seen;
  const models = providers({
    request: (_, options) => {
      seen = options.signal;
      return new Promise((_, reject) => seen.addEventListener("abort", () => reject(Error())));
    },
  });
  const { uid } = models.prepare(null, { provider: "ollama", model: "test" }, "lokalt test");
  const j = chatJobs(models, () => null);
  j.handle("start", { uid });
  assert.equal(seen.aborted, false);
  j.handle("stop", { uid });
  await tick();
  assert.ok(seen.aborted);
  assert.equal(j.handle("poll", { uid }).state, "cancelled");
});
