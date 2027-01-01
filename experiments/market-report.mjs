// Reusable, fully local report. No account data, raw titles, networking, order
// entry or AI calls. A preview, when supplied, must pass the normal lock check.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tapeStore } from "../replay.mjs";
import { verifySession } from "./verify-session.mjs";
import { summarizeWindow } from "./coverage-window.mjs";
import fixed from "./coverage-window.json" with { type: "json" };
import { preview } from "./avstamning.mjs";
import { checkPanel } from "./panel-review.mjs";

class Incomplete extends Error {}
function check(ok, message = "Läsningarna stämmer inte. Kontrollera provet.") {
  if (!ok) throw new Incomplete(message);
}
function movement(folder, board, now, day) {
  if (!board) return null;
  const m = preview(join(folder, "outlook.sqlite"), board, now);
  check(m.target === day, "Fel dag i förhandsvisningen.");
  return {
    lock: m.lockedAt,
    fetched: m.retrieved,
    universe: m.xsto,
    measured: m.comparable,
    picks: m.movement,
    direction: m.direction,
    baseline: m.baseline,
    oldest: Math.max(-1, ...m.proposed.flatMap((x) => (x.ageSec == null ? [] : [x.ageSec]))),
  };
}
export async function collectReport({
  day,
  run,
  folder = "state",
  archive = join(folder, "strategies.sqlite"),
  file = join(folder, "insights.sqlite"),
  receipts,
  panelReceipt,
  board,
  clock = Date.now,
}) {
  check(
    Number.isSafeInteger(run) && run > 0 && /^20\d\d-\d\d-\d\d$/.test(day),
    "Välj handelsdatum och provnummer.",
  );
  check(!receipts || day === fixed.day, "Tidskvittona gäller en annan handelsdag.");
  check(
    !panelReceipt || (panelReceipt.panel?.day === day && panelReceipt.panel.run === run),
    "Regelgruppen tillhör en annan dag eller ett annat prov.",
  );
  const tape = tapeStore(archive, clock);
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const q = await tape.quality({ run, day });
      check(!q.archive, "Välj ett datum i framåttestet.");
      const period = await tape.report({ run });
      const row = period.rows.find((x) => x.day === day);
      check(row, "Datumet finns inte i provet.");
      const a = verifySession({ archive, file, run, day, clock });
      if (
        q.last !== a.last ||
        q.done !== a.settled ||
        row.last !== q.last ||
        row.all.done !== q.done
      )
        continue;
      const d = q.diversity;
      check(
        !a.archive &&
          a.rule === q.rule &&
          period.rule === q.rule &&
          a.frames === q.frames &&
          a.gaps === q.gaps.length &&
          a.decisions === q.total &&
          q.total === row.all.total &&
          q.pending === a.pending &&
          q.measured === row.all.n &&
          a.afterLock?.measured === q.measured &&
          a.afterLock.nonOverlapping === q.nonOverlapping &&
          q.done === q.measured + q.missing &&
          q.missing === Object.values(q.reasons).reduce((sum, n) => sum + n, 0) &&
          d.printPairs === a.distinct.printPairs &&
          d.chosen === a.distinct.choices &&
          d.withPair === a.distinct.measured &&
          d.votes === a.votes.total &&
          d.paths === a.votes.paths &&
          d.matchedVotes === a.votes.measured,
      );
      const sample = day === fixed.day ? summarizeWindow(q, receipts) : null;
      const { rows: omitted, ...quality } = q;
      return {
        day,
        run,
        quality,
        audit: a,
        row,
        sample,
        panel: panelReceipt ? checkPanel(archive, panelReceipt, q.now) : null,
        planned: period.planned,
        motion: movement(folder, board, clock(), day),
      };
    }
    throw new Incomplete("Nya uppgifter kom under kontrollen. Kör samma kommando igen.");
  } finally {
    tape.close();
  }
}
const css = readFileSync(new URL("./market-report.css", import.meta.url), "utf8");
const number = (n, dec = 0) =>
  Number.isFinite(n)
    ? n.toLocaleString("sv-SE", { minimumFractionDigits: dec, maximumFractionDigits: dec })
    : "–";
