// Produktens riskval styr bara simulatorn. De är inte bedömningar av en viss användare.
export const profiles = {
  calm: {
    label: "Lägre risk",
    fast: 10,
    slow: 40,
    cap: 35,
    maxShares: 5,
    stop: 1,
    maxTrades: 4,
    review:
      "Prioritera kapitalbevarande. Beräkna förlust vid en ogynnsam prisrörelse och dubbla transaktionskostnader. Redovisa när det rimliga testutfallet är att förbli i kassa.",
  },
  balanced: {
    label: "Balanserad",
    fast: 5,
    slow: 20,
    cap: 60,
    maxShares: 10,
    stop: 2,
    maxTrades: 10,
    review:
      "Jämför ett pass med att ligga kvar i kassa och med ett enda köp följt av en försäljning. Isolera kursbidrag, spread, prisglidning och avgift. Begär jämförbara prisserier när de saknas.",
  },
  active: {
    label: "Högre risk",
    fast: 3,
    slow: 12,
    cap: 90,
    maxShares: 15,
    stop: 4,
    maxTrades: 20,
    review:
      "Pröva om hög omsättning äter upp bruttot. Stressa ett missat pris, dubblerad spread och ett kursgap förbi stoppet. Beskriv en förlustväg och vilket resultat som förkastar hypotesen.",
  },
};
export const templates = {
  quick: [
    "Snabb överblick",
    "Vad är viktigast att kontrollera här?",
    "Förklara den valda aktiens vikt i hela övningsportföljen, tillgängliga prisnivåer och ett konkret exempel i kronor. Visa en enda osäkerhet som kan ändra tolkningen.",
  ],
  catalyst: [
    "Nästa handelsvecka",
    "Vad skulle kunna ändra marknadens förväntningar inom fem handelsdagar?",
    "Definiera start, slut och prismått i Stockholmstid. Identifiera nästa verifierade händelse, när den först blev känd och vad marknaden redan kunde vänta sig då. Mät överraskning enbart mot dokumenterade förväntningar från före händelsen. Ange en alternativ förklaring och ett observerbart villkor som kullkastar tesen. Pröva uppgång och nedgång mot bolagets normala variation och ett jämförbart index. En låg värdering säger inte när kursen kan ändras. Utan daterad katalysator eller jämförelse, lämna riktningen öppen.",
  ],
  intraday: [
    "Nyhet under handelsdagen",
    "Går det att skilja en ny kursreaktion från brus och handelskostnader?",
    "Återskapa tidslinjen från ursprunglig publicering till observerat avslut. Separera auktion från kontinuerlig handel. Jämför mot bransch och index vid samma tid. Kräv färsk verifierad realtid, köp och sälj med eget klockslag, djup för antalet, avgiftsklass, valuta och realistisk fördröjning för varje räkneexempel. En sparad ögonblicksbild belägger aldrig ett genomförbart avslut nu. Saknas en del, ange exakt varför testet stannar. Formulera enbart en prövbar simulering.",
  ],
  company: [
    "Bolagsanalys",
    "Vilka belägg talar för och emot bolagets uthållighet?",
    "Beskriv intäktsmotor, kunder, konkurrenskraft och kapitalbehov. Knyt högst tre drivkrafter till ett mätetal och en primärkälla vardera. Skilj organisk tillväxt från valuta och förvärv. Jämför vinst med kassaflöde och identifiera en risk för permanent kapitalförlust. För banker, välj kreditförluster och kärnprimärkapital snarare än industriella kassaflödesmått.",
  ],
  earnings: [
    "Rapportgranskning",
    "Vad ändrades på riktigt jämfört med förra perioden?",
    "Lås räkenskapsperiod, publiceringsdatum, valuta, enhet, antal aktier och jämförelsetal. Skilj kvartal, helår och rullande år. Brygg omsättning, rörelsemarginal, resultat och kassakonvertering. Redovisa engångsposter och omräknade historiska värden. Jämför bara med konsensus som faktiskt dokumenterats före rapporten.",
  ],
  valuation: [
    "Värdering",
    "Vilka antaganden krävs för att motivera värderingen?",
    "Välj metod efter verksamheten. Motivera kassaflödesvärdering, multiplar eller substansvärde. Redovisa nettoskuld, utspädning och normalisering. Härled i första hand vad ett givet pris förutsätter. Ange ett känslighetsintervall i två dimensioner. Blanda aldrig verkliga vinster med terminalens påhittade pris. Avstå från riktkurs när indata saknas.",
  ],
  challenge: [
    "Motargument",
    "Vad skulle visa att grundtesen är fel?",
    "Formulera den starkaste alternativa förklaringen. Sök motsägande belägg, jämför källornas oberoende och identifiera överlevnadsbias, efterhandsurval och möjlig framtidsläcka. Ange ett observerbart utfall och uppföljningstid som skulle ändra slutsatsen.",
  ],
  portfolio: [
    "Portföljrisk",
    "Hur påverkas helheten om en position faller?",
    "Utgå från portföljvärdet inklusive kassan. Identifiera koncentration och räkna på kursfall på 10 och 30 procent för valt instrument. Visa effekt i kronor och procent. Håll övriga kurser konstanta. Beskriv okänd samvariation, indirekt fondexponering och likviditet utan att anta diversifiering.",
  ],
  long: [
    "Lång sikt",
    "Vad behöver följas upp de kommande tre till fem åren?",
    "Pröva uthållighet i avkastning på investerat kapital, återinvesteringstakt, balansräkning, utdelningstäckning och utspädning över en konjunkturcykel. Ange tre tänkbara utvecklingsvägar med utlösande villkor. Skilj sparflöden från avkastning. Ange två mätbara kontrollpunkter per kommande rapport. Extrapolera aldrig minutdata till flera år.",
  ],
  trial: [
    "Granska dagspass",
    "Vilka fel skulle göra detta övningspass missvisande?",
    "Kontrollera vald profil mot testets faktiska inställningar. Beskriv signal, exponeringsgräns, förlustgräns och när testet ska avbrytas. Räkna affärskostnad tur och retur med synligt djup och minimiavgift för varje tillgänglig profil. Om hela antalet inte får plats, markera otillräckligt djup. Visa vilka observationer som behövs för att pröva strategin på en orörd period.",
  ],
  review: [
    "Utvärdera avslut",
    "Hur mycket av utfallet berodde på kostnader?",
    "Stäm av ingående kassa mot köp, försäljningar och avgifter. Ange öppna positioner, missade kontroller och orsak till stopp. Redovisa netto och avgifternas andel av omsatt belopp. Dra inte av spread eller courtage två gånger. Saknas faktiska referenspriser vid avslut, redovisa glidningen som okänd. Ett enstaka pass kan inte belägga en fördel.",
  ],
};
export function saving(initial, monthly, years, rate) {
  const r = (1 + rate / 100) ** (1 / 12) - 1;
  let value = initial;
  for (let i = 0; i < years * 12; i++) value = value * (1 + r) + monthly;
  const invested = initial + monthly * years * 12;
  return { invested, value: Math.round(value), change: Math.round(value) - invested };
}
