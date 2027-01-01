# Från en rubrik till ett beslut

En aktie stiger 2 procent efter rapporten. Ser det lika intressant ut om andra bolag steg 3 procent samtidigt? I Windows-appen kan du gå tillbaka till vad du faktiskt visste, se hur aktien rörde sig och sedan granska om ett köp ens hade fått plats i en övningskassa.

[Min dag](#min-dag) · [Nyheter](#vad-visste-jag-då) · [Bolag](#vad-kräver-dagens-kurs) · [Modeller](#när-väljer-modellerna-olika) · [Återspelning](#spela-upp-en-handelsdag) · [Kostnader](#vad-kostar-en-affär)

## Min dag

Stjärnmärk en aktie i **Marknad** och tryck **Alt D**. Till vänster ser du kursen, förändringen under dagen och de senaste händelserna. Till höger hittar du kommande rapporter, egna uppföljningar och läget i strategiprovet. Klicka på bolaget eller rubriken för att gå vidare.

- **Sedan sist** jämför senast sparade lista från föregående besök med den aktuella. Tidpunkten för jämförelsen står under tabellen. Kursen kan avse ett äldre avslut. Ett streck betyder att en jämförelse saknas. Förändringen tar inte hänsyn till utdelning eller split.
- **Nästa hållpunkter** visar de fem närmaste datumen. Egna uppföljningar går först samma dag. Därefter avgör omsättning och lägst orderboks-id. Har du inga stjärnmärkta aktier visas rapporter från Stockholmsbörsen. Kontrollera datumet hos bolaget.
- Med **Öppnas vid start** växlar du tillbaka till Marknad som startsida. Din [startbrief](Startbrief.md) styrs separat under klockan.

## Vad visste jag då?

Gå till **Nyheter → Händelsearkiv**. Sök på en rubrik, välj ett bolag eller filtrera på **Min lista**. Ange datum och klockslag för Stockholm och tryck **Visa då**. En minut som förekommer två gånger vid övergången till vintertid går inte att välja.

Källan kan ha publicerat en uppgift långt innan terminalen läste den. Arkivet bevarar första mottagning, eventuell uppdatering och publiceringstid när den finns. Ett senare avslut visas först från den tid då listan med avslutet togs emot. **Öppna aktien** och **Till AI-chatten** tar dig vidare till aktuella uppgifter.

**Jämför reaktioner** gäller hela det filtrerade urvalet, även raderna på nästa sida. Välj 5 minuter, 30 minuter, 1 handelsdag eller 5 handelsdagar.

1. Vi söker ett senare avslut inom fem minuter efter mottagningen eller nästa öppning. Det får ha kommit fram högst 20 minuter efter avslutet. En namnträff i en rubrik räcker aldrig för att koppla en aktie till ett pris.
2. Efter 5 och 30 minuter tillåts högst tre minuters avvikelse framåt. Efter 1 och 5 handelsdagar använder vi samma lokala klockslag, med upp till fem minuters avvikelse framåt. Vi fyller aldrig i ett saknat pris.
3. I samma bolag räknas det första mätbara tidsfönstret. Fönster som börjar innan det tar slut får stå över. Vid lika starttid avgör mottagningstid, sedan händelse-id. Alla händelser finns kvar i listan.
4. **Mot andra** utgår från andra bolag på Stockholmsbörsen i SEK i samma två listor. Deras avslut ska ligga högst 90 sekunder före aktiens respektive avslut. Ett aktieslag per bolag väljs efter omsättningen vid start, därefter lägst orderboks-id. Minst 20 andra bolag och 60 procent av starturvalet måste kunna följas. En rad kan därför ha en mätbar aktierörelse men sakna jämförelse.
5. För varje par drar vi av de andra bolagens medianrörelse. Tabellen visar medianen av dessa skillnader i procentenheter. I exemplet ovan blir skillnaden −1 procentenhet. **Högre / par** visar hur många gånger aktien gick bättre än jämförelsegruppen. Det är en beskrivning av samtidiga rörelser. Urval, andra besked och ojusterade kurser kan påverka resultatet.

Arkivet bygger på det som lästs medan terminalen varit öppen. Där ingår tillgängliga börsmeddelanden, bolagsrubriker, rapportämnen och makronyheter från bland annat SCB, Riksbanken och ECB. Rubriker klassas automatiskt. Utdrag kan avse äldre publiceringar. När du öppnar **Rapporter och ägare** hämtas bolagsunderlag via [Avanza MCP](Windows.md#analysera-ett-bolag) om flödet är igång. En ny fråga till en AI är ett separat steg.

För tio förvalda aktieslag kan du själv hämta utdrag från [FI:s insynsregister](https://www.fi.se/sv/vara-register/fis-marknadsregister/insynshandel/) och [blankningsregister](https://www.fi.se/sv/vara-register/fis-marknadsregister/blankning/register/). Insynsutdraget gäller första sidan och sparas som grupper utan personnamn. Flera läsningar kan innehålla samma affärer. Ändringar av blankningsandel i Avanzas lista visas som en egen källa. Avsaknad av uppgift betyder inte noll.

## Vad kräver dagens kurs?

Tryck **Alt B** och sök efter ett aktieslag i SEK på Stockholmsbörsen.

- **Översikt** visar bland annat lönsamhet, rörelsens kassaflöde i förhållande till vinst, skuldsättning och ägarförändring. Period och valuta för vissa nyckeltal kan saknas. Kontrollera dem i rapporten. Ett okänt värde kan varken klara eller underkännas i en kontroll.
- **Hämta branscher** hämtar en publik lista per bransch. En komplett karta kan uppdateras efter ett dygn och används i högst 31 dygn. Upp till fem andra bolag visas, i första hand med liknande börsvärde. Branschtillhörighet säger inget säkert om vilka bolag som konkurrerar.
- **Värdering** utgår från vinst per aktie. Välj 3, 5 eller 10 år, årligt avkastningskrav och tre antaganden om vinsttillväxt och slutligt P/E. Slutkursen är framtida vinst per aktie gånger slutligt P/E. Nuvärdet fås genom att diskontera slutkursen med avkastningskravet. Utdelning, skatt och avgifter ingår inte. Positiv vinst och kurs krävs, och rapporterat P/E får avvika högst 5 procent från kurs delad med vinst per aktie.
- Skriv ned vad du tror, det bästa motargumentet, vad som skulle ändra din bedömning, källa och uppföljningsdag i **Min tes**. Lägg gärna till konkurrensfördelar, kapitalanvändning och ägarbild. Du kan spara scenarierna med tesen. **Spara ny version** lämnar tidigare bedömningar kvar. De tolv senaste visas.

## När väljer modellerna olika?

I **Val per omgång** ser du om modellen avstod, om uppföljningen pågår eller om ett avslut kom för sent. Det går också att [granska mätbarheten för den låsta regeln](Datakvalitet.md) vid varje ordinarie beslut. Modellomgången har en egen mätstart.

**Strategier → Jämför modeller** använder det första godkända beslutet i varje halvtimmesintervall från ett pågående [strategiprov](Signalprov.md#strategilaboratoriet-i-terminalen), om uppföljningen ryms och föregående mätfönster är slut. Gamla dagar får inga nya förhandsval.

Modellerna får samma urval på högst tolv aktieslag. Den låsta regelns val och upp till två aktieslag med färska bolagshändelser får plats först. Övriga tas med i omsättningsordning. Lika poäng avgörs av högst omsättning och sedan lägst orderboks-id.

Under **Val per omgång → Vid låsningen** ser du hur många av aktieslagen som hade kompletta nyckeltal och direktkopplade bolagsnyheter. Terminalen använder kända bolagsrubriker och rapporthändelser från de senaste 48 timmarna. Den läser högst 2 000 sådana poster, senast mottagna först. En allmän rubrik som bara råkar innehålla ett bolagsnamn räcker aldrig för ett val. När nyhetsmodellen avstår kan det bero på att terminalen saknade underlag eller att de färska händelserna gällde andra aktier. En tom rad säger inget om vad som publicerats i andra källor.

Den lokala dagskontrollen räknar om alla sju modellval. Den kontrollerar kursrörelse och spread mot de sparade listorna. För nyckeltal och händelser kan den verifiera valet utifrån de låsta uppgifterna. Den kan inte avgöra om en källa hade rätt eller om terminalen missade en tidigare publicering.

För äldre omgångar visas enbart det sparade urvalet. **Öppna händelsearkivet** visar dagens lokala arkiv. Senare rubriker där får aldrig påverka ett tidigare val.

| Modell | Vad som avgör valet |
| --- | --- |
| Hög omsättning | Mest omsatt i kronor. Enkel referens för de andra modellerna. |
| Trend och Motström | Högst respektive lägst kursförändring över sex listintervall. |
| Fundamenta | Flest godkända kontroller av kapitalavkastning, kassaflöde mot vinst, nettoskuld mot EBITDA och vinstmarginal. Alla fyra behöver vara kända. |
| Nyhet | Senast mottagna direktkopplade bolagshändelse med känd publicering inom 48 timmar. Rubriken behöver inte vara positiv. |
| Trend med riskfilter | Trendvalet vid positiv trend, dag över 0 och högst 5 procent, högst 15 baspunkters spread och avslut yngre än 20 minuter. |
| Låst regel | Det val som redan sparats i laboratoriet. |
| AI | Ett val eller avstående från en separat fråga som du själv granskar och skickar. |

Mätningen börjar tre minuter efter låsningen. Vi letar efter ett första avslut inom 90 sekunder efter mätstart och ett andra 180–270 sekunder efter det första. Därefter finns en marginal för fördröjd leverans. Tabellen visar rörelser före kostnader i baspunkter. 100 baspunkter motsvarar 1 procent.

**Olika val** räknar hur ofta två modeller valt samma aktie. Skillnaden visas bara för omgångarna där de valde olika aktier och båda utfallen gick att mäta. **AI mot övriga** jämför mätbara par, även när valet blev detsamma. Den som bara skickar AI-frågor vissa dagar gör samtidigt ett eget urval.

**Granska AI-fråga** visar exakt vilket publikt underlag som ingår. Om du skickar frågan används din ChatGPT-plan. Ett försök per Stockholmsdag gäller även vid avbrott. Sena eller otydliga svar kasseras. En startbrief förbrukar inget försök i modelltestet. Ingen modell kan lägga order här.

## Spela upp en handelsdag

I **Övning** kan du gå **Till slutet** för att [jämföra kostnader](Datakvalitet.md#vad-kostade-övningen) och skilja realiserat resultat från en öppen position.

Välj **Strategier → Återspelning** när dagens uppföljning är slut, normalt 20 minuter efter börsens stängning. Välj en inspelad dag och en regel. Spola med tidslinjen eller välj 1×, 10× eller 100×. I en importerad urvalsdag är **Bara efter låsning** förvalt för den låsta regeln.

- **Strikt** visar besluten och senare avslut. Äldre publika listor saknar bekräftad realtid och tid för buden. Därför blir det inga simulerade affärer i det läget.
- **Övning** räknar på de sparade listpriserna. Ett köp kan ske tidigast på en senare observation. Välj 500, 1 000 eller 10 000 fiktiva kronor och en gräns på 10, 25 eller 50 procent per köp. Stresstest kan lägga in en datalucka, ett handelsstopp eller ett prisfall. Källan och regelns ursprungliga utfall förblir oförändrade.
- Efter tre minuter, vid förlust på 1,5 procent i positionen, vid förlust på 1 procent av startkapitalet eller nära stängning kan övningen sälja. Det finns ingen garanti för en viss säljkurs. Saknas en användbar kurs kan positionen stå kvar med en preliminär värdering.
- Välj **Utan simulerat köp** i beslutsloggen. Där finns även val som följdes av kursfall. Klicka på ett klockslag för att gå tillbaka till det som var känt när beslutet fattades. En senare uppgång är ingen uppgift om vad du hade kunnat tjäna.

## Vad kostar en affär?

I **Min Avanza → Automatik** för eget urval och i återspelningens **Övning** väljer du courtage, prisglidning och väntan. Grundantagandet är 0,10 procent, minst 1 kr per sida. **0 kr** är ett eget antagande. Kontrollera alltid vad som gäller för ditt konto i [Avanzas prislista](https://www.avanza.se/konton-lan-prislista/prislista/courtageklasser.html).

Köp räknas från säljbudet, försäljning från köpbudet. Spreaden ingår redan. Prisglidningen är 0, 5, 15 eller 50 baspunkter per sida. Kalkylen avrundar till hela ören till din nackdel och tar bara hela aktier som ryms med avgift. Extra väntan på 5, 30 eller 60 sekunder är en minimitid. I ett inloggat urvalspass måste ett senare verifierat prispar klara kontrollerna. En väntande köpsignal förfaller efter 150 sekunder.

## Vad sparas?

Uppgifter för de nya vyerna sparas i `insights.sqlite` i den lokala datamappen. Håll mappen privat. Händelser gallras vid marknadsuppdateringar efter 365 dagar eller vid fler än 100 000 poster. Kursunderlag för jämförelsebolag gallras efter 15 dagar. Teser och modellomgångar lagras separat från händelserna. Dina anteckningar ingår inte i startbriefen, bolagsuppslaget eller modelltestet.

Strategilaboratoriet använder sin befintliga fil `strategies.sqlite`. Återspelningen öppnar den skrivskyddat. Datorn, terminalen och det publika flödet behöver vara igång för nya observationer. En lucka fylls aldrig i med data som blev kända i efterhand.
