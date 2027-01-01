# Har vi hittat nästa stora rörelse?

Öppna **Marknad → Rörelsebevakning**. De fem aktierna under **Störst rörelse** är modellens kandidater till nästa handelsdags fem största uppgångar eller fem största nedgångar. Välj en rad för att läsa av pris, volym och tidigare rörelser. Riktningen bedöms separat. En aktie kan alltså vara värd att följa även när båda modellerna avstår från att gissa upp eller ned.

## Så kör du provet

1. Välj **Marknad → Modelltest → Starta 60 dagar**. En ny installation samlar först dagsdata. Det behövs normalt 21 handelsdagar inklusive senaste dagsslutet. Tidigare inläst historik kan ge en snabbare start. Den ger inga testpoäng.
2. Ha terminalen öppen med marknadsuppdateringar på någon gång mellan 17.50 och 08.55 nästa handelsdag, svensk tid. På halvdagar börjar fönstret 13.20. Ge appen tid att läsa hela listan. Dagens prognos behöver vara låst före 08.55. Den föregående kan följas upp fram till 09.00.
3. Öppna **Modelltest** efter nästa stängning för att se utfallet. Klicka på en tidigare prognos för att se vad som var känt just då. Provet följer 60 fasta handelsdatum från den första låsningen. **Pausa provet** behåller resultaten. Missade dagar ligger kvar som luckor.
4. Jämför först **Störst rörelse** med **Oftast i topp eller botten**. Jämför sedan riktning för samma aktier där båda modellerna tog ställning. Läs också antalet avståenden. En träffsäker modell som bara svarar en gång kan vara mindre användbar än den ser ut.

