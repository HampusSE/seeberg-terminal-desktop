import test from "node:test";
import assert from "node:assert/strict";
import { embeddedConnection, nativePort } from "../embedded.mjs";
import { deskHub } from "../hub.mjs";
import { setImmediate as later } from "node:timers/promises";
function setup(t, config = {}) {
  const actions = [];
  const seen = [];
  const accounts = [
    { id: "10011", name: { userDefinedName: "Valt" }, type: "ISK" },
    { id: "10022", name: { userDefinedName: "Annat" }, type: "ISK" },
  ];
  const m = {
    stock: {
      newChrome: () => {
        throw Error("Separat fönster");
      },
    },
    read: {
      snapshot: (a, h) => ({ a, h }),
      selectedPortfolios: async (api, select) => {
        assert.deepEqual(api, { a: { ok: true }, h: { ok: true } });
        const chosen = await select(accounts, new Map());
        return chosen.map(({ id }) => ({ id, portfolio: {} }));
      },
    },
    projection: {
      project: (a, extras) => ({
        accounts: a.map((_, i) => ({
          account: "K" + (i + 1),
          cashSek: 1234,
          totalSek: 1234,
          holdingsSek: 0,
          count: 0,
        })),
        positions: [],
        ...extras,
      }),
      historyRows: (_, ids) => {
        assert.deepEqual(ids, ["10011"]);
        return { rows: [] };
      },
    },
    lists: { parseLists: () => ({ lists: [{ id: "L1", books: ["12345"] }] }) },
  };
  let current,
    time = Date.now(),
    attempts = 0;
  const pipe = {
    async call(x) {
      actions.push(x);
      if (x.cmd === "login") return { signed: true };
      if (x.cmd === "read") {
        current = x;
        if (x.kind === "overview") attempts++;
      }
      if (x.cmd === "poll") {
        assert.equal(current.ticket, x.ticket);
        if (config.navigation) return { navigation: config.navigation };
        if (current.kind === "overview" && attempts <= config.missing)
          return config.empty
            ? { items: [{ key: "accounts", status: 200, data: { accounts: [] } }] }
            : { navigation: "loaded" };
        const key = { overview: "accounts", holdings: "holdings" }[current.kind] ?? current.kind;
        return { items: [{ key, status: config.denied === key ? 403 : 200, data: { ok: true } }] };
      }
      return true;
    },
  };
  const hub = deskHub({
    root: "mock",
    clock: () => time,
    load: async () => m,
    notify: (code) => seen.push(code),
    connect: embeddedConnection(pipe, {
      wait: async (ms) => {
        time += ms;
      },
      clock: () => time,
    }),
  });
  t.after(() => hub.close());
  const call = (cmd, data = {}) => hub.handle(cmd, data);
  async function connect() {
    const { token } = await call("review", {
      lists: !!config.lists,
      history: !!config.history,
      minutes: 15,
    });
    const { id } = await call("connect", { token });
    await later();
    if ((await call("status")).state === "select") {
      await call("select", { id, indices: [0] });
      await later();
    }
    return id;
  }
  return { actions, seen, call, connect };
}
test("Den privata kanalen håller isär samtidiga svar och ignorerar gamla svar", async () => {
  const sent = [];
  const port = nativePort((s) => sent.push(JSON.parse(s)));
  const a = port.call({ cmd: "poll" }),
    b = port.call({ cmd: "end-read" });
  port.accept({ bank: sent[1].bank, ok: true, value: 1 });
  port.accept({ bank: sent[1].bank, ok: true, value: 2 });
  port.accept({ bank: sent[0].bank, ok: false });
  await assert.rejects(a);
  assert.equal(await b, 1);
});
test("Inbyggd inloggning delar bara valt konto och använder en enda session vid ny läsning", async (t) => {
  const { call, actions, seen, connect } = setup(t, { lists: true, history: true });
  await connect();
  let status = await call("status");
  assert.equal(status.state, "ready");
  assert.deepEqual(status.portfolio.transactions, []);
  assert.equal(status.portfolio.lists[0].books[0], "12345");
  assert.equal(status.portfolio.accounts[0].bankId, "10011");
  assert.doesNotMatch(JSON.stringify(status), /10022|Annat/);
  await call("refresh");
  await later();
  assert.equal((await call("status")).portfolio.accounts[0].name, "Valt");
  assert.equal(actions.filter((a) => a.cmd === "login").length, 1);
  assert.ok(seen.includes("embedded_signed"));
  assert.deepEqual(
    actions.filter((x) => x.cmd === "read").map((x) => x.kind),
    Array(2).fill(["overview", "holdings", "history", "lists"]).flat(),
  );
  assert.equal(new Set(actions.map((x) => x.session)).size, 1);
  assert.equal(
    actions.some((x) => x.cmd === "show"),
    false,
  );
  await call("close");
  assert.equal(actions.at(-1).cmd, "close");
  assert.equal((await call("status")).portfolio, undefined);
});
test("Bankärendet kräver ett eget val. Tillbaka ger kvarvarande kontobild utan betalningsdata", async (t) => {
  const { call, actions, connect } = setup(t);
  const id = await connect();
  assert.deepEqual(
    actions.filter((x) => x.cmd === "read").map((x) => x.kind),
    ["overview", "holdings"],
  );
  await assert.rejects(call("bank-page", { id, page: "deposit", amount: 40 }));
  for (const page of [
    "deposit",
    "overview",
    "holdings",
    "transactions",
    "lists",
    "monthly",
    "goals",
    "screen",
    "savings",
  ]) {
    await call("bank-page", { id, page });
    assert.equal((await call("status")).panel, page);
    await assert.rejects(call("bank-page", { id, page }));
    await assert.rejects(call("refresh"));
    assert.equal((await call("return", { id })).panel, null);
  }
  assert.equal(actions.filter((x) => x.cmd === "show").length, 9);
  assert.doesNotMatch(JSON.stringify(actions), /10011|1234\.00|Valt|amount/);
});
test("Nekade konton avbryter och nekat tillval förblir okänt", async (t) => {
  const blocked = setup(t, { denied: "accounts" });
  await blocked.connect();
  assert.equal((await blocked.call("status")).portfolio, undefined);
  assert.equal(blocked.actions.at(-1).cmd, "close");
  const partial = setup(t, { denied: "lists", lists: true });
  await partial.connect();
  assert.equal((await partial.call("status")).portfolio.lists, null);
});