const delta = (n) => (!Number.isFinite(n) ? "–" : (n > 0 ? "+" : "") + number(n, 2));
const pct = (n, d) => (d ? number((100 * n) / d, 1) + " %" : "–");
const date = (x) =>
  new Date(x).toLocaleDateString("sv-SE", {
    timeZone: "Europe/Stockholm",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const time = (x, seconds = true) =>
  x
    ? new Date(x).toLocaleTimeString("sv-SE", {
        timeZone: "Europe/Stockholm",
        hour: "2-digit",
        minute: "2-digit",
        ...(seconds ? { second: "2-digit" } : {}),
      })
    : "–";
const timing = (n) =>
  Number.isFinite(n) && n >= 0
    ? Math.floor(n / 60000) + " min " + (Math.floor(n / 1000) % 60) + " s"
    : "–";
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const metric = (label, main, detail) =>
  `<div><span>${esc(label)}</span><strong>${esc(main)}</strong><small>${esc(detail)}</small></div>`;
const line = (label, note) => `<div class="line"><dt>${esc(label)}</dt><dd>${esc(note)}</dd></div>`;
const pair = (n, d) => number(n) + " av " + number(d);
function table(title, cols, rows) {
  return `<div class="scroll"><table aria-label="${esc(title)}"><thead><tr>${cols.map((x) => `<th scope="col">${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows.map(([key, ...data]) => `<tr><th scope="row">${esc(key)}</th>${data.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
const segment = (key, n, total) =>
  `<i class="${key}" style="width:${total ? (100 * n) / total : 0}%"></i>`;
const band = (p) =>
  `<div class="period"><time>${time(p.slot, false)}</time><div class="track" aria-hidden="true">${segment("found", p.measured, p.total) + segment("lost", p.missing, p.total) + segment("wait", p.pending, p.total)}</div><span>${pair(p.measured, p.total)}</span></div>`;
function sampleCard(s) {
  if (!s || !s.all.n) return "";
  const parts = [s.all, s.spaced];
  const series = (key) => parts.map((item) => number(item[key]));
  const compared = parts.map((x) => pair(x.both + x.activityOnly, x.done)),
    baseline = parts.map((x) => pair(x.both + x.volumeOnly, x.done));
  const effect = parts.map((x) => (x.difference === null ? "–" : delta(x.difference) + " pe"));
  return `<section class="study"><div class="intro"><div><small>Metodprov · ${time(s.start, false)} till före ${time(s.end, false)}</small>
    <h2>Vilket urval gick att följa upp?</h2></div><b class="chip">${s.complete ? "Alla beslut uppföljda" : s.closed ? "Inväntar utfall" : "Pågående"}</b></div>
    <p>Två regler valde bland samma aktier vid samma tid. Den ena prioriterade nya avslut i sex intervall, den andra högst omsättning. Båda behövde två senare avslut inom tidsgränserna.</p>
    <div class="split">
      <div>${table(
        "Reglernas mätbarhet",
        ["Mätbara", "Alla beslut", "Minst 6 min"],
        [
          ["Täta avslut", ...compared],
          ["Omsättning", ...baseline],
          ["Skillnad", ...effect],
          ["Väntar", ...series("pending")],
        ],
      )}
      <p class="note">Skillnaden i procentenheter (pe) är andelen mätbara val för Täta avslut minus andelen för Omsättning. Kolumnen till höger börjar med första beslutet och tar sedan nästa minst sex minuter senare, oavsett utfall.</p></div>
      <div>${table(
        "Gemensam uppföljning",
        ["Utfall", "Alla beslut", "Minst 6 min"],
        [
          ["Båda", ...series("both")],
          ["Bara täta avslut", ...series("activityOnly")],
          ["Bara omsättning", ...series("volumeOnly")],
          ["Ingen", ...series("neither")],
        ],
      )}
      <p class="note">Samma aktie vid ${pair(s.all.same, s.all.n)} beslut. Båda tabellerna gäller mätbarhet. En positiv skillnad säger inget om avkastningen.</p></div>
    </div>
    <div class="detail">Första beslut ${time(s.first)} · Sista beslut hittills ${time(s.last)} · Sista tidsgräns ${time(s.latestDue)} · Luckor över 90 s ${number(s.listGaps)}
    ${s.receipts ? `<br>${number(s.receipts.checked)} lokala tidskvitton stämde med de sparade listorna. Längsta tid från beslut till kvitto var ${timing(s.receipts.maxLagMs)}. Samtliga skrevs innan respektive tidsgräns. Klockan är lokal.` : ""}</div>
    <p class="note">Metoden fastställdes före mätperioden. En kort del av en handelsdag räcker inte för att ändra huvudregeln.</p></section>`;
}
function motionCard(m) {
  if (!m) return "";
  const p = m.picks,
    d = m.direction,
    b = m.baseline;
  return `<section><div class="intro"><div><small>Separat modelltest · 60 handelsdagar</small><h2>Så låg femman till kl. ${time(m.fetched)}</h2></div><b class="chip">Preliminärt</b></div>
 <p>Prognosen låstes ${date(m.lock)} kl. ${time(m.lock)}. ${pair(m.measured, m.universe)} aktieslag kunde jämföras med basdagen. ${m.oldest >= 0 ? "Det äldsta jämförbara avslutet i femman var " + timing(m.oldest * 1000) + " gammalt vid hämtningen." : ""}</p>
 ${table(
   "Fryst femlista",
   ["Urval", "Topp 5", "Botten 5", "Saknas"],
   [
     ["Störst rörelse", p.up, p.down, p.missing],
     ["Oftast i topp eller botten", b.up, b.down, b.missing],
   ],
 )}
 <p class="note">Den låsta riktningsmodellen för Störst rörelse hade ${number(d.correct)} rätt, ${number(d.wrong)} fel och ${number(d.skip)} avståenden. Oförändrade kurser ${number(d.flat)} · Saknade kurser ${number(d.missing)}. Detta är en fördröjd ögonblicksbild. Den påverkar varken poäng eller inlärning.</p></section>`;
}
function modelCard(comparison, rule) {
  const r = comparison;
  const labels = {
    volume: "Hög omsättning",
    trend: "Trend",
    fund: "Fundamenta",
    event: "Nyhet",
    reverse: "Motström",
    risk: "Trend med riskfilter",
    locked: rule,
    ai: "AI",
  };
  const rows = Object.entries(labels).flatMap(([key, label]) => {
    const row = r.models[key];
    return row
      ? [
          [
            label,
            number(row.measured + row.missing),
            number(row.measured),
            number(row.missing),
            number(row.abstained),
          ],
        ]
      : [];
  });
  return `<section><div class="intro"><div><small>Jämför modeller</small><h2>${pair(r.settled, r.rounds)} omgångar uppföljda</h2></div><b class="chip">AI-försök · ${number(r.attempts)}</b></div>
 <p>En omgång har en gemensam starttid och upp till tolv aktieslag. ${number(r.measured)} gick att mäta och ${number(r.missing)} saknade ett användbart par av avslut, räknat en gång per aktieslag och omgång.</p>
 ${rows.length ? table("Modellernas täckning", ["Modell", "Val", "Mätbara", "Saknas", "Avstod"], rows) : ""}
 <p class="note">Flera modeller kan ha valt samma aktie. En modell som avstår räknas för sig. Nyhetsmodellen kan bara välja bland aktieslag med en direktkopplad bolagshändelse som fanns i terminalen vid låsningen.</p></section>`;
}
function panelCard(p) {
  if (!p) return "";
  return `<section><div class="intro"><div><small>Breddprov · ${time(p.begin, false)}–${time(p.through, false)}</small>
  <h2>Hur många olika aktier valde tolv regler?</h2></div><b class="chip">${p.closed ? "Avslutat" : "Pågående"}</b></div>
  <p>Vi valde tolv regler utifrån ${number(p.training)} tidigare beslut. För varje ny plats valde vi den regel som oftast tillförde ett annat aktieslag. Lägst regel-id avgjorde lika antal. Gruppen låstes lokalt kl. ${time(p.recorded)}. En paus på ${number(p.excluded)} beslut skiljer urvalet från mätningen.</p>
  <div class="metrics panelstats">
  ${metric("Vald grupp", number(p.actual, 2), "aktier per beslut")}
  ${metric("Lottad grupp", number(p.expected, 2), "förväntat antal")}
  ${metric("Skillnad", delta(p.difference), "aktier per beslut")}
  ${metric("Över förväntan", pair(p.over, p.n), number(p.equal) + " lika · " + number(p.under) + " under")}
  </div>
  <p class="note">Båda grupperna börjar med ${esc(p.group[0].rule)}. För de elva övriga platserna i jämförelsen räknar vi ut det exakta förväntade antalet olika val vid lottning utan återläggning. Alla beslut har samma vikt. Varken urval eller mätning använder kursutfall.</p>
  <div class="detail">Regler i urvalsordning<br>${p.group.map((x) => esc(x.rule)).join(" · ")}</div>
  <p class="note">Det här korta provet gäller spridning mellan aktieslag. Det kan inte avgöra om gruppen ger bättre avkastning eller lägre risk. Terminalens längre jämförelse väljer regler från hela första dagen och utvärderar dem först nästa handelsdag.</p></section>`;
}
export function renderReport({
  day,
  run,
  quality: q,
  audit: a,
  row,
  sample,
  planned,
  motion,
  panel,
}) {
  const { all, spaced } = row;
  const d = q.diversity;
  const state = !row.ended ? "Pågår" : !row.finished ? "Uppföljning återstår" : "Uppföljd";
  const description = row.late
    ? "Insamlingen började efter öppning."
    : "Insamlingen började vid öppning.";
  const title = "Marknadsrapport · " + date(day);
  return `<!DOCTYPE html>
<html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<meta name="referrer" content="no-referrer"><title>${esc(title)} · Seeberg Terminal</title>
<style>${css}</style></head>
<body><main>
<header><div class="brand"><svg aria-hidden="true" viewBox="0 0 28 24" fill="currentColor"><path d="M10 1h16l-5 5H5zM6 9h16l-5 5H1zM7 17h15l-5 5H2z"/></svg>Seeberg <em>Terminal</em></div><span>Stockholm · ${date(day)}</span></header>
<div class="hero">
<small>Strategilaboratoriet / Prov ${number(run)} · ${number(planned)} handelsdagar</small>
<h1>Vad gick att mäta?</h1>
<p><strong>${esc(q.rule)}</strong> gick att följa upp med två avslut och en jämförelsegrupp i <strong>${pair(q.measured, q.done)}</strong> bedömda beslut. ${number(q.pending)} beslut väntade på uppföljning kl. ${time(q.now)}.</p>
</div>
<div class="metrics">
${metric("Mätbara val", pct(q.measured, q.done), number(q.missing) + " saknar jämförelse")}
${metric("Utan överlapp", number(q.nonOverlapping), "av " + number(q.measured) + " mätbara val")}
${metric("Sparade listor", number(q.frames), number(q.gaps.length) + " luckor över 90 s")}
${metric("Medianfördröjning", timing(q.medianLag), "till första synliga avslut")}
</div>
<aside><strong>${row.finished ? "Uppföljning klar" : "Uppföljning till " + time(row.until, false)}</strong><span>Listor ${time(q.first)}–${time(q.last)}. ${description} ${!row.ended ? "Håll terminalen öppen med publika uppdateringar under uppföljningen." : ""} ${row.short ? "De sista listorna saknas." : ""} ${a.overdue ? number(a.overdue) + " beslut har passerat sin tidsgräns utan avräkning." : ""}</span></aside>
<section>
<div class="intro"><h2>${esc(q.rule)} under dagen</h2><b class="chip">${state}${row.partial ? " · Del av dag" : ""}</b></div>
<div class="split">
<div><h3>Mätbara av alla beslut</h3><div class="legend"><span class="found">Mätbara</span><span class="lost">Utan jämförelse</span><span class="wait">Väntar</span></div>
${q.periods.map(band).join("")}
<p class="note">Varje rad börjar vid angiven tid och omfattar upp till 30 minuter. Väntande beslut ingår i stapeln och hålls utanför resultatet.</p></div>
<div><h3>Varför saknades en jämförelse?</h3>
<dl>${line("Första avslutet syntes aldrig", number(q.reasons.noFirst))}${line("Första avslutet för sent", number(q.reasons.lateFirst))}${line("Andra avslutet syntes aldrig", number(q.reasons.noSecond))}${line("Andra avslutet för sent", number(q.reasons.lateSecond))}${line("Ingen jämförelsegrupp", number(q.reasons.noControl))}</dl>
<p class="note">Alla avslut syns inte i minutlistorna. Medianfördröjningen mäts från första synliga avslutets tid till hämtningen där det dök upp.</p></div></div>
</section>
${sampleCard(sample)}
${panelCard(panel)}
<section>
<div class="intro"><div><small>Från regel till observation</small><h2>Hur många olika val blev det?</h2></div></div>
<div class="split"><div><dl>
${line("Beslutstillfällen", number(q.total))}
${line("Regelval inklusive dubbletter", number(d.votes))}
${line("Olika följder av val", pair(d.paths, 10000))}
${line("Valda aktieslag per tillfälle i snitt", number(q.total ? d.chosen / q.total : null, 1))}
${line("Andel på vanligaste aktien i snitt", pct(d.topShare, 100))}
</dl></div><div><dl>
${line("Uppföljda regelval", number(q.done * 10000))}
${line("Mätbara regelval", number(d.matchedVotes))}
${line("Uppföljda utan dubbletter", number(d.settledChoices))}
${line("Mätbara utan dubbletter", number(d.withPair))}
${line("Unika par av avslut", number(d.printPairs))}
</dl></div></div>
<p class="note">Ett aktieslag som flera regler väljer räknas en gång per beslut när dubbletter tas bort. Ett par räknas en gång per orderboks-id och kombination av avslutstider. Även olika par kan överlappa i tid.</p>
</section>
<section>
<small>Låst regel / ${esc(q.rule)}</small><h2>Kursrörelse mot jämförelsegruppen</h2>
${table(
  "Rörelser före kostnader",
  ["Beslut", "Mätbara", "Regel", "Grupp", "Skillnad"],
  [
    ["Alla", pair(all.n, all.done), delta(all.move), delta(all.control), delta(all.edge)],
    [
      "Minst 6 min",
      pair(spaced.n, spaced.done),
      delta(spaced.move),
      delta(spaced.control),
      delta(spaced.edge),
    ],
  ],
)}
<p>Medelvärden i baspunkter före kostnader. 100 baspunkter är 1 procent. Gruppen omfattar alla mätbara aktieslag i samma urval, inklusive det valda. Den måste innehålla minst två aktieslag. Alla mätbara beslut får samma vikt.</p>
<p class="note">Raden med sex minuters avstånd väljer sina tider innan utfallen kontrolleras. Måttet utan överlapp utgår i stället från mätbara intervall och tar i tidsordning nästa som börjar efter föregående slut. Ingetdera är ett mått på uppnådd vinst.</p>
</section>
${motionCard(motion)}
${modelCard(a.comparison, q.rule)}
<section class="method"><h2>Läs siffrorna så här</h2>
<p>Underlaget är publika, fördröjda uppgifter från Avanza. Första avslutet ska ske efter beslutet, inom 90 sekunder. Nästa ska ske 180–270 sekunder därefter. Laboratoriet väntar i 26 minuter på listorna. Saknade utfall fylls aldrig i med noll.</p>
<p>Rapporten är en ögonblicksbild. Den räknar om val, tider och mätbara par från de sparade listorna. Kurser och likviditet vid en tänkt order är okända. Inga order har skickats av provet.</p>
</section>
<footer>Seeberg Terminal · Lokal rapport · ${date(q.now)} kl. ${time(q.now)} · Svensk tid</footer>
</main></body></html>`;
}

export async function saveReport(options, output) {
  check(
    typeof output === "string" && /\.html$/i.test(output),
    "Välj ett nytt filnamn som slutar på .html.",
  );
  const report = await collectReport(options);
  writeFileSync(output, renderReport(report), { flag: "wx", mode: 0o600 });
  return report;
}
if (import.meta.main) {
  const [day, id, output, folder = "state", receipts, ...extra] = process.argv.slice(2);
  if (!day || !/^[1-9]\d*$/.test(id) || !output || extra.length) {
    console.error(
      "Använd node experiments/market-report.mjs ÅÅÅÅ-MM-DD provnummer ny-fil.html [datamapp] [kvittomapp]",
    );
    process.exitCode = 2;
  } else
    try {
      const report = await saveReport({ day, run: Number(id), folder, receipts }, output);
      console.log(
        "Skrev lokal rapport med " +
          report.quality.done +
          " uppföljda beslut och " +
          report.quality.pending +
          " väntande.",
      );
    } catch (e) {
      console.error(
        e?.code === "EEXIST"
          ? "Filen finns redan. Välj ett nytt namn."
          : e instanceof Incomplete
            ? e.message
            : "Ingen rapport kunde verifieras. Kontrollera datum, provnummer och lokala filer.",
      );
      process.exitCode = 1;
    }
}