Appen gör allt lokalt med samma publika marknadslista som redan hämtas till **Marknad**. Det räcker att appen är igång i valfri vy. Om datorn sover, nätverket saknas eller appen är stängd kan dagar missas. Ingen schemalagd tjänst, bankinloggning, AI-kvot eller order behövs. [Börskalendern för Stockholm](https://www.nasdaq.com/european-market-activity/trading-hours?market=stockholm) i denna version täcker 2026 och 2027.

## Stäm av under pågående börsdag

Gå till **Marknad → Rörelsebevakning** när provet är aktivt. Rubriken **Så ligger femman till** visar en preliminär jämförelse mellan den låsta basdagen och samma publika lista som i marknadsvyn. Byt urval för att se var och en av de sex metoderna. **Vid låsning** visar basdagens slutkurs och förändring. **Hittills** visar dagens förändring. **Avslut** anger tidpunkten för senaste jämförbara avslut på varje rad. Välj raden för att se hur gammalt avslutet var när listan hämtades.

Förhandsvisningen kräver att prognosen kan återskapas, att den visade listan är yngre än 90 sekunder och att tillräckligt många aktier går att jämföra. En ny lista kan innehålla gamla avslut. Om jämförelsen försvinner ligger prognosen kvar. Det sker bland annat vid paus, efter stängning och när du läser ett tidigare datum. Bara avräkningen efter stängning påverkar modellens poäng och inlärning.

Från projektmappen kan du köra `node experiments/avstamning.mjs --public-read` om du använder projektets lokala datamapp och har rätt att läsa Avanzas publika lista. Kommandot öppnar `state/outlook.sqlite` med läsbehörighet, återskapar dagens låsta beslut från dagskurserna och kontrollerar att underlaget stämmer. Ingen ny prognos, träning eller avräkning sparas. Ett avvikande underlag stoppar kontrollen.

- `xsto` är antalet aktieslag på huvudlistan. `comparable` jämförs mot basdagen och `excluded` redovisar resten. `unmatchedPrior` räknar från basdagens håll.
- `proposed` visar femman i den ursprungliga ordningen. `book` identifierar aktieslaget även när bolaget har flera serier. `direction` är 1 för upp, −1 för ned och 0 för avstå. `ageSec` är avslutets ålder i sekunder när listan hämtades.
- `movement` och `baseline` räknar träffar bland fem vinnare respektive fem förlorare för modellen och **Oftast i topp eller botten**. `direction` på översta nivån räknar separata riktningsbeslut. Samma rangregler används som vid stängning.

Under öppettid är resultatet preliminärt. Listan är fördröjd och avsluten kan ha stor tidsskillnad. Stängningsprovet i terminalen använder sin egen hämtning.

## Vad kalendern vet

**Bolagskalender** visar nästa rapportdatum när Avanzas lista har ett sådant. En A- och en B-aktie är två rader. Ändringar visas när en ny lista kommer in. Två datum kontrollerades även mot utgivarna den 29 december 2026. [Investor](https://www.investorab.com/investors/financial-calendar) angav den 22 januari 2027 och [Volvo Group](https://www.volvogroup.com/en/news-and-media/events/2027/jan/fourth-quarter-and-full-year-2026.html) den 27 januari. Märkningen gäller just dessa datum och försvinner om listan ändras.

Lägg själv in exempelvis en stämma, X-dag eller kapitalmarknadsdag med källa. Händelser som är kända vid låsningen och infaller efter basdagen fram till och med måldagen följer med prognosen. En ändring i morgon skriver aldrig om dagens prognos. En markerad händelse kan sammanfalla med en rörelse utan att förklara den.

## Vad som räknas

| Mått | Beräkning |
| --- | --- |
| Urval | Aktieslag på XSTO med unikt orderboks-id. Den publika listan ska vara komplett, högst 90 sekunder gammal och ha giltiga dagssiffror för minst 90 procent av XSTO. |
| Historik | Minst 18 av 21 börsdagar ska finnas. Varje kandidat behöver bland annat priser 1, 5 och 20 handelsdagar tillbaka samt minst 15 dagsförändringar. Minst 80 procent av aktieslagen måste gå att bedöma. |
| Rang | Varje metod väljer fem. Vid lika värde kommer lägst numeriskt orderboks-id först. Utfallet jämför procentuell prisändring i samma valuta, avrundad till åtta decimaler vid rangordning. Minst 90 procent av basdagens rader måste kunna jämföras, med minst fem upp och fem ned. |
| Träff | För rörelse och jämförelselistorna räknas båda ytterkanterna. **Topp fem** får bara poäng för uppgångar och **Botten fem** för nedgångar. Saknade utfall redovisas separat. |
| Riktning | Bara de fem i **Störst rörelse** prövas. Rätt, fel, oförändrat, avstått och saknat hålls isär. Den parvisa jämförelsen kräver att båda tog ställning och priset ändrades. |

Kurserna är senast rapporterade avslut för rätt datum. En tunn orderbok, en uppdelning av aktier eller en utdelning kan ge stora utslag. Listan förändras när aktier tillkommer och försvinner. Det här provet mäter urval och riktning. Det saknar exekvering, spread och avgifter och kan därför inte visa lönsamhet.

## Vad modellen lär sig

Den fasta modellen i [outlook-model.json](../outlook-model.json) tränades på 73 610 observationer till och med 30 september 2026. Den använder tretton pris- och volymmått. Riktningen är tecknet på skillnaden mellan upp- och nedpoängen. Den avstår om skillnadens absolutvärde är mindre än ln(1,5). Poängen är inte kalibrerade sannolikheter.

En andra modell börjar med nollvikter. Den följer poängskillnaden, kursförändring för en och fem dagar, relativ volym, volatilitet, känd händelse och relativ utveckling mot marknaden. Först när dagens utfall kontrollerats uppdateras vikterna för nästa prognos. De första 20 mätbara rörelserna används för inlärning innan modellen får ange riktning. Modellen ersätter aldrig automatiskt den fasta.

Databasen `outlook.sqlite` i den lokala datamappen behåller dagarna, modellversionen, jämförelselistorna och kontrollsummorna. Vid uppföljning räknas prognosen om med det låsta underlaget. Ett avvikande resultat stoppar poängsättningen. En omstart får inte ge fler poäng.

Kör `node --test tests/outlook.test.mjs` i repots rot för att kontrollera bland annat en hel simulerad period, bortfall och omstart. Testerna använder inga bankuppgifter. Utvärdera en ny modell på nya, förutbestämda datum. Om en regel ändras efter att utfallet har lästs är de dagarna förbrukade som oberoende prov.
