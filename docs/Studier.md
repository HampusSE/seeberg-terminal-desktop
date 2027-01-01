# Studier i Seeberg Terminal

Öppna **Studier** i sidomenyn. I **Rapportutfall** kan du öppna både den ursprungliga prognosen och rapporten. I **Simulerade avslut** kan du byta mellan tre räkneexempel. Båda går att prova utan Avanza-konto. Exemplen skickar inga frågor till någon AI.

## Bolagsstudie

Öppna **Studier → Bolagsstudie** i Windows och sök en aktie. En aktie du öppnar från **Bevakning → Min lista** följer med direkt. Staplarna visar aktien och medianen för övriga aktieslag med samma handelsplats, valuta och senaste handelsdag i den inlästa listan.

Ett pris måste vara positivt och ha en avslutstid. Dagen avser Stockholmstid. Finns inget avslut den senaste dagen visar vi ingen skillnad för aktien. Varje period räknas för sig. Antalet bredvid staplarna visar hur många andra aktieslag som har ett värde för just den perioden. Två aktieslag i samma bolag räknas var för sig. Varje aktieslag väger lika. Skillnaden anges i procentenheter. Du kan granska siffrorna i ett AI-utkast eller [räkna på en affär](Windows.md#från-en-aktie-till-en-kalkyl).

## Rapportutfall

Två fall är manuellt kontrollerade. Estimaten återges av Finwire hos Placera. Båda bygger på 14 analytiker. En procentuell avvikelse räknas som utfall minus prognos delat med prognos. Vid en prognos på noll eller lägre visas enbart skillnaden i kronor.

| Tredje kvartalet 2026 | Estimat, Mkr | Utfall, Mkr | Avvikelse | Rapportdagens kursrörelse |
| --- | ---: | ---: | ---: | ---: |
| Volvo B, justerat rörelseresultat | [14 703 den 21 oktober](https://www.placera.se/telegram/volvo-volvo-vantas-redovisa-14-703-miljoner-kronor-i-justerat-rorelseresultat-bloomberg-20261021) | [14 693 den 23 oktober](https://www.volvogroup.com/en/news-and-media/news/2026/oct/volvo-group--the-third-quarter-2026.html) | −0,07 % | −1,12 % |
| Sandvik, justerad EBITA | [8 265 den 20 oktober](https://www.placera.se/telegram/sandvik-sandvik-vantas-redovisa-8-265-miljoner-kronor-i-justerat-ebita-factset-20261020) | [8 477 den 22 oktober](https://www.home.sandvik/se/nyheter-och-media/nyheter/2026/10/del%C3%A5rsrapport-tredje-kvartalet-2026/) | +2,57 % | −4,94 % |

Prognosen ska vara publicerad en tidigare dag och matcha bolag, kvartal, enhet och mått. Båda rapporterna publicerades före öppning. Kursrörelsen kommer från sparade dagskurser och avser föregående stängning till rapportdagens stängning. Utan den lokala dagsserien saknas kursreaktionen. Flera andra händelser kan påverka dagskursen. Två historiska exempel räcker inte för att förutsäga nästa kursreaktion.

## Insynshandel, ägare och blankning

- **Hämta insynshandel** läser första resultatsidan per bolag i [FI:s insynsregister](https://marknadssok.fi.se/publiceringsklient/sv-SE/Search/Search?SearchFunctionType=Insyn). Endast valt ISIN visas. Den sista anmälan kan vara avklippt. Kontrollera anmälnings-id före summering över tid. För ett större urval kan du läsa en svensk CSV-export i fliken. Filen lämnar aldrig fliken. Datumgränsen gäller publicering hos FI. En senare rättelse kan ha ersatt tidigare information.
- I summeringen ingår förvärv och avyttring av hela aktier till positivt pris i SEK. Övriga kategorier, ofullständiga rader och senare publiceringar redovisas separat. Vid statusmarkering eller möjlig dubblett undantas hela berörda ISIN i urvalet. Rader i en anmälan är ofta delavslut. [A004D893-1](https://marknadssok.fi.se/Publiceringsklient/sv-SE/Rapportsammanst%C3%A4llning/Index/A004D893-1?s%C3%B6kfunktion=Insyn) är ett exempel med åtta rader som summerar till en miljon Volvo B. Anmälan gäller den 17 november 2026 och en närstående juridisk person.
- **Ägarförändringar** jämför tre aktieslag i Industrivärdens [bokslut 2025, sida 2](https://www.industrivarden.se/globalassets/delarsrapporter/engelska/2025/2025-12m.pdf) och [niomånadersrapport 2026, sida 2](https://www.industrivarden.se/globalassets/delarsrapporter/engelska/2026/delarsrapport_9m-2026_eng.pdf). Antalet Volvo B ökade från 29 till 31,2 miljoner mellan rapportdatumen. Novemberköpet ligger efter båda rapporterna. En fullständig ägarlista kräver fler källor. För anmälda gränspassager finns [FI:s börsinformation](https://www.fi.se/sv/vara-register/fis-marknadsregister/borsinformation/).
- **Hämta från FI** sparar en daterad bild av [FI:s aggregerade blankningsregister](https://www.fi.se/sv/vara-register/fis-marknadsregister/blankning/register/?navigation=open). LEI identifierar emittenten, även när det finns flera aktieslag. En ny tidsstämpel krävs för en ny jämförelse. Skillnaden visas i procentenheter. Små positioner under 0,1 % saknas och FI förhandsgranskar inte uppgifterna. Om tidsstämpeln är fel behåller terminalen föregående mätning. Ny hämtning kan göras tidigast efter en minut.

## Månadsarkiv och marknadsläge

I Windows väljer du **Studier → Månadsarkiv → Granska månadsfiler**. Öppna **Visa månader** för att se vilka filer som saknas. Hämtningen börjar när du bekräftar antalet. Du kan stoppa efter aktuell fil och granska igen för att fortsätta. Redan kontrollerade månader ligger kvar. Välj **Marknadsläge** för att se hur stor andel av aktierna som stigit.

I webbversionen kör du `npm run historik` för en förhandsvisning. Med `npm run historik -- --hamta` läser programmet 17 publika månadsfiler från Nasdaq och sparar ett urval i `state/stockholm`. Ett nytt försök hoppar över kontrollerade filer. [Källförteckningen](../nasdaq.json) innehåller tid för publicering, källsida, filadress och kontrollsummor för både original och urval. Om en källfil ändras krävs en ny granskning. Själva månadsfilerna ingår inte i Git.

Urvalet innehåller rader märkta Stock, STO och SEK i bladet Instrument Trading Details. Det täcker augusti, september och december 2024, mars, september, oktober och december 2025 samt januari till maj och juli till november 2026. Totalt 6 978 rader, 471 unika ISIN och 22 avnoteringsrader. Uppgifterna om ISIN, symbol, pris och avnoteringsdatum kontrollerades även med en separat läsare i Python.

[Novemberfilen](https://view.news.eu.nasdaq.com/view?id=b505f7adc2dff473e44117f32a31dbbba&lang=en&src=notices) blev tillgänglig den 2 december 2026. Mot [oktober](https://view.news.eu.nasdaq.com/view?id=b90448e0b1fb5f823e91bccece27a741f&lang=en&src=rss) kunde 393 av 410 tidigare aktiva aktieslag jämföras. 217 steg, 10 var oförändrade och 166 föll. Andelen som steg var 55,22 %. Rapporten får användas först när den är publicerad.

**Marknadsläge** jämför senast betalt i intilliggande månader med samma ISIN. Avnotering, saknat pris och kurssteg på minst 35 % ger bortfall. Rörelsen avrundas till en baspunkt. Minst 80 % av tidigare aktiva aktieslag måste gå att jämföra. Minst 60 % upp ger bred uppgång och högst 40 % ger svag bredd. Gränserna är beskrivande. Elva månadspar gav 4 326 jämförbara prispar. Kurserna kan påverkas av bland annat split, utdelning och illikviditet. Ett uppköp kräver uppgifter om vederlaget. En försvunnen aktie får därför inget påhittat slutvärde. Arkivet är ännu för glest för att mäta en löpande portfölj utan överlevnadsbias.

## Så läser du simulerade avslut

**Simulerade avslut** visar varje simulerad affär med volym, snittkurs, spread, ålder på kurs och orderbok, courtage och extra prispåslag. Räkneexemplen använder påhittade kurser. De 30 senaste avslutade eller avbrutna realtidsproven hålls separat. Vid förlorad realtid och öppen position saknas slutresultat. En orderbok garanterar varken köplats eller avslut. Realtidsprovet återstår att verifiera med öppen börs.
