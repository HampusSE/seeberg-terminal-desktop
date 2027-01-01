import { check, Problem } from "./simulation.mjs";

// En enda pågående fråga i skrivbordsprocessen. Bara start får anropa leverantören.
export function chatJobs(connections, session, timeout = 180000) {
  let job;
  function finish(task, state, error = "") {
    if (task !== job || !task.controller) return;
    clearTimeout(task.timer);
    const ctrl = task.controller;
    task.controller = null;
    task.state = state;
    task.error = error;
    if (state !== "done") ctrl.abort();
  }
  async function run(task, args) {
    try {
      const { answer } = await connections.complete(args, session(), {
        signal: task.controller.signal,
        onText(delta) {
          if (job !== task || !task.controller) return;
          check(task.text.length + delta.length <= 64000, "För långt svar.");
          task.text += delta;
          if (task.text.trim()) task.state = "writing";
        },
      });
      if (job !== task || !task.controller) return;
      check(
        typeof answer === "string" && answer.trim() && answer.length <= 64000,
        "Ofullständigt svar.",
      );
      task.text = answer;
      finish(task, "done");
    } catch (e) {
      finish(
        task,
        "error",
        e instanceof Problem
          ? e.message
          : "Kontakten bröts. Kontrollera anslutningen och granska frågan igen.",
      );
    }
  }
  return {
    handle(action, args) {
      check(
        ["start", "poll", "stop"].includes(action) &&
          typeof args?.uid === "string" &&
          /^[0-9a-f-]{36}$/.test(args.uid) &&
          Object.keys(args).every((k) => k === "uid" || (k === "key" && action === "start")) &&
          (args.key === undefined || (typeof args.key === "string" && args.key.length <= 2048)),
        "Ogiltig chattförfrågan.",
      );
      if (action === "start" && job?.uid !== args.uid) {
        check(!job?.controller, "En annan fråga väntar redan på svar.");
        const task = {
          uid: args.uid,
          controller: new AbortController(),
          state: "waiting",
          text: "",
          error: "",
        };
        job = task;
        task.timer = setTimeout(
          () =>
            finish(
              task,
              "error",
              "Svaret tog mer än tre minuter. Granska frågan innan du försöker igen.",
            ),
          timeout,
        );
        task.timer.unref();
        void run(task, args);
      }
      check(job?.uid === args.uid, "Frågan är inte längre aktiv.");
      if (action === "stop") finish(job, "cancelled");
      const { state, text, error } = job;
      return { state, text, error };
    },
    clear() {
      if (job) finish(job, "cancelled");
      job = undefined;
    },
  };
}
