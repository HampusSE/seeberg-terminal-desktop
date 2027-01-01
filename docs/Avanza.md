# Vad kan jag göra i Min Avanza?

Öppna **Min Avanza** med **Alt A**. Sök och jämför instrument utan att logga in. När du vill se din portfölj väljer du **Granska åtkomst → Öppna BankID**. Du ser Avanzas egen inloggning i samma fönster. När du loggat in tar terminalen över och visar kontovalet. Se [steg för steg](Windows.md#anslut-med-bankid).

Windows-appen har två typer av vyer. **Terminalen** ritar själv tabeller, grafer och verktyg. Under **Bankärenden** öppnar du själv en sida hos Avanza inne i fönstret. En genväg säger bara vilken sida som öppnas. Den garanterar varken att banken erbjuder ärendet på ditt konto eller att hela flödet fungerar i den inbyggda vyn.

## Instrument

[Marknad och nyheter](Marknad.md) går att öppna utan BankID. Avanzas svenska aktielista används också för att hitta kandidater till ett frivilligt övningspass. Nya simulerade affärer kräver en ansluten session och bekräftad realtid. Den publika listan räcker aldrig för ett avslut.

## Portfölj och sparande

| Ärende | I terminalen | Bankvy och återstående arbete |
| --- | --- | --- |
| Logga in och koppla från | Välj lästid och tillval. Logga in i bankvyn, välj egna konton och avbryt när du vill. | Ny inloggning behövs när sessionen upphör. Andra konton kan synas i bankvyn. |
| Konton och saldo | Kontotyp, namn när det finns, konto-id, värde och kontanter. | **Min ekonomi**. Inga egna reglage för att döpa om, dölja eller sortera bankkonton. |
| Innehav | Antal, GAV, värde, resultat och vikt. Hämta en ny bild på begäran. | **Innehav**. Bilden i terminalen gäller i högst 15 minuter och kan bli inaktuell tidigare. |
| Historik | Välj **Transaktioner** före inloggning. Högst en sida för valda konton. | **Transaktioner**. Full historik, avräkningsnotor och export saknas som egna funktioner. |
| Bevakningslistor | Valfritt för hela användaren. Listalias och instrument-id. Lokala favoriter sparas separat. | **Mina bevakningar**. Ingen automatisk synk av ändringar tillbaka till banken. |
| Insättning, uttag och överföring | Efter ett ärende kan du läsa in kontona igen. Ett ändrat saldo är inget kvitto. | **Sätt in pengar** öppnar [bankens insättningssida](https://www.avanza.se/overforingar/insattningar.html). Inget betalningsflöde är verifierat. Inga egna formulär för uttag eller överföringar. |
| Sparplaner och ränta | Ingen lokal hantering av avtal eller autogiro. | Genvägar till **Månadssparande**, **Sparkonto** och **Gemensamma sparmål**. |
| Pension, barnsparande, kredit och bolån | Inga egna verktyg för att teckna avtal, hantera fullmakter eller följa kreditutrymme. | Använd bankens ordinarie tjänster för dessa ärenden. |

## Marknad, analys och handel

| Ärende | I terminalen | Bankvy och återstående arbete |
| --- | --- | --- |
| Sökning | Aktier, fonder, ETF:er och index. Högst tolv träffar åt gången. | **Aktiescreener**. Saknar full täckning för exempelvis certifikat, optioner och trackers. |
| Aktier | Kurs, diagram, nyheter, rapporter och tillgängligt orderdjup. Följ öppet instrument varje minut. | Öppna valt instrument i bankvyn. Ingen kontinuerlig kursström. Kontrollera alltid avslutstid och markering för realtid. |
| Fonder | NAV med datum och valuta, ettårsgraf, risk, avgift och större innehav när källan har dem. | Fondens egen sida. Ingen lokal fondorder, fondflytt eller hantering av Avanza Auto. |
| ETF:er och index | Utveckling och tillgänglig dagsgraf. För index visas även tillgängliga medlemmar. | Instrumentets sida. För ETF:er och index saknas heltäckande listor. |
| Portföljanalys | Vikter och orealiserat resultat. Du granskar vilket underlag som får lämna appen vid en AI-fråga. | Saknar sammanhängande totalavkastning inklusive utdelningar och valutapåverkan per konto, indexjämförelse för hela portföljen och utdelningskalender. |
| Nyheter och larm | Inbyggd läsare, bolagsrubriker, börsmeddelanden, makro, idéjournal och lokal bevakning. | Bankens egna nyhetslarm, kurslarm, anteckningar, forum och delning administreras inte av terminalen. |
| Köp och försäljning | Räkna på en limitorder för en Stockholmsaktie i SEK. Kontrollera mot ett valt konto. | Du kan själv öppna aktiens sida. Ingen automatisk order, ändring, makulering eller bekräftelse av avslut. Orderflödet hos banken är oprövat. |
| Automatik | Övningspass med fiktiva pengar. Verifierad realtid krävs för nya simulerade affärer i det anslutna passet. | Avslutas när du kopplar från eller stänger appen. Ingen överföring av banksessionen till en server. |

Jämförelsen utgår från [Avanzas produktutbud](https://investors.avanza.se/om/produkter-och-tjanster/) och [bankens genomgång av funktioner för sparande](https://blogg.avanza.se/avanzas-julkalender-24-funktioner-som-vassar-ditt-sparande/). Det är ett urval av vanliga uppgifter. Utbudet kan skilja sig mellan app, webb och kontotyper.

## Gränsen mellan banken och terminalen

- BankID visas av banken. Terminalen återger ingen egen QR-kod. Avanzas inloggningsvy har ingen brygga till terminalens appkommandon. Bankvyn hör till den lokala Windows-sessionen och saknas i webbservern.
- Läsaren arbetar i bakgrunden och tar bara emot utvalda svar. När du kopplar från stängs vyerna och terminalen rensar sin kontobild. En frånkoppling återkallar aldrig något som redan skickats till banken.
- Navigering utanför www.avanza.se, nya fönster och nedladdningar blockeras i bankvyn. Behövs en annan tjänst eller ett dokument kan du behöva använda Avanzas app eller webbplats. Kontrollera alltid status hos banken innan du försöker igen.
- Följ [kontrollerna för en ny version](Windows.md#kontrollera-en-ny-version) efter ändringar i bankens sidor. Prova konton med och utan innehav, uteblivna svar och frånkoppling. Lägg aldrig en riktig order för att testa ett läsflöde.
