# Vad väljer 10 000 regler på samma marknad?

Provet undersöker vilka aktier olika regler väljer och hur priserna i den publika listan förändras efter valet. En hämtning räcker för alla regler. Resultatet visar också hur ofta reglerna i praktiken gör samma sak.

Du kan köra ett framåttest i terminalen eller ett separat kort experiment i projektmappen. Båda är fristående från [de tre övningskassorna i appen](Marknad.md#jämför-tre-strategier). Kurserna kan vara fördröjda och saknar realtidsbekräftelse. Inget av proven skickar order, uppdaterar någon modell eller behöver bankinloggning eller AI.

## Strategilaboratoriet i terminalen

1. Öppna **Strategier → Laboratorium** med **Alt 4**. Välj **Nytt prov**. Välj en regel mellan S00001 och S10000 och en, fem eller tjugo handelsdagar. S05000 är ett neutralt exempel mitt i nummerserien. Välj regeln före första mätningen.
2. Välj **Granska prov**. Kontrollera regel och datum innan du aktiverar. Använd bara den automatiska läsningen om du har rätt att läsa marknadsuppgifterna. Ett prov åt gången kan vara aktivt.
3. Låt terminalen vara öppen med marknadsflödet på. Du kan byta vy eller minimera fönstret. Den lokala tjänsten delar den publika listan med marknadsvyn och kontrollerar den ungefär en gång per minut under handelsdagen. Den följer upp fördröjda avslut fram till kl. 17.50, eller kl. 13.20 på halvdagar enligt [Nasdaqs kalender](https://www.nasdaq.com/european-market-activity/trading-hours?market=stockholm).
4. Välj en handelsdag eller hela perioden. **Beslut** visar de 100 senaste valen för den visade regeln, med avslutstider i Stockholm. Välj en aktie för att öppna den i Min Avanza. **Jämför regler** sorterar på antal mätbara val, sedan störst genomsnittlig skillnad mot gruppen och därefter lägst regelnummer. Slå upp en regel i sökfältet eller välj den i tabellen. Klicka på låset för att återgå till ursprungsregeln.
5. **Pausa prov** behåller redan sparade uppgifter. **Avsluta prov** stoppar insamlingen och räknar på de bilder som redan finns. När appen är stängd eller datorn sover kan inga nya uppgifter hämtas. Vid omstart fortsätter provet under återstående schemalagda dagar. Kalendern förlängs inte av missade dagar.

### När många regler väljer samma aktie

Under **Jämför regler** visar **En rad per valserie** en rad för regler som har valt exakt samma aktie vid varje beslut under den valda perioden. Även beslut som saknar ett mätbart utfall ingår. Lägsta regel-id företräder gruppen. Låset markerar gruppen som innehåller provets förvalda regel. Sök på ett id för att se just den regelns vikter eller välj **Alla 10 000 regler**. En ny observation kan dela en grupp igen.

Öppna **Breddprov** för att se antalet olika valserier och hur stor andel av rösterna den mest valda aktien får i snitt per beslut. Varje aktie räknas en gång per beslutstillfälle. De fyra grupperna täcker tillsammans alla observationer i breddprovet.

| Grupp | Villkor vid beslutet | Extra regler |
|---|---|---|
| Valda av reglerna | En eller flera av de 10 000 reglerna valde aktien | Inga |
| Utan röster | Valbar i ursprungsprovet, ingen valde den | B1 och B2 |
| Över 249 kr | Säljbud över 249 kr och nytt avslut i senaste intervallet | B3 och B4 |
| Glesare avslut | Nytt avslut över sex intervall men inget i det senaste, oavsett säljbud | B5 och B6 |

Alla andra grundkrav gäller fortfarande. Vid varje ordinarie beslut sparar breddprovet urvalet i separata tabeller i samma lokala databas. Det kräver inga extra hämtningar. Inom varje extra grupp följer den första regeln den största positiva kursrörelsen och den andra den största negativa över sex intervall. Lägst numeriskt orderboks-id avgör lika rörelse. Utan rörelse i rätt riktning avstår regeln.

**Mätbara** kräver samma två senare avslut som i huvudprovet. **Täckning** är mätbara delat med avgjorda observationer. Väntande utfall ingår inte. **Mot grupp** är genomsnittlig skillnad före kostnader mot den egna gruppens mätbara aktier vid samma beslut. Minst två mätbara aktier krävs, inklusive den valda. Varje jämförelse väger lika. Fler observationer kan överlappa i tid eller gälla samma bolag.

Arkivets breddprov räknas fram i efterhand från de sparade bilderna. Det ligger kvar i arkivet. Saknas data i ett framåttest visas det som ofullständigt. Då visas alla originalregler i jämförelsen för att undvika felaktig gruppering.

### Så tolkar du ett framåttest

I **Datakvalitet → Hela provet** kan du [jämföra dagarnas resultat](Datakvalitet.md#följ-hela-provet). Du ser också vilka beslut som saknade avslut och om flera regler byggde på samma prispar.

Regeln låses före start. Alla regler får samma urval och ett beslut sparas tillsammans med dess tid. Efter sju sammanhängande bilder kan provet göra ett nytt val per bild fram till sex minuter före stängningsauktionen. **Ett val är en observation.** Flera regler kan ha valt samma aktie i samma minut. Mätningen kräver två synliga avslut som skett efter beslutet, enligt [tidskontrollen](#när-skedde-avslutet). Med fördröjningen kan det dröja 26 minuter innan en observation avgörs.

Gruppen är medelvärdet för de aktier i det ursprungliga urvalet som gick att mäta. Varje mätbart beslut väger lika. Olika regler kan ha olika täckning. Skillnad mot gruppen redovisas före kostnader. **Kostnadstest** drar ett antaget antal baspunkter för köp och sälj tillsammans från den valda regelns genomsnittliga rörelse. Det använder varken ditt courtage eller verkliga genomförandepriser. Överlappande tidsintervall, låg täckning och många jämförda regler gör att resultaten måste prövas på andra dagar.

Data sparas lokalt i `strategies.sqlite` i terminalens datamapp. Det sparade materialet kan växa med hundratals MB under ett tjugodagarsprov. Ingen bankinformation behövs. Ett eventuellt **Arkivprov** är separat och räknas aldrig in i framåttestet. Där visas också hur många val som gjordes efter den ursprungliga låsningen.

För en tidigare körning med `xsto.jsonl`, beslutsmappen `locks` och eventuellt `later.jsonl` kan du kontrollera och importera arkivet till en **ny** databas innan första start. Kör `node experiments/signal-import.mjs ../signalprov-01 state/strategies.sqlite` om datamappen är `state`. Befintliga filer ersätts inte. Importen kräver en låst regel och verifierbara beslut.

### Kontrollera besluten för en dag

Från repots rot kan du granska ett prov medan terminalen är öppen. Ange handelsdag, provnummer och eventuellt datamapp. Exemplet gäller prov 2 med filer i `state`.

```sh
node experiments/verify-session.mjs 2026-12-30 2
```

Kommandot öppnar `strategies.sqlite` och `insights.sqlite` skrivskyddat. För varje sparat beslut får terminalens regelmotor bara de sju då kända listorna. Kontrollprogrammet jämför alla 10 000 val med originalet, letar upp senare avslut på nytt och stämmer av dagspoängen. Det jämför även modellernas kvitton, urval, tider och utfall med samma dags data. En avvikelse ger en felkod. Saknade listor går inte att återskapa och kontrollen kan inte intyga datorns klocka.

- `gaps` räknar uppehåll över 90 sekunder mellan sparade listor. `first` och `last` är Unix-tid i millisekunder. Tid före första listan och efter sista ingår inte i antalet luckor.
- `votes` räknar en röst per regel och beslut. `measured`, `missing` och `pending` summerar till `total`. `paths` räknar olika valserier för dagen. Lägsta regel-id företräder en grupp. `pathTable` anger om den sparade grupperingen fanns att jämföra med.
- `distinct.choices` räknar en röst per valt aktieslag och beslutstid. `distinct.measured` kräver två avslut och en jämförelsegrupp. `distinct.printPairs` räknar varje kombination av orderboks-id och de två avslutstiderna en gång, även när flera beslut delat samma prisrörelse.
- `afterLock` avser bara den förvalda regelns beslut från låsningen. `nonOverlapping` tar det första mätbara paret i beslutsordning och hoppar sedan över alla par som börjar senast vid föregående räknade slut. Även tidsmässigt skilda par kan påverkas av samma besked.
- `comparison` redovisar de [separata modellomgångarna](Analys.md#när-väljer-modellerna-olika). Här gäller `measured` och `missing` aktieslag i avgjorda omgångar. `attempts` är antal manuella AI-försök i provet. Själva kontrollen gör inga nätanrop.
- Under `comparison.reasons` betyder `noFirst` att inget senare avslut syntes. `lateFirst` betyder att det första syntes med en avslutstid efter 90-sekundersgränsen. `noSecond` saknar ett nytt avslut minst 180 sekunder efter det första. Vid `lateSecond` låg det mer än 270 sekunder efter det första. De fyra talen summerar till `missing`. Andra avslut kan ha skett mellan listorna.
- `comparison.models` räknar varje modell för sig. Om två modeller valde samma aktie kan båda sakna mätning av samma skäl. Ett avstående redovisas under `abstained`. `againstLock` räknar tillfällen då modellen valde en annan aktie än den låsta regeln och båda utfallen gick att mäta. För AI räknas bara godkända svar.

## Kör ett kort prov från projektmappen

Använd projektets Node-version och installerade beroenden. Första kommandot visar planen utan nätanrop. Kör det andra bara om du får läsa den publika listan automatiskt. Ange en ny mapp i en befintlig lokal katalog utanför repot.

```sh
node experiments/signal-session.mjs --preview
node experiments/signal-session.mjs --public-read ../signalprov-01
```

Ha minst 20 minuter kvar av börsdagen. En körning varar högst 30 minuter och startar högst en hämtning av Sverigelistan per minut. Listan kan bestå av flera sidor. Bara aktier på XSTO sparas. Tre fel i följd stoppar insamlingen. Befintliga mappar skrivs aldrig över. En lucka på mer än 90 sekunder bryter serien. En missad kontroll fylls aldrig i med ett påhittat pris.

- `plan.json` visar tidsgräns och avsedda hämtningar.
- `xsto.jsonl` innehåller lokala ögonblicksbilder. Förvara dem privat.
- `locks/` innehåller kontrollsummor för varje ny bild med beslut och en fördelning av röster per orderboks-id.
- `report.json` innehåller summeringen vid stopp. Om programmet avbröts kan du fortfarande analysera färdigskrivna rader.

### Läs resultatet utan nya hämtningar

```sh
node experiments/signal-summary.mjs ../signalprov-01/xsto.jsonl ../signalprov-01/locks
node experiments/signal-grid.mjs ../signalprov-01/xsto.jsonl --detail
node experiments/signal-receipt.mjs verify ../signalprov-01/xsto.jsonl ../signalprov-01/locks
```

`signals` summerar alla regler vid varje giltigt valtillfälle. Summan är `scored` plus `missing` plus `pending`. En utebliven signal ingår inte. `uniquePaths` visar hur många olika följder av aktieval som faktiskt uppstod. I detaljrapporten följer varje `path` resultatets tidsordning, med orderboks-id eller ett streck för ett uteblivet val.

Kontrollen räknar om besluten med enbart då tillgänglig historik och jämför med besluten för hela serien. Den kontrollerar även att kvittot föregick nästa hämtning. Saknade kvitton redovisas under `absent`. Lokala klockslag och kontrollsummor kan upptäcka avvikelser vid omkörning. De ger ingen extern tidsattest.

## Så väljs en aktie

Alla regler får samma urval. Sju på varandra följande observationer med 45–90 sekunders mellanrum måste finnas. Aktien ska ha ett nytt avslut jämfört med närmast föregående bild. Avsluten ska vara från samma handelsdag, högst 20 minuter gamla, och den samlade omsättningen ska vara positiv och inte minska i serien. Senaste pris ska vara minst 5 kr, säljbudet högst 249 kr, skillnaden mellan köpbud och säljbud positiv och högst 0,30 procent av köpbudet och omsättningen minst en miljon kronor. Bara SEK ingår. Minst två aktier behöver uppfylla villkoren.

Varje egenskap rangordnas inom den aktuella gruppen. Lika värden delar medelrang. Regeln väljer den högsta viktade summan. Lägst numeriskt orderboks-id avgör lika poäng. Vi räknar aktieslag och behåller skilda serier.

| Val | Värden |
| --- | --- |
| Längd i observationsintervall | 2, 3, 4, 5 eller 6 |
| Riktning för prisförändringen under perioden och senaste intervallet | Var för sig −1 eller +1 |
| Vikt för dagsförändring, samlad omsättning och relativ omsättningsökning under perioden | Var för sig −2, −1, 0, +1 eller +2 |
| Vikt för liten spread | 0, 1, 2 eller 3 |

Det ger 5 × 4 × 5³ × 4 = 10 000 kombinationer. Signaler från samma tid och instrument delar utfall. De är inte oberoende försök.

## Läs kontrollperioden först

1. **Urval.** Bild 0–5 ger historik. Vid bild 6–11 väljer varje regel en aktie. Tre hämtningar senare jämförs förändringen i senast avslutat pris mot medelvärdet i samma ursprungliga grupp. Det måste finnas ett nyare avslut och minst två mätbara aktier. Bortfall kan snedvrida medelvärdet.
2. **Låsning.** När bild 14 kommit väljs regeln med högst genomsnittlig skillnad mot gruppen över samtliga sex utfall. Lägst regel-id avgör vid lika värde. Ingen regel väljs om alla har bortfall. Bild 12–14 används inte som startpunkter för resultat i urvals- eller kontrollperioden.
3. **Kontroll.** Från bild 15 följs det låsta valet under nya förutsättningar. `frozen.all` visar alla färdiga kontrolltillfällen. `frozen.spaced` tar vart tredje med början på bild 15 så att mätintervallen inte överlappar. `group` redovisar även hur många av samtliga regler som har full täckning. Ingen annan regel utses i efterhand.

En baspunkt är 0,01 procentenhet. `excessBps` är medelskillnaden mot jämförelsegruppen. `meanBidVsAskBps` jämför ett senare köpbud med det tidigare säljbudet. Budens ålder, tillgänglig volym, avgifter och faktiskt genomförande är okända. Inget av dessa mått är ett handelsresultat.

## När skedde avslutet?

En senare hämtning kan innehålla ett avslut som skedde före beslutet. Kontrollera detta innan du tolkar förändringen. Kör exempelvis

```sh
node experiments/signal-time.mjs ../signalprov-01/xsto.jsonl ../signalprov-01/locks
```

`snapshotLabels.earlier` räknar mätbara val vars slutpris redan hade registrerats på marknaden när kvittot skrevs. `later` räknar övriga mätbara val.

Den separata tidskontrollen kräver ett första rapporterat avslut inom 90 sekunder **efter** beslutskvittot och ett andra 180–270 sekunder efter det första. Vid varje steg används det första kvalificerade pris som syns i en hämtning. Listan kan ha missat verkliga mellanliggande avslut. Båda avsluten ska ha skett före stängningsauktionen. Val med mindre än sex minuter kvar räknas inte. `eventLabels.uniqueMeasured` räknar varje kombination av valt aktieslag och valtillfälle en gång. `frozen` gäller bara regelns val i kontrollperioden.

Har du redan en separat JSONL-fil med publika hämtningar från de första 20 minuterna efter stängning kan du ange den som tredje argument. Samma format gäller som för ursprungsfilen. Endast orderboks-id, handelsplats, valuta, pris och avslutstid behövs i aktieraderna. Det går att komplettera utfall utan att ändra några val. Standardkörningen gör inga hämtningar efter stängning.

Lägg till `--detail` sist för att få antal mätbara val och medelskillnad i baspunkter per regel. `n` och `excessBps` omfattar hela tidskontrollen. `auditN` och `auditExcessBps` gäller bara beslut från bild 15. Redovisa också hur många enskilda aktier och tidpunkter som faktiskt gick att mäta. Många varianter kan dela en enda prisrörelse.

## Vilka aktier får oftare nya avslut?

Kör `node experiments/signal-activity.mjs ../signalprov-01/xsto.jsonl`. Från bild 15 jämförs två grupper om fem aktier ur terminalens publika förhandsurval för 1 000 kr. Den första prioriterar högst omsättning. Den andra prioriterar hur många av de senaste fem intervallen som fått en ny avslutstid. Högst omsättning och därefter lägst numeriskt orderboks-id avgör lika utfall. Ingen rotationsregel används.

Vid nästa bild räknas hur många avslutstider som gått framåt. En oförändrad tid, en saknad tid och en ny tid räknas separat. `overlap` anger hur många val som gjordes i båda grupperna vid samma tidpunkt. Ett nytt avslut i en fördröjd lista kan aldrig bekräfta realtid.

De sista tre valen kan fortfarande sakna utfall när provet avslutas. Kort tidsrymd, fördröjning och många jämförda regler gör att slumpen lätt kan ge en imponerande vinnare. Läs om [överanpassning vid många historiska tester](https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf). Pröva en fryst regel under andra handelsdagar innan den bedöms på nytt.
