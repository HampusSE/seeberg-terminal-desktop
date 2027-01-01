# Så följer vi upp en idé

I **Idéjournal** finns tre skilda sätt att pröva ett beslut. **Övning** använder slumpade kurser och försvinner. **Blindtest med Avanza** visar historiska observationer. **Idéjournal** låser en bedömning i förväg. Resultaten för historiska fall och nya idéer visas var för sig.

## Från en rubrik till ett beslut

1. Välj ett bolag i **Urval** och öppna **Källor** i en egen flik. Kontrollera vad som är nytt, vem som publicerade det och när marknaden fick veta det. Två artiklar om samma pressmeddelande ger bara ett ursprungligt belägg.
2. Välj material, öppna **Analys** och klicka på **Ta med underlag till ny idé**. Kontrollera att utdragen hör till rätt aktieslag. Texten överförs mellan de lokala flikarna. En adress innehåller bara bolagets id och vid behov en tillfällig kanalidentifierare.
3. Beskriv händelsen, vad som redan kan vara inprisat och ett mätbart skäl att ändra uppfattning. Välj 5, 20 eller 60 handelsdagar. En rapport om tre månader kan knappast förklara ett utfall om fem dagar.
4. Ange din sannolikhet för att ett köp ska ge **strikt mer än noll efter kostnader**. Skriv helst ned din bedömning innan du ser en eventuell AI-prognos. Använd samma fråga, datum och avgifter för båda. AI-värdet är ett frivilligt manuellt fält. Terminalen kan inte intyga vilket underlag en extern modell såg.
5. Välj köp eller kassa. Granska antagandena och välj **Lås idén**. När slutdagen passerat, öppna raden och välj **Hämta utfall**. Ett nytt uppslag via **Hämta underlag** i Källor gör också kontrollen för samma bolag. Uppdatera journalen efteråt. Inga köp, modellfrågor eller schemalagda anrop startar här.

## När lönar det sig att få rätt?

I **Ny idé** kan du ange en tänkt ingång och två tänkta slutkurser. Vid en vinst på 200 kr och en förlust på 400 kr krävs 400 / (200 + 400) = 66,67 % vinstfall för att gå jämnt upp. Med 60 % vinstchans blir snittet 0,60 × 200 − 0,40 × 400 = −40 kr.

Kalkylen använder hela aktier och kostnader på båda sidor. Den högre slutkursen måste ge vinst efter kostnader. Modellen antar att just de två utfallen täcker alla möjligheter. Ett kursgap kan ge en helt annan förlust. Dina exempelpriser sparas om du låser idén och används aldrig som verkliga utfall.

## Pröva vad värderingen kräver

**Urval** läser ett år med `stock_compare` för Investor B (5247), Volvo B (5269), SEB A (5255), Atlas Copco A (5234), Sandvik (5471) och Saab B (5401). Alla sex måste stämma med bolag, kortnamn, orderboks-id, källa, XSTO, SEK, dagsupplösning och gemensamma start- och slutpunkter. Kravet är 200–265 observationer per serie och ett spann på mer än 340 och mindre än 380 dygn. Sista punkten ska vara yngre än tio dygn vid hämtningen. Det garanterar varken obrutna serier eller realtid. Ett misslyckat försök ersätter inte ett tidigare daterat resultat.

Kursförändring avser första öppning till sista kurs. Ett tomt nyckeltal hamnar sist vid sortering, lika värden ordnas efter stigande numeriskt orderboks-id. Detta är ett fast urval över flera branscher. Kontrollera redovisningsperioden och använd relevanta jämförelser innan du tolkar nyckeltalen. Skuldsättning i en bank behöver annan analys än i ett industriföretag.

P/E anger priset i förhållande till vinst per aktie. [Aswath Damodaran vid NYU Stern](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/lectures/pe.html) beskriver hur tillväxt, risk och utdelningar påverkar värderingen. I kalkylen används en enkel identitet med positiva vinster. Sätt årligt kursmål till r och antal år till n. Årlig vinsttillväxt som krävs blir `(1 + r) × (P/E idag ÷ P/E vid slutet)^(1/n) − 1`. Med r = 0,08, n = 5, P/E 20 idag och 15 vid slutet blir kravet 14,40 % per år. Tabellen varierar målet med tre procentenheter åt varje håll och slutvärderingen med 25 %. Alla antaganden om framtiden kommer från användaren eller ett märkt exempel. Kursmålet bortser från utdelningar, skatt och avgifter.

## Vad låses och när?

