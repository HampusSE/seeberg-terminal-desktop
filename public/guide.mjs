export const companies = {
  "INVE B": {
    reports: "https://www.investorab.com/sv/investerare/rapporter-presentationer",
    lens: "Skilj beräknat substansvärde från rapporterat. Dela upp kursrörelsen i portföljvärde och rabatt. Hur känslig är slutsatsen för de onoterade innehaven och skulden i moderbolaget?",
  },
  "VOLV B": {
    reports: "https://www.volvogroup.com/en/investors/reports-and-presentations.html",
    lens: "Följ orderingång mot leveranser, avbokningar, serviceandel, marginal och industriverksamhetens kassaflöde. Håll finansrörelsen separat. Kontrollera att nyheten avser AB Volvo och inte Volvo Cars.",
  },
  "ATCO A": {
    reports: "https://www.atlascopcogroup.com/en/investors/reports-and-presentations",
    lens: "Skilj organisk orderingång och serviceandel från förvärv och valuta. Följ rörelsekapital och avkastning per affärsområde. Kontrollera aktieslag A.",
  },
  "SEB A": {
    reports: "https://sebgroup.com/investor-relations/reports-and-presentations/",
    lens: "Bryt ned räntenettot i räntemarginal och volym. Följ kreditförluster, kapitalkrav och buffert i kärnprimärkapital. Pröva P/B mot uthållig avkastning på eget kapital.",
  },
  "ERIC B": {
    reports: "https://www.ericsson.com/en/investors/financial-reports-and-presentations",
    lens: "Skilj operatörernas investeringscykel från marknadsandel. Stäm av redovisad marginal mot justerad marginal, omstruktureringar och fritt kassaflöde.",
  },
  "SAAB B": {
    reports: "https://www.saab.com/investors/reports-and-presentations",
    lens: "Pröva orderstockens leveranstakt, förskott, exporttillstånd och fastprisrisk. Ett ramavtal är inte samma sak som en bokad order.",
  },
  "HM B": {
    reports: "https://hmgroup.com/investors/reports/",
    lens: "Följ försäljning i lokal valuta, lagernivåer, prissänkningar och bruttomarginal. Kontrollera brutet räkenskapsår och hyresåtaganden.",
  },
  EVO: {
    reports: "https://www.evolution.com/investors/financial-publications/reports",
    lens: "Granska licensrisk per jurisdiktion, reglerade intäkter och kassakonvertering. Kontrollera valutan innan du jämför rapport och aktiekurs.",
  },
  SAND: {
    reports: "https://www.home.sandvik/se/investerare/rapporter-presentationer/delarsrapporter/",
    lens: "Följ gruvkundernas investeringar, verkstadsorder, eftermarknad, lager och valuta. Jämför samma segment efter strukturaffärer.",
  },
  AZN: {
    reports: "https://www.astrazeneca.com/investor-relations/results-and-presentations.html",
    lens: "Väg patentutgångar och kvartalsförsäljning mot klinisk fas, primärt effektmått och myndighetsbeslut. Håll rapportvaluta, notering och depåbevis isär.",
  },
};

export const directories = {
  Börsinformation: "https://www.fi.se/sv/vara-register/fis-marknadsregister/borsinformation/",
  Insynshandel: "https://www.fi.se/sv/vara-register/fis-marknadsregister/insynshandel/",
  Blankning: "https://www.fi.se/sv/rapportera/hitta-rapportering/blankning/",
  MFN: "https://www.mfn.se/",
  EFN: "https://efn.se/",
  Ekonomiekot: "https://www.sverigesradio.se/ekonomi",
  Placera: "https://www.placera.se/",
};
export const strategies = {
  intraday: "Inom dagen",
  catalyst: "Fem handelsdagar",
  long: "Tre till fem år",
};

