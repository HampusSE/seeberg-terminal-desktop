# Seeberg Terminal

**Svenska** · [English](README.en.md)

I Seeberg Terminal 1.0 för Windows kan du följa Stockholmsbörsen och analysera bolag med din egen AI. Välj en regel före börsöppningen, jämför den med 9 999 andra och spela upp handelsdagen med fiktiva pengar.

**[Hämta 1.0.0 för Windows x64](https://github.com/HampusSE/seeberg-terminal-desktop/releases/tag/v1.0.0)** · [Kom igång](#prova-på-windows) · [Bygg från källkod](#bygg-från-källkod) · [Avanza MCP](https://github.com/HampusSE/avanza-mcp)

![Rörelsebevakning i Seeberg Terminal. Fem fiktiva aktier visas med kurshistorik, omsättning och utveckling sedan urvalet låstes.](docs/rorelsebevakning.png)

*I [Rörelsebevakning](docs/Modelltest.md) följer du fem aktier som valdes före börsöppningen. Modellen kan avstå från att gissa riktningen. Alla bilder här visar fiktiva uppgifter.*

## Prova på Windows

Du behöver Windows x64 med WebView2. Första övningen fungerar utan Avanza-konto, BankID eller AI.

1. Hämta [installationsfilen för 1.0.0](https://github.com/HampusSE/seeberg-terminal-desktop/releases/download/v1.0.0/Seeberg-Terminal_1.0.0_x64-setup.exe) och [SHA256SUMS.txt](https://github.com/HampusSE/seeberg-terminal-desktop/releases/download/v1.0.0/SHA256SUMS.txt).
2. Kör `Get-FileHash .\Seeberg-Terminal_1.0.0_x64-setup.exe` i PowerShell i nedladdningsmappen. Jämför hela SHA-256-värdet med textfilen.
3. **Installationsfilen är osignerad.** Windows kan visa en varning. Installera bara om du litar på källan och värdena stämmer.

### Testa själv

**Sex av tio affärer går plus. Ändå förlorar du 400 kr.** Första gången du öppnar appen får du testa tio affärer med 100 aktier à 100 kr per affär. Sex vinster på 2 % ger 1 200 kr. Fyra förluster på 4 % kostar 1 600 kr.

Höj **Antal uppgångar** från sex till sju. Nu ligger du 200 kr plus. Sätt **Courtage per order** till 10 kr. Tio köp och tio försäljningar äter upp hela vinsten.

<details>
<summary>Visa räkneexemplet med alla tio affärer</summary>

![Första övningen visar vinster och förluster i kronor samt reglage för antal uppgångar, kursrörelser och courtage.](docs/rakneexempel.png)

Välj **Återställ** för att börja om. Du hittar tillbaka under **Min dag → Räkneexempel**. Insatsen är densamma varje gång. Spread, skatt och prisglidning ingår inte i övningen.

</details>

## Vad visste jag när jag valde aktien?

Det började med att jag byggde en [MCP-server för Avanza](https://github.com/HampusSE/avanza-mcp). Den gjorde det lätt att fråga en AI om ett bolag. Några dagar senare ville jag kunna gå tillbaka och se vilka uppgifter som låg bakom svaret.

### När nådde nyheten mig?

I exemplet höjer ett bolag sin prognos kl. 09.29.30. Terminalen får rubriken 30 sekunder senare. Det första avslutet vi ser efter nyheten gjordes 09.31, men kursen kom in först 09.46. Välj ett klockslag i [Nyheter → Händelsearkiv](docs/Analys.md#vad-visste-jag-då) och tryck **Visa då** för att se vad som var känt.

![Händelsearkivet visar en höjd prognos, publiceringstid, mottagningstid och kursrörelser efter fem och trettio minuter.](docs/handelsearkiv.png)

### Hur snabbt måste vinsten växa?

Aktien kostar 101 kr och vinsten är 5 kr per aktie. Om du vill ha 8 % i årlig avkastning och räknar med P/E 15 om fem år behöver vinsten per aktie växa **14,6 % om året**. Kalkylen bortser från utdelningar, skatt och avgifter. I [Bolagsanalys → Värdering](docs/Analys.md#vad-kräver-dagens-kurs) kan du ändra antagandena och spara dem med din tes.

![Tre värderingsscenarier med olika vinsttillväxt och slutligt P/E. Staplarna jämför nuvärdet i varje scenario med dagens kurs.](docs/vardering.png)

### Hade jag gjort samma affärer utan courtage?

I [Strategier → Laboratorium](docs/Signalprov.md) låser du en regel innan du ser utfallet. Sedan får alla 10 000 regler samma marknadsbilder. [Datakvalitet](docs/Datakvalitet.md) visar hur ofta de valde samma aktie och vilka val som gick att följa upp.

Spela upp en inspelad dag och ändra en sak i taget. I exemplet blev det **fem köp med courtage och elva utan**. I appen kan du klicka på tiden under **Första skillnad** för att hoppa till beslutet som skilde dem åt, här kl. 09.37.

![Avgifter, prisglidning och väntetid i en övning. Utan courtage blev det elva köp och tio försäljningar, med en position kvar.](docs/handelskostnader.png)

<details>
<summary>Visa hela återspelningen</summary>

![Återspelning i övningsläge med tidslinje, fiktiv kassa, kostnader och uppföljning av signaler.](docs/aterspelning.png)

Du kan [ändra kostnader och väntetid](docs/Analys.md#spela-upp-en-handelsdag) utan att ändra det ursprungliga provet. En observerad kurs garanterar inget avslut.

</details>

## Hitta rätt i appen

- **[Min dag](docs/Analys.md#min-dag)** samlar nyheter, kursrörelser och kommande rapporter för aktier du stjärnmärkt i **Marknad**. Tryck **Alt D** för att komma dit.
- **[Idéjournal](docs/Ideer.md)** låter dig skriva ned vad som skulle få dig att ändra uppfattning och följa upp det senare.
- **[AI-chatt](docs/Windows.md#analysera-ett-bolag)** samlar underlag för ett bolag eller en jämförelse. Du kan granska källorna innan du skickar frågan.

## Välj vad du vill ansluta

**Marknad och nyheter.** Välj **Starta marknadsflödet → Starta flödet** om du har rätt att hämta uppgifterna automatiskt. Terminalen läser publika källor medan den är öppen. Pausa med **Automatiska uppdateringar** i Marknad. Valet sparas. Kurser kan vara fördröjda. Insamlingen stannar när du stänger appen eller datorn går i vila.

**Avanza.** För vissa bolagsuppgifter och den experimentella kontoläsningen behövs en separat, betrodd installation av Avanza MCP. [Anslut den i Windows](docs/Windows.md#första-kursbilden). Du väljer själv när du vill logga in med BankID. Terminalen är fristående från Avanza.

**AI.** I [startbriefen](docs/Startbrief.md) väljer du om en modell ska sammanfatta dagen. Du kan också [granska underlaget](docs/Windows.md#granska-och-skicka) och kopiera det till en egen tjänst. Åtkomst beror på leverantör och konto. Du står själv för eventuell förbrukning och avgifter.

Simulatorn skickar inga order. [Bankärenden](docs/Avanza.md) öppnar däremot Avanzas egna sidor där dina handlingar kan påverka riktiga pengar. Kontrollera uppgifterna själv innan du fattar ett beslut. En simulering eller ett AI-svar säger inget säkert om framtida avkastning.

En ny installation sparar arbetsdata i `%LOCALAPPDATA%\se.seeberg.terminal.desktop\data`. Håll mappen, exporter och inloggningsuppgifter privata.

## Bygg från källkod

Appen använder Tauri 2, Rust, React och en lokal Node.js-tjänst. Du behöver Windows x64, WebView2, Visual Studios C++-verktyg för skrivbordet, Windows SDK, stabil Rust för MSVC och Node.js 24 från 24.14 med npm. Kör i repots rot.

```powershell
npm ci --ignore-scripts
npm --prefix desktop ci --ignore-scripts
npm test
npm --prefix desktop run windows
```

Installationsfilen hamnar normalt i `src-tauri\target\release\bundle\nsis`. Se [Windows-guiden](docs/Windows.md#kontrollera-en-ny-version) för paketeringsprov, gränssnittstester och det längre provet med 20 fiktiva handelsdagar.

## Licens

Seeberg Terminals egen kod har [MIT-licens](LICENSE). Behåll upphovsrätts- och licenstexten om du delar koden vidare. Beroenden har egna licenser som följer med i mappen `runtime`. Rättigheter till marknadsdata, nyheter och externa tjänster ingår inte.
