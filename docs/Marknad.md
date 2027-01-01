# Marknad och nyheter

Starta marknadsflödet från **Min dag** om du har rätt att läsa källorna automatiskt. Vänta tills listan har laddats.

**Tryck Ctrl K, skriv Flat Capital och välj aktien med beteckningen FLAT B.** Kursen från listan visas medan grafen hämtas. Gå till **Nyheter** med **Alt 3** och välj fliken **FLAT B**. Då får du det bolagets rubriker. Välj **Alla** för att återgå till hela flödet.

Marknadslistan, börsmeddelanden och makronyheter är publika. För aktiegrafer och bolagsrubriker behöver du också en [lokal koppling till Avanza MCP](Windows.md#första-kursbilden). Du behöver ingen bankinloggning för det. Appen öppnar varken BankID eller ett handelspass vid start.

Med stjärnan i aktielistan sparar du aktieslaget i **Bevakning → Min lista** på den här datorn. Därifrån kan du [jämföra och räkna på samma aktie](Windows.md#från-en-aktie-till-en-kalkyl). Du ser högst fem kommande rapporter, tidigaste datum först. Vid lika datum avgör lägst orderboks-id. Förslagen i en tom lista sorteras efter fallande omsättning i SEK och därefter lägst orderboks-id. Inget läggs till automatiskt.

**Rörelsebevakning** visar fem kandidater inför nästa handelsdag. I **Bolagskalender** ser du nästa rapport och kan lägga till händelser med källa. I **Modelltest** kan du [följa hur ofta modellerna får rätt](Modelltest.md) över 60 handelsdagar. Dessa tre flikar gäller Stockholmsbörsen.

## Vilka aktier ingår?

**Marknad** öppnar [Stockholmsbörsen](https://www.nasdaq.com/products/european-markets/stockholm). Välj **Alla svenska listor** för att ta med bland annat [First North](https://www.nasdaq.com/products/european-markets/first-north) och Spotlight. Sökfältet i tabellen filtrerar den valda listan. **Ctrl K** söker bland alla inlästa aktier och verktyg. Under **Nyheter → Byt bolag** kan du också byta direkt i nyhetsflödet.

Varje rad har ett eget orderboks-id. A- och B-aktier i samma bolag räknas var för sig. Antalen ändras med tiden. Terminalen jämför alla id och delsummor med Avanzas svar. Dubletter eller saknade rader gör att uppdateringen avvisas. Den senaste godkända listan kan då stå kvar med en varning. Det här kontrollerar att svaret är komplett enligt Avanzas egna siffror. En separat jämförelse med börsernas instrumentregister återstår.

**Vinnare, förlorare och mest omsatt** gäller den senaste handelsdagen i vald lista. Du ser datumet ovanför topplistorna. Sökfältet påverkar tabellen. Topplistorna har kvar hela den valda listan som jämförelse. Uppgång och nedgång rangordnas i procent, omsättning i kronor för aktier i SEK. Vid lika värde kommer lägst numeriskt orderboks-id först. Streck betyder att värdet saknas. Jämför gärna med [Avanzas vinnare och förlorare](https://www.avanza.se/aktier/vinnare-forlorare.html?countryCode=SE&timeUnit=TODAY) vid samma tid och med samma urval.

**Utveckling** visar kurs, rörelser, omsättning och avslutstid. **Nyckeltal** byter perioderna mot P/E, direktavkastning, börsvärde och volym. **Alla kolumner** samlar allt i en bredare tabell. Om du byter till en vy där din sorteringskolumn saknas sorteras tabellen på högst omsättning. Saknade värden ligger sist i båda riktningarna. Vid lika värde avgör lägst numeriskt orderboks-id.

Tryck Retur när sökningen ger exakt en träff eller Esc för att tömma sökfältet. Både sökningen och handelsplatsen ligger kvar om du öppnar ett instrument och går tillbaka. **Jämför → Aktier** hämtar upp till fyra aktier ur hela den inlästa listan. **Sparade grafer**, **Jämför → Sparade dagskurser**, den historiska korgen och övningskontona har ett separat urval på tio aktier.

## När uppdateras uppgifterna?

Vid start läser terminalen lokal historik och förbereder sökningen. Publika bakgrundshämtningar startar först när du aktiverar flödet. Pausa med **Automatiska uppdateringar** i Marknad. Valet sparas mellan starter. Kontrollera alltid både hämtningstid och tid för senaste avslut eller publicering.

| Källa | Normal kontroll medan appen körs | Vad du ser |
| --- | --- | --- |
| Avanzas svenska lista | Ungefär 61 sekunder efter föregående svar | En publik ögonblicksbild. Realtid är inte bekräftad. |
| Vald svensk aktie | Ungefär var 61:a sekund | Upp till 15 publika rubriker. Ett pågående bevakningspass eller manuellt uppslag kan skjuta upp hämtningen. |
| [Nasdaq Europe](https://subscribe.news.eu.nasdaq.com/rss) | Ungefär var 35:e sekund per flöde | Börsmeddelanden från Main Market och First North i flera nordiska länder. |
| [SCB](https://www.scb.se/feed/statistiknyheter), [Riksbanken](https://www.riksbank.se/sv/press-och-publicerat/Prenumerera-via-RSS/) och [ECB](https://www.ecb.europa.eu/home/html/rss.en.html) | Ungefär var femte minut | Statistiknyheter och pressmeddelanden. |
| Öppen aktie i Min Avanza | **Följ varje minut** i Utforska | Ny kursbild och, med perioden **1 d**, tillgängliga rubriker. Uppföljningen upphör när du lämnar vyn. |

Ett publikt dagsuppslag kan fylla nyhetsflödet direkt. Rubriker från en inloggad instrumentsida förs inte över till det publika flödet. Äldre bolagsrubriker kan finnas kvar från sparade uppslag. Fliken med aktiens kortnamn isolerar det valda bolaget. Ett val via portföljen används inte för att automatiskt skicka en lista över innehav till nyhetskällorna.

**Pausa** stoppar följande uppdateringar av marknadslistan och nyhetsflödet. Individuella instrument och startade pass har egna stoppknappar. En öppnad artikel visas hos utgivaren i en separat läsare. Utgivaren kan visa en fråga om kakor eller kräva abonnemang. **Tillbaka** stänger artikeln. Ett avbrott kan ge äldre uppgifter eller en lucka i flödet.

Kontrollintervallet är ingen garanti för när en nyhet syns. [Nasdaq begränsar RSS-hämtning till en gång per 30 sekunder](https://subscribe.news.eu.nasdaq.com/rss). För leverans inom sekunder behövs en källa som skickar händelser när de publiceras. Mer processor på datorn löser inte väntan hos utgivaren.

## Automatiskt urval

**Marknad → Övningspass** öppnar **Min Avanza → Automatik**. Välj 500, 1 000 eller 10 000 fiktiva kronor och tio minuter, trettio minuter eller återstoden av handelsdagen. För att starta behöver du ansluta med BankID, granska passet och bekräfta det inom två minuter. Urvalet använder fasta regler. Ingen AI-tjänst eller bankorder ingår.

För ett avgränsat prov utan portfölj väljer du **Min Avanza → Prova urval · 10 min** eller **Jämför strategier · 30 min** före inloggningen. Det första provet följer Korsning. Det andra ger varje strategi en egen övningskassa och följer alla tre samtidigt. Läs villkoren och godkänn lokalt. När BankID är klart kör terminalen ett pass med 1 000 fiktiva kronor och stänger sedan anslutningen. Har du redan valt konton kan du använda Automatik i den sessionen. Då sparas anslutningen efter passet.

1. Ungefär en gång i minuten väljer passet en kandidat på Stockholmsbörsen i SEK. Listan får vara högst 90 sekunder gammal. Den publika listan är ofta fördröjd och används enbart för att hitta aktier att kontrollera. Aktien behöver ett avslut från samma handelsdag som är yngre än 20 minuter, minst 1 miljon kronor i omsättning, säljkurs på minst 5 kr, positiv förändring på högst 5 procent och högst 0,30 procent mellan köp- och säljbud.
2. Högst omsättning går först inom samma prioritet. Vid lika värde prioriteras lägst orderboks-id. De fyra senast prövade aktierna får vänta om det finns alternativ. Två för gamla avslut för samma aktie inom åtta minuter sänker dess prioritet i sex minuter. En godkänd kontroll nollställer räknaren. Finns inga andra alternativ kan aktien fortfarande prövas. En kandidat med ett bekräftat hål i minutserien får vänta tills hålet ligger utanför nästa möjliga 21-minutersfönster. Antalet väntande visas tillsammans med urvalet. Har passet en position följer det bara den aktien, även när minutserien har luckor.
3. En simulerad affär kräver bekräftad realtid och nya priser i den inloggade sessionen. Avslut och prispar får vara högst 30 sekunder gamla och måste ha uppdaterats sedan passet startade. Före köp kontrollerar passet uppgång, pris, köpbudget och spread igen. Även volymen gånger den volymvägda genomsnittskursen måste uppgå till minst 1 miljon kronor. De här köpkraven hindrar inte försäljning när en position faller. Ett köp kräver 21 sammanhängande avslutade minutstaplar och en signal från den valda köpregeln. Äldre staplar från samma handelsdag kan ingå. Ett helt pass kan sluta utan affär.
4. Vid 500 kr får köpet inklusive avgift kosta högst **125 kr**. Modellen utgår från säljarens pris vid köp och köparens pris vid sälj. Grundavgiften är 0,10 procent, minst 1 kr per sida. Med två minimiavgifter kostar en tur och retur minst 2 kr, alltså 1,6 procent av en position på 125 kr redan före spread. I ett eget urvalspass kan du prova nollcourtage, prisglidning och extra väntan. [Så fungerar kostnadsvalen](Analys.md#vad-kostar-en-affär). Avgiften hämtas aldrig från ditt konto.
5. En öppen position kontrolleras ungefär var 30:e sekund. Under de sista 125 sekunderna försöker simulatorn sälja vid första godkända kurs och kontrollerar då ungefär var 15:e sekund. Bara en hämtning kan pågå åt gången. Ett långsamt svar eller en öppen bankvy kan fördröja nästa kontroll. En korsning nedåt för SMA 5/20 på en senare avslutad minut, cirka 1,5 procents positionsförlust, 1 procents förlust av startkapitalet eller slutet på passet kan utlösa försäljning. Varje kassa stoppas efter högst sex simulerade avslut eller om kapitalgränsen nås vid försäljning. Vid 500 kr är gränsen 5 kr. Ett prisgap kan göra förlusten större.

### Jämför tre strategier

Under **Automatik** kan du markera **Jämför tre strategier** för ett anpassat pass. Samma startbelopp gäller per strategi. Exempelvis innebär 1 000 kr tre fristående fiktiva kassor på 1 000 kr vardera.

| Köpregel | När signalen uppstår |
| --- | --- |
| Korsning | Femminuterssnittet gick från på eller under tjugominuterssnittet till över det. |
| Utbrott | Den senaste stängningskursen är högre än alla tjugo närmast föregående minutstängningar. |
| Återhämtning | Stängningskursen gick från på eller under sitt tjugominuterssnitt till över det. |

Varje regel ser samma avslutade staplar och samma prispar. Terminalen jämför kurserna med heltal på gemensam decimalskala. Exakt lika snitt ger ingen ny korsning. Med en pågående position görs inga nya köp i någon kassa. En regel som avstår kan därför missa en annan möjlighet medan en annan regel äger aktien. Provet jämför inträden vid gemensamma tillfällen. Det säger inte vad tre oberoende system skulle ha tjänat.

Välj ett strateginamn för att se kassans affärer, avgifter och beslut. Netto inkluderar beräknad säljavgift även när en position är öppen. Asterisken markerar ett preliminärt belopp. Varje simulerat avslut visar beslutets tid och marknadens senaste avslut var för sig. Även vid automatisk frånkoppling efter marknadsprovet finns resultatet kvar i minnet tills du stänger det eller börjar en ny session.

**Senaste kontroller** visar upp till 128 beslut, det nyaste först. **Lista** är åldern på avslutet som användes för första urvalet. **Avslut** och **Prispar** är åldern på de nya inloggade uppgifterna. Om du ser ett streck saknades tiden eller så användes ingen lista eftersom passet redan bevakade en position. Antalet verifierade kontroller kan vara större än antalet affärer.

**Stoppa urvalspass** avbryter fortsatt behandling. Ett stopp, stängd app, utgången session eller läsfel kan lämna en simulerad position utan slutkurs. Resultatet är då inte en avslutad affär. Passet körs lokalt. Det fortsätter inte med avstängd dator.