export function storyText(row, fetched) {
  const revision =
    row.updated > row.at ? " · uppdaterad " + new Date(row.updated).toISOString() : "";
  return [
    "Rubrik, innehåll ej läst",
    row.publisher,
    row.title,
    "publicerad " + new Date(row.at).toISOString() + revision,
    "hämtad " + new Date(fetched).toISOString(),
    row.url || "direktlänk saknas",
  ].join(" · ");
}
export function caseText(c) {
  const data = {
    orderbok: c.book,
    instrument: c.id,
    valuta: "SEK",
    avslut: c.last,
    avslutstid: new Date(c.at).toISOString(),
    hämtad: new Date(c.retrieved).toISOString(),
    lägeDå: c.status,
    beräknadSubstans: c.nav,
    nyckeltalUtanVerifieradPeriod: c.ratios,
    historikEnbartBeskrivande: c.history,
    prisbildVidHämtning: c.spread,
  };
  return "Avanza MCP · stock_research · " + c.url + " · " + JSON.stringify(data);
}
export function appendEvidence(old, items, previous = []) {
  const blocks = old.trim()
    ? old
        .trim()
        .split(/\n\s*\n/)
        .filter((item) => !previous.includes(item))
    : [];
  for (const item of items) if (!blocks.includes(item)) blocks.push(item);
  const updated = blocks.join("\n\n");
  if (updated.length > 3500 || blocks.length > 30)
    throw Error("Underlaget är för långt. Välj färre källor eller korta dina utdrag i Analys.");
  return updated;
}

export function reconcileInvestor(reportedBillions, articleMillions, navGrowth, total, index) {
  const scale = (reportedBillions * 1000) / articleMillions;
  const excess = total - index;
  return {
    scale,
    excess,
    navGrowth,
    note:
      "Beloppen skiljer sig med en faktor " +
      scale.toLocaleString("sv-SE") +
      ". Substansvärdet steg " +
      navGrowth +
      " %. Aktieägarnas totalavkastning var " +
      total +
      " % mot " +
      index +
      " % för SIXRX. Skillnaden var " +
      excess +
      " procentenhet.",
  };
}
const investor = reconcileInvestor(1258, 1258, 4, 1, 2);
export const studies = {
  "INVE B": {
    title: "Slog Investor börsen det tredje kvartalet 2026?",
    note: investor.note + " Prognosen för nästa vecka är fortfarande öppen.",
    records: [
      [
        "Investor AB",
        "https://www.investorab.com/sv/press/delarsredogorelse-januari-september-2026-2488318",
        "16 okt 2026 kl. 08.15. Investor angav 1 258 mdkr i justerat substansvärde den 30 september. Under kvartalet steg värdet 4 %. Aktien gav 1 % i totalavkastning, jämfört med 2 % för SIXRX.",
      ],
      [
        "EFN",
        "https://efn.se/investor-battre-an-borsen",
        "16 okt 2026 kl. 08.18, uppdaterad kl. 10.11. Ingressen angav 1 258 miljoner och jämförde substansvärdets tillväxt med index. I brödtexten angavs aktiens totalavkastning till 1 %.",
      ],
    ],
  },
  "VOLV B": {
    title: "Slog Volvo förväntningarna det tredje kvartalet 2026?",
    note: "Den justerade marginalen låg 0,5 procentenheter över uppgiften i EFN. Kontrollera även omsättning och orderingång. Artikeln uppdaterades efter öppning och bevisar inte vad marknaden visste före rapporten.",
    records: [
      [
        "Volvokoncernen",
        "https://www.volvogroup.com/en/news-and-media/events/2026/oct/third-quarter-2026.html",
        "23 okt 2026 kl. 07.20. För Q3 redovisade bolaget 119,5 mdkr i omsättning och 14,7 mdkr i justerat rörelseresultat. Justerad rörelsemarginal var 12,3 %.",
      ],
      [
        "EFN",
        "https://efn.se/volvos-marginal-battre-an-vantat",
        "23 okt 2026 kl. 07.28, uppdaterad kl. 09.22. EFN uppgav en förväntad marginal på 11,8 % och lägre försäljning än väntat. Det saknas en separat tidsstämplad konsensus före rapporten i det här underlaget.",
      ],
    ],
  },
};
export const studyText = ([publisher, url, summary]) =>
  ["Historiskt källprov Q3 2026 · kontrollerat 28 december 2026", publisher, summary, url].join(
    " · ",
  );