test("Försenad kontoöversikt får ett nytt läsförsök i samma session", async (t) => {
  const { call, actions, seen, connect } = setup(t, { missing: 1 });
  await connect();
  assert.equal((await call("status")).state, "ready");
  assert.deepEqual(
    actions.filter((x) => x.cmd === "read").map((x) => x.kind),
    ["overview", "overview", "holdings"],
  );
  assert.ok(seen.includes("read_loaded") && seen.includes("read_repeat"));
  assert.equal(actions.filter((x) => x.cmd === "login").length, 1);
});

test("Tom lista ger nytt kontoval utan nytt BankID först när kontosvaret är användbart", async (t) => {
  const { call, actions, seen, connect } = setup(t, { missing: 2, empty: true });
  const id = await connect();
  const status = await call("status");
  assert.equal(status.state, "retryOverview");
  assert.equal(status.portfolio, undefined);
  assert.ok(seen.includes("read_empty"));
  await assert.rejects(call("retry", { id: crypto.randomUUID() }));
  await call("retry", { id });
  await assert.rejects(call("retry", { id }));
  await later();
  assert.equal((await call("status")).state, "select");
  await call("select", { id, indices: [1] });
  await later();
  assert.equal((await call("status")).portfolio.accounts[0].bankId, "10022");
  assert.equal(actions.filter((x) => x.cmd === "login").length, 1);
  assert.equal(actions.filter((x) => x.cmd === "begin").length, 1);
});

test("Omdirigering och blockering stänger utan att upprepa anropet", async (t) => {
  for (const navigation of ["expired", "blocked"]) {
    const { call, actions, seen, connect } = setup(t, { navigation });
    await connect();
    const status = await call("status");
    assert.equal(status.state, navigation === "expired" ? "closed" : "failed");
    if (navigation === "blocked") assert.equal(status.lastStep, "overview");
    assert.equal(actions.filter((x) => x.cmd === "read").length, 1);
    assert.ok(seen.includes("read_" + navigation));
    assert.equal(actions.at(-1).cmd, "close");
  }
});