Serverns Stockholmsdatum styr. Första referenskursen är stängningen nästa schemalagda handelsdag. Sista är stängningen 5, 20 eller 60 handelsdagar därefter. [Nasdaq Stockholms kalender](https://www.nasdaq.com/european-market-activity/trading-hours) för 2026 och 2027 kontrollerades den 28 december 2026. Halvdagar räknas. En registrering 28 december 2026 med fem dagars horisont börjar 29 december och slutar 8 januari 2027. Utfall kan hämtas från 9 januari. Vid datum utanför kalendern stoppas nya idéer. Kontrollera helgdagarna årligen och utöka [kalendern](../public/decision.mjs) och dess årsskiftestest samtidigt.

Servern tar emot exakt ett beslut per bolag och datumpar. Ett identiskt återförsök med samma kvitto är ofarligt. Tider, kurser och resultat kan inte skickas in av klienten. Enbart verifierade instrument och kronologiska dagsserier från den anslutna lokala marknadsservern används. Innevarande Stockholmsdag ingår aldrig. Ett saknat eller extra datum i perioden lämnar idén öppen. Om en hel aktie inte ryms får idén ett utfall utan poäng. Första godkända utfallet står kvar även om dataleverantören senare rättar serien.

Varje idé får en egen fiktiv kassa. En dagskurs avrundas till öre. Courtage är ett fast belopp per sida. Prispåslaget räknas per aktie i baspunkter och avrundas uppåt till öre. Köp blir dyrare och försäljning billigare. Standardvärdena 1 kr och 5 baspunkter är exempel. Faktiskt courtage, spread, kö, volym och möjligheten att handla till stängningskurs ingår inte. Kassa ger noll ränta. Utdelningar och skatt bokförs inte separat. Historiska kurser kan vara justerade för bolagshändelser. Kontrollera särskilt splittar, utdelningar och handelsstopp.

## Läs resultatet

- **Dina beslut** är genomsnittet av netto delat med startkassan för varje bedömbart fall. Ett avstått köp bidrar med noll. **Alltid köp** räknar vad samma köp skulle ha gett även de gånger du avstod. Skillnaden anges i procentenheter. Överlappande idéer delar aldrig kapital. Talen är medelvärden per beslut.
- **Brierpoäng** är medelvärdet av `(p − y)²` där sannolikheten p anges som ett tal från 0 till 1 och y är 1 vid positivt netto, annars 0. En konstant prognos på 50 % ger 0,250. Lägre är bättre. Jämförelsen med AI använder bara par där bägge prognoserna fanns vid låsningen. Tabellen grupperar hela procenttal i fem intervall. [ECMWF:s beskrivning av metoden](https://www.ecmwf.int/sites/default/files/elibrary/2007/15489-verification-probability-forecasts.pdf) gäller sannolikhetsbedömning.
- **Tidigare utfall** använder andelen lönsamma köp bland redan avgjorda idéer på samma horisont vid registreringen. Olika bolag och kostnader kan ingå. I blindtestet används samma bolag och tidigare femstegsperioder räknade bakåt med sex observationssteg mellan ingångarna. Referensen ser bara observationer fram till beslutet. Poängen jämförs på exakt de fall där referensen fanns.

Blindtestet visar 60 observationer med startindex 100. Servern håller inne namn, datum, ingång och de fem följande kurserna tills du har svarat. Ett bolag väljs slumpmässigt bland de sex och därefter ett tidigare obesvarat slutdatum för den synliga delen. Ett pågående fall gäller i 20 minuter. Exemplen använder 10 000 kr, 1 kr per sida och 5 baspunkter. Fem steg behöver inte betyda fem sammanhängande börsdagar.

Historiska fall kan överlappa, hoppade fall ingår inte och dagens urval utesluter tidigare avnoterade bolag. En enskild vinst kan styra snittet. Undvik att anpassa regler efter varje utfall. [Bailey m.fl.](https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf) beskriver risken med upprepade prov på samma data. En varaktig fördel kräver ny prövning på kommande data.

## Förvaring

Journalen ligger lokalt i `state/ideas.sqlite` utan egen kryptering. Skydda mappen som privata anteckningar. Den ingår varken i Git, demo-MCP, AI-frågor eller serverläget för fjärråtkomst. En låsning skyddar mot efterhandsändringar via appen. Maskinens ägare kan fortfarande ändra klocka, databas och kod. Testfallen finns i [tests/ideas.test.mjs](../tests/ideas.test.mjs).
