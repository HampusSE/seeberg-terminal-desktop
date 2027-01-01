# Gick valet att mäta?

Tänk dig att regeln valde en aktie kl. 10.00. Klockan 10.15 kommer en ny lista. Där står det att senaste avslut var 09.59. Kursen kan vara ny för dig och ändå vara för gammal för att utvärdera valet.

Öppna **Strategier → Datakvalitet**. Från **Min dag** går du direkt till det senaste datumet med beslut. Du kan också välja ett datum i **Laboratorium** och klicka på **Granska data för S05000** om det är din låsta regel. Läser du en annan regel i topplistan ligger låsningen ändå kvar.

## Spara en rapport

Välj **Vald dag → Spara rapport → Spara lokalt**. Terminalen kontrollerar underlaget från början i en egen tråd och sparar en HTML-fil i `%LOCALAPPDATA%\se.seeberg.terminal.desktop\Rapporter`. Klicka på **Öppna mappen** för att hitta den. Filen innehåller datum, provnummer, regel-id och sammanräknade resultat. Förvara den privat. Den läser inga nya kurser, innehåller inga kontouppgifter, chattar eller egna anteckningar och går att öppna utan internet.

Du kan spara en ögonblicksbild medan provet pågår. Filen ändras aldrig i efterhand. Spara på nytt när uppföljningen är klar. Exporten gäller framåttest med sparade listor och beslut. Arkivdagar visas separat.

Från projektmappen finns även ett lokalt kommando. Ange ett datum i provet, dess nummer, ett nytt filnamn som slutar på `.html` och datamappen. En befintlig fil ersätts aldrig.

```sh
node experiments/market-report.mjs 2026-12-30 2 dagsrapport.html state
```

## Följ ett beslut

På **Min dag** visar kortet **Strategiprovet** när sista beslutet kan fattas och hur länge fördröjda listor följs upp. En vanlig handelsdag är tiderna 17.19 och 17.50 i Stockholm. En halvdag är de 12.49 och 13.20. Håll terminalen öppen med publika uppdateringar aktiva till uppföljningens slut.

1. Välj en halvtimme i **Överblick**, eller klicka på orsaken du vill granska. **Beslutslogg** kan också filtrera på mätbara val, väntande beslut och intervall utan överlapp.
2. Välj **Visa** på en rad. Tiderna i tabellen är när avsluten skedde. Detaljerna visar när terminalen såg dem. Vid flera möjliga första avslut används det första som syntes i en sparad lista.
3. Det första giltiga avslutet måste ligga efter beslutet och högst 90 sekunder senare. Det andra måste vara 180–270 sekunder efter det första. Båda ska ligga före stängningsauktionen. Vi väntar i upp till sex minuter på själva rörelsen och ytterligare tjugo på att uppgifterna ska komma fram. Kontrollen kan köras senare om appen varit stängd.
4. En jämförelse mot gruppen kräver minst två mätbara aktieslag i samma ursprungliga urval. Om bara valet har två giltiga avslut kan vi beskriva dess rörelse, men ingen relativ skillnad.

En sen tid betyder att det första synliga avslutet i den delen av mätningen låg utanför tidsgränsen. Ett saknat avslut betyder att listorna saknade en användbar tid och kurs. Det kan ha skett andra avslut mellan två hämtningar. Du kan inte avgöra om handeln stod stilla utifrån en sådan lucka.

**Utan överlapp** tar första mätbara valet i beslutsordning. Därefter räknas nästa mätbara val vars första avslut ligger strikt efter det förra räknade parets andra avslut. Även olika aktier kan påverkas av samma marknadshändelse.

**Fördröjning** är tiden från första synliga avslutet efter beslutet till listan där det dök upp. Även sena första avslut ingår. **Kursens ålder** avser den redan kända kursen när beslutet fattades. Det är två olika mätningar.

## Många regler kan dela samma prisrörelse

Om 500 regler väljer samma aktie i ett beslut räknar vi ett aktieval. Väljer de samma aktie en minut senare blir det ett nytt aktieval. Om båda valen mäts på samma två avslut har vi fortfarande bara ett unikt prispar. Ett prispar identifieras med orderboks-id och de två avslutstiderna.

