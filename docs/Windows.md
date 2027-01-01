# Seeberg Terminal för Windows

Första gången öppnas **Räkneexempel**. Prova reglagen och välj **Till Min dag** för att gå vidare. Starta marknadsflödet om du vill följa börsen. Markera en stjärna i Marknad och gå tillbaka med **Alt D**. Du kan ändra vilken sida som öppnas genom att klicka på **Öppnas vid start**. [Läs om bolagsanalys, händelsearkiv, modelljämförelse och återspelning](Analys.md).

I **Strategier → Laboratorium** kan du följa [10 000 regler på samma publika marknadsbilder](Signalprov.md#strategilaboratoriet-i-terminalen). Du hittar det tidigare historiska provet under **Strategier → Dagskurser**.

Under **Strategier → Datakvalitet** kan du följa ett beslut från den tid då regeln valde aktie till den tid då ett senare avslut dök upp i listan. [Granska en dag, jämför hela provet och ändra en kostnad i taget](Datakvalitet.md).

Tryck **Ctrl K** i fönstret. Skriv ett namn, en ticker eller ett verktyg och tryck Retur. Knappen intill logotypen fäller ihop menyn. Dra i en tom del av titelraden för att flytta fönstret.

| Genväg | Vy |
| --- | --- |
| Alt 1–4 | Marknad, Jämför, Nyheter, Strategier |
| Alt 5–6 | AI-chatt, Simulator |
| Alt 7–9 | Idéjournal, Bevakning, Studier |
| Alt 0 | Aktiv handel |
| Alt A | Min Avanza |
| Alt B | Bolagsanalys |
| Alt D | Min dag |

**Om vyn** längst ned i menyn visar vad som går att göra där du är. Kortkommandona fungerar även när menyn är hopfälld.

**[Marknad](Marknad.md)** öppnar Stockholmsbörsen. Välj **Alla svenska listor** för att söka över handelsplatser. I **Nyheter** kan du välja **Byt bolag** och söka i hela den inlästa listan. Det påverkar inte frågan i AI-chatten. **Pausa** stoppar uppdateringarna av både listor och flöden. Pass och uppföljning av ett instrument styrs separat.

I **Marknad → Sparade grafer** byter upp och ned aktie i listans ordning. Förstora diagrammet och använd vänster och höger i diagrammet för att läsa en handelsdag i taget. Esc återställer storleken.

I **Marknad → Modelltest** kan du starta ett [lokalt test av rörelse och riktning](Modelltest.md) över 60 handelsdagar.

## Prova utan att logga in

Höj **Antal uppgångar** från sex till sju. Resultatet ska ändras från −400 till +200 kr. Med 10 kr i courtage per order blir det 0 kr. Klockan i titelraden öppnar [startbrief, notiser och uppföljning](Startbrief.md). Automatisk sammanfattning är ett separat val som bara gäller publika uppgifter.

1. Öppna **AI-chatt** med **Alt 5**. Välj **Kopiera till valfri AI**, skriv ”Analysera Volvo B” och tryck **Visa text**. Du ser exakt vad du kan kopiera. Ovanför skrivfältet ser du vad som hämtats. Klicka på raden för att se innehållet.
2. Stäng förhandsvisningen, öppna **Källor och inställningar** vid skrivfältet och välj **Skriv en idé**. Kontrollera bolag och underlag. Skriv själv vad du tror och vad som skulle få dig att ändra dig. Stäng formuläret om du bara vill prova. Tidigare sparade idéer finns i **Idéjournal**.
3. Öppna **Simulator → Övningskonton** om du vill testa en påhittad marknad utan Avanza MCP. Under **Köp och sälj** får du välja antal och granska övningsaffären. Ingen bankorder skickas.

## Jämför flera aktier

Tryck **Alt 2**. Välj **Sök aktie** och exempelvis Volvo B. Lägg till ytterligare en aktie. På varje rad har staplarna en gemensam skala kring noll. Två olika rader kan ha olika skalor. Priset och tiden visar senaste avslutet även för ett äldre pris. Utveckling och värdering kräver ett avslut den senaste handelsdagen i den svenska listan. Kurserna kan vara fördröjda.

Välj **Jämför i AI-chatten**. Du får ett utkast med de valda aktieslagen. **Ändra urval** tar dig tillbaka till tabellen. Du kan ändra frågan utan att byta bolagen. Öppna **Granska** eller **Visa text** för att se de faktiska källorna. Underlaget kan ha uppdaterats sedan du tittade på tabellen. När du lämnar jämförelsen med krysset vid rubriken syns åter ditt tidigare fria utkast. Utkasten ligger bara i minnet.

Stjärnorna för svenska aktier är gemensamma för **Marknad**, **Min Avanza → Listor** och **Bevakning → Min lista**. Även andra instrument kan vara favoriter i Min Avanza. Aktier från den svenska listan visas först. Vid en uppgradering läses de två äldre lokala listorna ihop. Det första manuella tillägget eller borttaget sparar det nya urvalet. De äldre lagringsposterna finns kvar för den tidigare appversionen. Inga stjärnor skrivs till banken.

I **Sparade dagskurser** kan du fortfarande jämföra historik för tio bolag. Se [marknadslistan](Marknad.md) för begränsningar och kontrollsteg.

## Från en aktie till en kalkyl

1. Tryck **Alt 8**. Under **Min lista** kan du skriva ett bolagsnamn, byta träff med piltangenterna och trycka Retur. Du kan också stjärnmarkera i **Marknad**. Listan sparas på datorn. Den är fristående från Avanzas bevakningslistor.
2. Välj aktien. **Studier → Bolagsstudie** jämför fyra perioder med medianen för andra aktieslag. Se [urval och bortfall](Studier.md#bolagsstudie). **Ta jämförelsen till AI** öppnar ett utkast med siffrorna. Du skickar det själv.
3. **Sätt kurslarm** fyller i aktien för Stockholmsbörsen i SEK. Välj gräns och spara för att aktivera larmet. [Så fungerar larmen](Startbrief.md).
4. **Räkna på en affär** öppnar aktien i **Simulator → Kalkyl**. Där kan du räkna med ett offentligt avslut i SEK eller skriva en egen köpkurs. **Använd senaste kurs** byter till senast inlästa pris. Kontrollera tiden. Du kan byta aktie och gå tillbaka till din kalkyl medan appen är öppen.

Prova 1 000 kr, en köpkurs på 100 kr och 5 kr i courtage per affär. Det räcker till nio aktier med 95 kr kvar. Välj **+10 %**. Efter försäljningen har du 1 080 kr, eftersom du betalade 5 kr vid köpet och 5 kr vid försäljningen. Kalkylen räknar med hela aktier och utelämnar skatt, spread, prisglidning och utdelningar.

Kalkylen påverkar varken ett övningskonto eller ett bankkonto. Övningskontona har tio aktier med egna fiktiva kurser. Du kan öppna samma aktie där om den ingår i urvalet. Du väljer pris och antal separat i övningen.

## Analysera ett bolag

**Alt 5** öppnar AI-chatten. Du kan börja med en fråga direkt. Raden ovanför skrivfältet visar vilket underlag terminalen tänker använda. **Tab** fyller i ett förslag och **Esc** döljer det. Knappen **+ Bolag** infogar ett namn i texten. Du kan använda den flera gånger.

| Skriv till exempel | Vad får AI:n vid automatisk hämtning? |
| --- | --- |
| Vad betyder P/E? | Frågan och eventuella egna utdrag. |
| Analysera H&M B | Kurser, nyckeltal, rapportutdrag och rubriker när de finns. |
| Jämför Investor B med Volvo B | En rad per aktieslag från samma uppdatering, med egna kurstider och eventuella börsrubriker. Upp till tolv aktieslag. |
| Hitta fem svenska bolag för de närmaste 30 dagarna | Ett urval av högst 25 bolag från de svenska listorna. **Visa bolag och urvalsmetod** visar hur urvalet gick till. |

**Om terminalen tolkar frågan fel** kan du klicka på källraden och ändra **Underlag för den här frågan** till **Svenska aktielistan** eller **Bara frågan och egna utdrag**. Ett kort bolagsnamn som ”Investor” kan matcha flera aktieslag i samma bolag. Då används det mest omsatta. Skriv ut aktieslaget om det spelar roll. Kontrollera alltid vad som står i granskningen.

I **Min Avanza → Utforska** finns även **Analysera i AI-chatten** för aktier i den publika listan. Då följer bolaget med till ett eget utkast. Klicka på krysset vid namnet för att återgå till den fria chatten. Vid en bred fråga lämnas det bolagets tidigare utdrag utanför.

### Så väljs bolagen

Terminalen använder Avanzas publika lista över svenska handelsplatser. Skriv ”Stockholmsbörsen” för att begränsa sökningen till huvudlistan. Handelsplatsen säger inte säkert var ett bolag har sitt säte.

Vid en bred sökning krävs bland annat pris i SEK, positiv omsättning, avslut senaste handelsdagen och jämförbar kursutveckling. Varje bolag räknas en gång utifrån Avanzas bolags-id. Högre omsättning avgör vilket aktieslag som tas med. Vid lika omsättning vinner lägre orderboks-id.

Urvalet växlar mellan hög omsättning, stark vecka, stark månad, nära rapportdatum och lågt positivt P/E. Frågor om dagens vinnare eller förlorare sorteras i stället efter kursrörelse. Modellen får bara kandidaterna, förklaringen och de matchande rubriker som finns. Den har inte läst alla rapporter. Historiska rörelser visar inte sannolikheten för en framtida uppgång.

### Granska och skicka

- **Hämta publika källor automatiskt** är på från början för bolagsmallarna. Du kan stänga av det via raden ovanför skrivfältet. Valet sparas på datorn. Marknadsflödets paus stoppar också nya automatiska uppslag. Övningsmallar har ett eget underlag.
- Bolagsuppslaget börjar när terminalen känner igen en aktie eller när du öppnar chatten från ett bolag. Den lokala tjänsten läser den publika marknadslistan, söker i inlästa börsmeddelanden och frågar Avanza MCP om vald orderbok. Den delar varken din fråga eller dina kontouppgifter med nyhetskällorna. Ett nyligen gjort uppslag kan återanvändas under en minut. **Granska** uppdaterar underlaget om det behövs.
- Vid analys av en enskild aktie ser du kurs, nyckeltal, historik, upp till fyra rapportutdrag och 15 rubriker från bolagsflödet, samt möjliga träffar i Nasdaqs meddelanden, datum och utdelningar när de finns. Läs tiderna. Avanzas sammanfattningar kan sakna publiceringstid. Rubriker ger ingen åtkomst till resten av artikeln. Saknade delar markeras i granskningen.
- **Ctrl + Retur** öppnar granskningen. Läs källorna eller välj **Visa hela frågan och allt underlag**. Först **Skicka fråga** skickar materialet till vald modell och kan använda kvot. När du läser svaret finns samma källor kvar under det. Du kan fortfarande lägga in egna utdrag. **Välj fler källor**, **Sparad kursbild** och **Skriv en idé** gäller det mindre analysurvalet. Sparade kurser kan läggas till manuellt när automatiken är av.

Den fria chatten och utkast som öppnats från ett bolag hålls isär. Svaren visas per AI-tjänst och finns bara i minnet. De försvinner när appen stängs. Vill du använda ett tidigare svar som underlag väljer du **Ta med i nästa fråga**. Kopiera bara uppgifter du vill dela. Innan en modell får frågan kan du granska text, mottagare och modell. Leverantörens villkor och avgifter gäller.

**Skicka fråga** startar tidtagningen. ”ChatGPT tänker” visas tills första texten kommer. Därefter visar chatten [svaret i delar](https://developers.openai.com/api/docs/guides/streaming-responses/). Andra leverantörer visar texten när svaret är klart. Du kan skriva nästa fråga eller byta vy under tiden. Rulla upp för att läsa i lugn och ro och välj **Till senaste** för att följa svaret igen.

**Stoppa svar** avbryter anropet från appen. Leverantören kan fortfarande räkna använd kvot. Om svaret bryts eller tar mer än tre minuter markeras det i chatten. Din fråga läggs tillbaka om du inte redan börjat skriva en ny. Granska på nytt för att skicka igen. **Kopiera svar** och **Ta med i nästa fråga** gäller färdiga svar.

Med **ChatGPT-plan** öppnar **Anslut ChatGPT** en engångslänk i din vanliga webbläsare. Öppna den inom en minut och avsluta inloggningen inom fem minuter. Du kan avbryta i appen. Stöd för kontot krävs. Terminalen lämnar ingen modellnyckel till de lokala verktygsvyerna. En API-nyckel som du anger i granskningen används för den frågan.

## Första kursbilden

Installationen innehåller inga prisserier eller personliga data. I en ny installation skapar den lokala tjänsten sin datamapp i `%LOCALAPPDATA%\se.seeberg.terminal.desktop\data`. En befintlig arbetsyta kan anges i stället.

1. Stäng programmet och en eventuell separat terminalserver. För att återanvända tidigare data skriver du den fullständiga sökvägen till din betrodda `state`-mapp i `%LOCALAPPDATA%\se.seeberg.terminal.desktop\workspace.txt` på en rad i UTF-8. Mappen ska redan innehålla `radar.sqlite`. Lämna bort textfilen om du vill börja från noll.
2. För nya uppslag behöver du en egen Avanza MCP och rätt att hämta uppgifterna. Lägg den fullständiga sökvägen till den betrodda projektmappen med `src/market.ts` på en rad i `market-root.txt` i datamappen och starta om. Miljövariabeln `AVANZA_MCP_DIR` har företräde. Tjänsten kan starta kod från den mapp du anger. Kontrollera kopplingen i **Simulator → Anslut**.
3. Öppna **Bevakning → Värdering → Bevaka bolag → En runda**, granska urvalet och välj **Starta lokalt**. Håll appen öppen. En hel runda tar ungefär tio minuter. Läs sedan om underlaget i Windows-fönstret.
4. Välj **Bevakning → Historiskt test** för att köra det historiska provet. När du har öppnat kontrollperioden kan du läsa in resultatet i **Strategier**.

I **Bevakning → Rapporter** kan du välja **Granska i AI-chatten** när ett utdrag finns. Utdraget följer med till ett utkast. Kontrollera det mot bolagets egen rapport.

Tjänsten lyssnar på `127.0.0.1:4371`. Om porten är upptagen kan du fortfarande läsa sparade kurser. Stäng den andra servern och starta om appen för att använda verktygen. När du stänger programmet upphör även körningar som behöver tjänsten. Det finns ingen automatisk bankinloggning.

## Min Avanza

Öppna **Min Avanza** med **Alt A**. För nya uppslag behöver du en egen betrodd [Avanza MCP](https://github.com/HampusSE/avanza-mcp) med installerade beroenden och Chrome. Följ anvisningarna under [Första kursbilden](#första-kursbilden). Terminalen läser TypeScript-moduler direkt från den mapp du anger. Modulernas laddning har kontrollerats med Avanza MCP 0.10.0. Kontrollera kopplingen efter uppdateringar av MCP:n eller Avanzas webbplats.

### Prova först utan konto

Öppna **Utforska** och sök exempelvis på Avanza Global eller Nvidia. Du kan också skriva ett namn med **Ctrl K** och välja **Sök hos Avanza**. Sökningen visar upp till tolv träffar per anrop. Kontrollera typ, valuta och orderbok. Välj ett instrument eller använd stjärnan för att spara ett i din lokala favoritlista. Favoriter finns kvar i appens lokala lagring tills du tar bort dem.

- En aktie kan ha dagsgraf, längre perioder, prisljus, glidande medelvärden, orderdjup, nyheter och rapporter. Välj **1 d** för nyheter och orderdjup. Grafpunkterna ligger i tidsordning med samma avstånd. Läs tiden med pekaren eller piltangenterna.
- Fondgrafen visar ett års utveckling i procent från seriens början. NAV har ett eget datum och en egen valuta. Avgift, risk och upp till tjugo rapporterade innehav visas när de finns.
- ETF och index kan ha en graf för dagen och förändring över flera perioder. För index visas även de medlemmar källan lämnar ut, högst 200. Streck betyder att en uppgift saknas.
- **Följ varje minut** hämtar en ny bild medan Utforska är aktiv. Byte av vy stoppar uppföljningen. Realtidsmarkeringen kräver att källan bekräftar realtid och att det senaste aktieavslutet är högst 30 sekunder gammalt. Kontrollera alltid tidpunkten. Underlag för en nyhet eller rapport kan vara äldre än kursen.

### Prova realtid utan att välja konto

Öppna **Min Avanza** med **Alt A**. Välj **Prova realtid · 2 min** till höger. Läs sammanfattningen, välj **Öppna BankID och starta provet** och kontrollera mottagaren i BankID. Om granskningstiden går ut väljer du **Tillbaka** och börjar om.

- Provet behöver två hela minuter före stängningsauktionen. Tiden börjar när Avanza har bekräftat inloggningen. Om tiden inte räcker avbryts starten.
- Terminalen hämtar kurser för Investor B. Avanzas egen inloggningssida kan visa konton. Läsaren går direkt till aktiesidan och hoppar över konton, innehav, transaktioner och listor. Provet använder ingen AI. Din eventuella startbrief körs separat.
- Den publika raden visar en ögonblicksbild vid starten om listan finns tillgänglig. Raderna från BankID-sessionen tillkommer efter ungefär 20 och 80 sekunder. Jämför avslutets ålder vid varje hämtning. Det påverkas också av hur ofta aktien handlas.
- Bara nya avslut efter start, högst 30 sekunder gamla, med bekräftad realtid under pågående handel kan användas. En signal kräver 21 sammanhängande avslutade minutstaplar. Ett överhoppat avslut kan alltså bero på en gammal tidsstämpel även när inloggningen lyckades.
- Av 1 000 fiktiva kronor får högst 250 kr användas för ett köp inklusive påslag och avgift. Om en hel aktie inte ryms kan kursprovet ändå visa om du har realtid. Inga order skickas.
- **Avbryt och koppla från** stoppar provet. Annars stängs den inbyggda anslutningen efter två minuter eller vid läsfel. Resultatet ligger då kvar i minnet tills du stänger det, ansluter på nytt eller avslutar appen.

### Prova automatiskt urval utan konto

Välj **Prova urval · 10 min** i Min Avanza före inloggningen. Du får se kassa, tid, riskgränser och hur aktier väljs. Med **Öppna BankID och starta provet** godkänner du ett pass med 1 000 fiktiva kronor som startar när inloggningen har bekräftats. Du kan avbryta från övre raden. Passet kräver tio hela minuter före stängningsauktionen. Läs [hur urvalet fungerar](Marknad.md).

Med **Jämför strategier · 30 min** följer du tre köpregler med 1 000 fiktiva kronor vardera. Starta från **Min Avanza** utan aktiv session. Granska upplägget och logga in själv. Du behöver inte välja konto. När handeln har mindre än 30 minuter kvar före stängningsauktionen kan provet inte starta. Vid avslutat prov stängs anslutningen och du kan växla mellan strategiernas beslut i resultatet. Läs [reglerna och begränsningarna](Marknad.md#jämför-tre-strategier).

### Anslut med BankID

1. Välj eventuellt **Transaktioner** och **Bevakningslistor**. Välj en lokal tidsgräns på 15 minuter, en timme eller åtta timmar. Det är en övre gräns. Banken kan kräva ny inloggning tidigare.
2. Välj **Granska åtkomst** och kontrollera urvalet. **Öppna BankID** gäller i två minuter efter granskningen. Avanzas inloggningssida visas i en egen WebView2-yta i terminalen. Välj BankID där, skanna koden med BankID-appen och kontrollera mottagaren. Du kan avbryta från den övre raden. När inloggningen har bekräftats döljs sidan.
3. När **Min Avanza** visar kontovalen, markera egna konton. Om den första kontoläsningen inte ger svar får den ett extra försök. Vid fortsatt väntan kan du trycka på **Försök igen** så länge sessionen är öppen. K1 är det första du markerar, K2 det andra. Välj **Visa valda konton**. Fäll ut ett konto för att se typ, namn när det finns och Avanzas konto-id. Använd bankens egna insättningsuppgifter vid en överföring. Kontrollera värdena hos banken. Summan av kontanter och värdepapper kan avvika från bankens kontovärde.
4. **Portfölj** visar en daterad bild med innehav, GAV, värde, orealiserat resultat och vikt utifrån värdepapper. Kontoöversikten kan även visa belopp för olika perioder. Bilden rensas efter 15 minuter. **Läs in konton igen** hämtar en ny bild i samma session utan att lägga till fler konton.
5. **Transaktioner** visar upp till en sida. **Listor** gäller hela användaren. Läsaren visar listalias och instrument-id om bankens svar går att tolka. En okänd lista betyder att läsningen inte kunde bekräftas. Stjärnan i Utforska fungerar också när bankens listor är otillgängliga.
6. **Koppla från** avslutar den lokala banksessionen och rensar kontobilden. Det makulerar aldrig en order eller en betalning hos banken.

Under ett särskilt lokalt kopplingsprov med `SEEBERG_READ_TEST=1` visar granskningen vad som tillkommer. Efter kontovalet prövar terminalen Investor B och en ny kontoläsning i samma session. Endast fasta resultatkoder skrivs till `read-check.log` i datamappen. Vanlig start har inte detta tillval.

### Sätt in pengar och öppna bankens egna sidor

Välj **Bankärenden → Sätt in pengar** när du är ansluten. Det öppnar [Avanzas insättningssida](https://www.avanza.se/overforingar/insattningar.html) i terminalen. Du väljer konto, belopp och metod hos Avanza. Terminalen fyller inte i formulär och känner inte till utfallet. Kontrollera status hos banken innan du försöker igen. Välj **Tillbaka till terminalen** när du är färdig och **Läs in konton igen** för att uppdatera portföljen.

Bankvyn kan visa andra konton än de du valt för portföljen. När du lämnar bankvyn försvinner den öppna sidan. Vänta tills du fått besked om eventuella pågående ärenden. Det behövs mer än en minut kvar av sessionen för att öppna en genväg. Tidsgränsen gäller även under ett bankärende. Nedladdningar, popupfönster och navigering till externa domäner blockeras. Vissa ärenden kan därför kräva bankens ordinarie app eller webbplats. Se [funktionsöversikten](Avanza.md).

### Granska portföljen med AI

**Granska AI-underlag** räknar vikter på datorn för alla delade konton, även om tabellen visar en filtrerad vy. Underlaget kan röja hur portföljen är sammansatt. Kontrollera rad för rad. Instrumentnamn är ett tillval för portföljanalysen. Summor, antal, kontonummer och transaktioner tas inte med automatiskt. Din egen fråga ingår. Instrumentanalysen gäller bara öppnat instrument. Du kan kopiera eller välja tjänst och modell. För ChatGPT krävs anslutning i **AI-chatt** eller i översiktens inställningar. Varje fråga om portföljen kräver att du själv godkänner den.

### Order och automatik

**Order** räknar på ett köp eller en försäljning av en aktie på XSTO i SEK. Ange antal, limit och din uppskattade avgift. Kontrollen prövar värdet mot kontanter och köputrymme utan kredit, eller mot antalet aktier i den delade bilden. Tidigare order kan ha påverkat utrymmet. En aktiesida som hämtades för mer än 90 sekunder sedan behöver uppdateras. Kontrollera även tiden för själva avslutet, särskilt vid stängd marknad.

**Öppna aktien hos Avanza** öppnar instrumentsidan i den inbyggda bankvyn. Konto, belopp och orderfält överförs inte. Du anger och bekräftar själv en eventuell order hos Avanza. Kontrollera öppna order, genomförda affärer och aktuellt saldo hos banken innan du överväger en ny order. Terminalen saknar bankorder, orderändring, makulering och verifiering av avslut.

**Automatik** använder endast fiktiva pengar. För [automatiskt urval](Marknad.md#automatiskt-urval) väljer du 500, 1 000 eller 10 000 kr och granskar reglerna för passet. Du kan också nå verktyget från **Marknad → Övningspass**.

För ett pass med en enskild aktie väljer du en svensk aktie. Logga in och granska ett pass för två, tio eller trettio minuter eller resten av handelsdagen. Ett lokalt pass använder samma session även när du växlar vy. Stängning eller frånkoppling avslutar det. En ny signal behöver 21 sammanhängande avslutade minutstaplar. Saknad realtid ger inga affärer. Vid ett läsfel stannar passet. Avgifter och riskgränser följer modellen i Aktiv handel.

Publika sökningar och grafer för längre perioder använder fortfarande Chrome utan synligt fönster. De delar ingen bankinloggning. Den inbyggda vyn används för dagens kurser, konton, tillval och lokala övningspass efter inloggning.

## Aktiv handel

Tryck **Alt 0** och välj ett bolag. Välj ett historiskt tidsfönster och **Kör historiskt prov**. Avanza MCP hämtar publika minutkurser. Du behöver ingen bankinloggning för det. Alla belopp i passen är fiktiva. Det finns ingen funktion för bankorder.

### Läs resultatet

- Grundvalet tar de senaste avslutade minuterna fram till fem minuter före stängning. På en vanlig Stockholmsdag blir sista halvtimmen då 16.55–17.25. [Nasdaq beskriver stängningsauktionen och halvdagarna här](https://www.nasdaq.com/european-market-activity/trading-hours).
- Vid ett 30-minutersprov krävs 30 staplar och ytterligare 21 före start. Den första signalen jämför två enkla glidande medelvärden, SMA 5 och SMA 20, vid två stängningar i följd. Om någon minut saknas visas luckorna och resultatet döljs. Noll affärer med en komplett serie är däremot ett giltigt utfall.
- Välj **Senaste minuter inkl. auktion** för att använda Avanza MCP:s egen historiska simulering. Den utgår från sista avslutade stapeln. Terminalen kontrollerar täckningen inom provet. Här redovisar MCP inte alla enskilda luckor före start.
- Historiskt ger en korsning uppåt ett simulerat köp tidigast vid nästa minutstapels öppning. En korsning nedåt ger en försäljning. Högst 25 % av startkapitalet används per köp. Modellen räknar med 0,10 % courtage, minst 1 kr, och 0,05 % sämre pris vid både köp och försäljning. Passet tillåter högst tio avslut. En förlust på 1 % utlöser en stoppregel, men utfallet kan bli sämre. En kvarvarande position värderas vid sista observationen. Orderdjup och kötid ingår inte.
- **Räkna på en affär** har egen budget och fast avgift per sida. Kontrollera kurs och tid över inmatningsfälten. Kalkylen påverkar inget pass.

### Följ en aktie med BankID

Välj **Följ i Min Avanza**. Anslut med BankID om du inte redan har en aktiv session. Välj aktien i Utforska och välj **Följ varje minut** eller öppna **Automatik** för ett simulerat pass.

### Jämför med tidigare dagar

Dagsanalysen använder upp till ett års sparade stängningar. Den visar bland annat förändring över 5 och 20 handelsdagar, skillnaden mot korgen och spridningen i de senaste 20 dagsförändringarna. Efter de första 20 stängningarna jämförs femdagarsperioder utan överlapp. Bara perioder som börjar med samma förhållande mellan SMA 5 och SMA 20 som vid den senaste sparade stängningen räknas. Minst tio sådana perioder krävs för att visa median, sämsta utfall och antal positiva perioder. Utfallet är historiskt och saknar handelskostnader.

**Granska i AI-chatten** öppnar ett lokalt utkast med bolag, datum och tillgängliga resultat. Läs igenom det innan du själv väljer att skicka något.

## Så läser jag siffrorna

- I **Marknad → Sparade grafer** är kursen över diagrammet sista stängningen i den sparade serien. Perioden börjar vid sista tillgängliga stängning på eller före motsvarande datum. **Max** börjar första dagen i serien. Kurvan visar kursförändring i procent. Inga utdelningar läggs till separat.
- **Korgen** ger alla tio aktier lika vikt första dagen. Därefter behåller varje del sitt ursprungliga antal. Saknas en serie eller skiljer sig datumen döljs korgen. Välj en enskild aktie i menyn för en direkt jämförelse. Skillnaden visas i procentenheter.
- Största nedgången räknas från en tidigare topp i den valda perioden. Årsvolatiliteten bygger på stickprovsstandardavvikelsen i dagliga procentförändringar gånger roten ur 252. Intervallet bygger på stängningar.
- **Bolagsdata** och nyheter är separata ögonblicksbilder. De visar inte vad man visste vid markörens historiska datum. Under **Nyheter** öppnas godkända artikellänkar i en separat läsare inne i appen. Välj **Tillbaka** för att stänga artikeln. **Strategier** har egna fasta perioder, kostnader och en egen jämförelse.

## Bygg från källkod

Vill du köra hela terminalen ska du använda Windows-bygget nedan. Filen `Starta lokal webbvy.cmd` öppnar en separat, begränsad övningsvy i webbläsaren. De två versionerna behöver samma lokala port. Kör en i taget.

Använd Windows x64, WebView2, Visual Studio med C++ för skrivbordet, Windows SDK, stabil Rust för MSVC och Node.js 24 med npm (minst 24.14). Kör från repots rot. Bygget hämtar beroenden, Node-licensen och verktyg för NSIS. Det använder en kopia av din lokala Node-körfil.

```powershell
npm ci --ignore-scripts
npm --prefix desktop ci --ignore-scripts
npm --prefix desktop run windows
cargo test --manifest-path src-tauri/Cargo.toml --release --locked -- --include-ignored --skip bank::tests::public_webview
```

Bygg först så att de lokala resurserna finns. Paketeringsprovet använder en egen tillfällig datamapp och en ledig lokal port som Windows väljer. Det kontrollerar att två tjänster inte kan använda samma port. Den vanliga appen använder fortfarande 4371. Installationsprogrammet ligger normalt i `src-tauri\target\release\bundle\nsis`. Om du satt `CARGO_TARGET_DIR` ersätter den mappen `src-tauri\target`. Bygget är osignerat.

För enhetstesterna kör du `npm test` i roten. Committera aldrig datamappen, byggmappen, installationsprogrammet eller egna anslutningsuppgifter.

### Kontrollera en ny version

Kör `npm test` i projektmappen. För ett längre prov utan nätåtkomst kör du `node tests/insights-session.mjs`. Det använder 20 påhittade handelsdagar och en egen tillfällig mapp. När Windows-bygget är klart kan du köra `node tests/insights-flow.mjs` med Chrome och `AVANZA_MCP_DIR` konfigurerade. Det öppnar ett separat testfönster med påhittade data.

I `npm test` ingår 1 152 kombinationer av budget, positionsstorlek, courtage, väntan, prisglidning och störningar. Återspelningen stäms av mot en separat beräkning av kassan vid varje observation.

Det långa provet innehåller en halvdag och två omstarter per handelsdag. Det läser tillbaka 10 330 listor och kontrollerar 9 590 beslut för var och en av de 10 000 reglerna samt 331 modellomgångar. Det kontrollerar även gruppen med tolv regler under de 19 följande dagarna och sparfunktionen samtidigt som startsidan hämtas. Du kan också [kontrollera en sparad dag](Signalprov.md#kontrollera-besluten-för-en-dag) helt lokalt.

Efter ett färdigt Windows-bygge kan du köra `node tests/packaged-report.mjs`. Det startar den paketerade lokala tjänsten med påhittade listor i en tillfällig mapp på en egen port. Det kontrollerar rapportens HTML och läser om de ursprungliga 44 besluten. Ingen marknadshämtning eller inloggning behövs.

För att testa branschkartan finns `node tests/sector-smoke.mjs --preview`. Byt till `--public-read` om du har tillstånd och vill göra ett publikt läsprov. Det hämtar Sverigelistan och en lista per bransch. Upp till 16 branscher och fyra sidor per lista stöds. Provet matchar varje orderboks-id en gång, räknar tillbaka utgångskursen för tre scenarier per användbar aktie och kontrollerar att en direkt upprepning stoppas. Det använder en tillfällig databas i minnet. En ny körning av kommandot gör nya hämtningar.

1. Kör `node desktop/scripts/check-portfolio.mjs` efter installation av skrivbordets beroenden. Provet ritar vyerna med påhittade uppgifter. Kontrollera bland annat att en aktiekurs förlorar realtidsmarkeringen efter 30 sekunder.
2. För ett frivilligt läsprov med tillstånd, sätt `AVANZA_MCP_DIR` till din granskade MCP-mapp och kör `node tests/market-smoke.mjs --public-read`. Provet använder en ny Chrome-session utan inloggning. Det söker upp Avanza Global, Nvidia, XACT Norden och OMXS30, jämför instrumenttyp och id och kontrollerar att grafpunkterna är i tidsordning. Ett godkänt prov säger inget om tillgången till realtidskurser.
3. För att prova den gemensamma sessionen, starta programmet med miljövariabeln `SEEBERG_READ_TEST=1` och följ [Anslut med BankID](#anslut-med-bankid). Efter kontovalet ska Investor B öppnas i samma session och en ny kontobild hämtas. I datamappens `read-check.log` ska den nya körningen visa `same_session_ok` och `refresh_ok`. Tillvalen får separata resultat. En delvis läst lista eller okänt resultat ska visas som sådant. Koppla från, kontrollera att uppgifterna försvinner och stäng programmet. Ta bort miljövariabeln innan nästa start.
4. Kontrollera under öppen handel att **Följ varje minut** uppdaterar tidsstämpeln. Vid gammal eller obekräftad kurs ska markeringen för verifierad realtid saknas och ingen simulerad affär få göras. Provet kräver ingen riktig order.

Kör `node --test tests/embedded.test.mjs` för simulerade bankärenden utan nätverk. För ett frivilligt uppkopplat WebView2-prov med tillstånd, kör `cargo test --manifest-path src-tauri/Cargo.toml --release --locked bank::tests::public_webview -- --ignored`. Det använder en dold vy för offentliga uppslag av Investor B och Avanza Global. De äldre Chrome-proven för separata fönster verifierar inte den nya inloggningen.
