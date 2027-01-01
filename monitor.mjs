import { randomUUID } from "node:crypto";
import { z } from "zod";
import { check, Problem } from "./simulation.mjs";
import { panel } from "./trial.mjs";
import { openWindow, inspect, advance, startTest, stopTest } from "./intraday.mjs";
const pick = z.enum(panel.map((s) => s.book));
const plan = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("news"), rounds: z.union([z.literal(1), z.literal(3)]) }),
  z.strictObject({ kind: z.literal("live"), book: pick }),
]);
const ticket = z.strictObject({ ticket: z.string().uuid() });

export function monitor({ store, read, available, linked, now = Date.now }) {
  let preview,
    job,
    working = false,
    closed = false;
  const finish = (j, reason) => {
    j.finished = now();
    j.reason = reason;
    if (j.test && !j.test.closed) stopTest(j.test, reason);
    store.note(j);
  };
  const view = () => ({
    ...store.view(),
    linked,
    job: job ?? store.last(),
    now: now(),
    readyAt: available(),
    canTry: openWindow(now(), 13),
  });
  function prepare(raw) {
    check(linked, "Anslut den lokala marknadsservern först.");
    check(!job || job.finished, "Ett prov är redan aktivt.");
    const p = plan.parse(raw);
    if (p.kind === "live")
      check(
        openWindow(now(), 13),
        "Välj en tid under kontinuerlig handel med utrymme för hela provet.",
      );
    const picks = p.kind === "news" ? panel.map((s) => s.book) : [p.book];
    preview = {
      ...p,
      ticket: randomUUID(),
      expires: now() + 120000,
      books: picks,
      maximum: p.kind === "news" ? picks.length * p.rounds : 12,
    };
    return preview;
  }
  function start(raw) {
    const { ticket: id } = ticket.parse(raw);
    if (job?.ticket === id) return view();
    check(
      !working && (!job || job.finished) && preview?.ticket === id && now() < preview.expires,
      "Granska upplägget på nytt.",
    );
    const live = preview.kind === "live";
    const began = now();
    if (live)
      check(
        openWindow(began, 13) && began >= available(),
        "Kontrollera tid och väntetid före start.",
      );
    job = {
      ...preview,
      began,
      next: Math.max(available(), began),
      round: 1,
      cursor: 0,
      log: [],
      test: live ? startTest(preview.book, began) : null,
    };
    preview = null;
    store.note(job);
    return view();
  }
  function stop(raw) {
    const { ticket: id } = ticket.parse(raw);
    check(job?.ticket === id, "Fel pass.");
    if (!job.finished) finish(job, "Stoppad");
    return view();
  }
  async function tick() {
    const j = job;
    if (closed || !j || j.finished || working) return;
    const at = now();
    const deadline = j.test?.until ?? j.began + ((j.round - 1) * 60 + 20) * 60000;
    if (at >= deadline || at < j.began) return finish(j, "Tidsgräns nådd");
    if (at < j.next || at < available()) return;
    const s = panel.find((v) => v.book === j.books[j.cursor]);
    working = true;
    const event = { at, book: s.book };
    try {
      const { q, raw } = await read(s, !!j.test);
      if (closed || j.finished || j !== job) return;
      if (now() >= deadline) return finish(j, "Svaret kom för sent");
      if (j.test) {
        const quote = inspect(s, raw, now());
        advance(j.test, quote);
        event.status = j.test.reason ?? j.test.log.at(-1)?.event;
      } else {
        const { card, warning } = store.save(s, q, raw);
        event.status =
          warning ??
          (!card.newsOk
            ? "Rubriker saknas"
            : card.newCount === null
              ? "Första kontrollen"
              : card.newCount + " nya rubriker");
      }
    } catch (e) {
      if (closed || j.finished || j !== job) return;
      event.status = e instanceof Problem ? e.message : "Ingen verifierad marknadsbild.";
      if (j.test) stopTest(j.test, event.status);
    } finally {
      working = false;
    }
    j.log.push(event);
    if (j.test?.closed) return finish(j, j.test.reason);
    j.next = j.test ? now() + 61000 : Math.max(now() + 1000, at + 61000);
    if (!j.test && ++j.cursor === panel.length) {
      if (j.round === j.rounds) return finish(j, "Kontroller klara");
      j.cursor = 0;
      j.next = j.began + j.round * 3600000;
      j.round++;
    }
    if (j.log.length >= j.maximum) return finish(j, "Kontroller klara");
    store.note(j);
  }
  async function handle(action, args) {
    switch (action) {
      case "plan":
        return prepare(args);
      case "start":
        return start(args);
      case "stop":
        return stop(args);
      case "momentum":
        z.strictObject({}).parse(args);
        return store.combined.plan();
      case "freeze": {
        const { digest } = z
          .strictObject({ digest: z.string().regex(/^[a-f0-9]{64}$/) })
          .parse(args);
        store.combined.lock(digest, now());
        return view();
      }
      case "forward":
        z.strictObject({}).parse(args);
        return store.preview(now());
      case "lock": {
        const { digest } = z
          .strictObject({ digest: z.string().regex(/^[a-f0-9]{64}$/) })
          .parse(args);
        store.lock(digest, now());
        return view();
      }
      case "trial": {
        const { complete } = z.strictObject({ complete: z.boolean() }).parse(args);
        store.run(complete);
        return view();
      }
      case "lookup": {
        check(!working && (!job || job.finished), "Stoppa pågående bevakning först.");
        const { book } = z.strictObject({ book: pick }).parse(args);
        const s = panel.find((t) => t.book === book);
        working = true;
        try {
          const { q, raw } = await read(s, false);
          check(!closed, "Terminalen stängdes.");
          const { warning } = store.save(s, q, raw);
          return { ...view(), warning };
        } finally {
          working = false;
        }
      }
      case "view":
        z.strictObject({}).parse(args);
        return view();
      default:
        check(false, "Okänd åtgärd.");
    }
  }
  return {
    busy: () => working || !!(job && !job.finished),
    handle,
    tick,
    close() {
      closed = true;
      if (job && !job.finished) finish(job, "Servern stängdes");
      store.close();
    },
  };
}