Antalet olika följder av val gäller hela den visade dagen. En ny aktie vid ett enda beslut räcker för att skilja två serier åt. Läs även [hur laboratoriet grupperar valen](Signalprov.md#när-många-regler-väljer-samma-aktie).

## Tolv regler i stället för att läsa tio tusen rader

I **Hela provet** kan du öppna **Hur många olika aktier väljer tolv regler?**. Första handelsdagen bestämmer vilka regler som ska jämföras. Den redan låsta regeln ingår alltid. Därefter tar vi den regel som vid flest av första dagens beslut tillförde ett aktieslag som gruppen ännu inte valt vid det tillfället. Lägst regel-id avgör lika antal. Det upprepas till tolv olika regler. Om första dagen saknar beslut får ingen senare dag ersätta den.

Från dag två mäts det genomsnittliga antalet olika aktieslag per beslut. Jämförelsen är det exakta förväntade antalet om de andra elva platserna lottats utan återläggning. Alla beslut räknas, även där avslut saknas. Varje avslutad dag med beslut får samma vikt, inklusive dagar med avbrott. Läs därför dagstabellen intill. Ett endagsprov kan bara visa urvalet.

Knappen räknar lokalt när du öppnar rutan. Klicka på uppdateringspilen i rutan för att läsa nya beslut. Kod och regel-id ligger fast när första dagen är klar. Senare kursutfall kan aldrig byta ut ett val.

I källkoden finns en separat kontroll av unika prispar i [panel-pairs.mjs](../experiments/panel-pairs.mjs). Den räknar om underlaget från minutlistorna. Den kan ta längre tid än att öppna vyn i appen.

## Följ hela provet

**Hela provet** använder bara regeln som låstes före start. Den har ingen topplista. En dag räknas i sammanfattningen när uppföljningen är slut och alla beslut är avgjorda. Vissa dagar kan vara kortare eller ha luckor. En dag markeras som ofullständig om en lista saknas i mer än 90 sekunder vid start, under dagen eller fram till uppföljningens slut. En dag med mätvärden väger ändå lika tungt som övriga dagar. Dagar utan mätvärden redovisas separat.

- **Valets rörelse** visar genomsnittet före kostnader. **Grupp** räknar på samma beslut, inklusive den valda aktien. **Skillnad** är valet minus gruppen. Ett val som faller 1 baspunkt när gruppen faller 3 ligger 2 baspunkter över gruppen. 100 baspunkter motsvarar en procentenhet.
- Först räknar vi ett snitt inom varje dag. Sedan får varje dag samma vikt. Jämför med utfallet när varje mätbart beslut väger lika. En lång dag kan få stor betydelse i det senare snittet.
- **Minst 6 min emellan** tar första beslutet för dagen, sedan första beslutet minst sex minuter senare, även om något av dem blev omätbart. Det här urvalet kan bestämmas innan utfallen är kända. Det skiljer sig från filtret **Utan överlapp** i beslutsloggen.
- **Utan bästa dagen** och **Utan sämsta dagen** räknar om snittet efter att ha tagit bort en dag i taget. Högst respektive lägst skillnad mot gruppen avgör. Vid lika värde används första datumet. Du behöver minst två dagar med mätvärden. Resultatet visar känsligheten för en dag och ger inget statistiskt säkerhetsintervall.

Om du granskar tusentals regler och väljer vinnaren efteråt behöver den ett nytt prov på andra dagar. [Harvey, Liu och Zhu](https://www.nber.org/papers/w20592) diskuterar hur många samtidiga tester påverkar tolkningen av finansiella resultat. Här behåller vi den ursprungliga regeln även när någon annan går bättre.

## Går det att få två avslut oftare?

**Jämför urval** jämför tätare uppdaterade avslutstider med hög omsättning. Båda urvalen räknas från samma sju sparade listor vid beslutet. Här är frågan om aktien fick ett mätbart prispar. Därför krävs ingen jämförelsegrupp. Vi räknar även tillfällen då båda valde samma aktie eller ingen gick att mäta.

Fliken visar alla beslut den valda dagen, från låsningen för en arkivdag.

## Vad kostade övningen?

Efter uppföljningen kan du välja **Spela upp dagen → Övning → Till slutet**. Med **Sparade observationer** ser du fyra kassor. Först dina val och sedan tre separata omräkningar där en sak ändras i taget.

| Rad | Det som ändras |
| --- | --- |
| Courtage | Växlar mellan noll och räkneexemplet 0,10 procent, minst 1 kr per affär. |
| Prisglidning | Noll byts mot 5 baspunkter per sida. Ett positivt värde byts mot noll. |
| Väntan | Noll byts mot minst 60 sekunder. En vald väntetid byts mot noll. |

Köp kräver alltid en senare observation. Kassorna kan köpa olika antal hela aktier och få olika många avslutade affärer. Klicka på en tid i **Första skillnad** för att gå till första gången köpbeslut, utförande, stopp eller kassavärde skilde sig. De alternativa kassorna visas bara vid slutet av återspelningen. Med ett valt stresstest visas bara den egna kassan.

**Realiserat** räknar sålda positioner. **Öppet** visar förändringen i en kvarvarande position utifrån senaste användbara bud och antagen säljkostnad. **Största fall** mäter nedgången från tidigare högsta värde, inklusive preliminära värderingar. Glidning, spread och avgifter är redan inräknade. Dra inte av dem igen.

Terminalen räknar också köpen där det senaste synliga avslutet vid köpet inte var senare än signalen. Budtid och möjlig volym är okända även när ett senare avslut finns. I strikt läge görs inga simulerade affärer på sådana publika listor.
