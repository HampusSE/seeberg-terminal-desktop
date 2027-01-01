# Seeberg Terminal

**Svenska** · [English](README.en.md)

Sex av tio affärer går plus. Ändå förlorar du 400 kr. I Seeberg Terminal kan du spela upp en handelsdag och se vad som händer om du ändrar avgiften eller väntar lite längre med ett köp. Jag byggde appen för att följa Stockholmsbörsen och testa mina idéer med fiktiva pengar.

**[Prova på Windows](#prova-på-windows)** · [Så fungerar strategiprovet](docs/Signalprov.md) · [Avanza MCP](https://github.com/HampusSE/avanza-mcp)

![Räkneexemplet i Seeberg Terminal visar tio affärer, sex vinster och ett netto på minus 400 kronor.](docs/rakneexempel.png)

## Prova på Windows

Version 1.0.0 kräver Windows x64 med WebView2. Installationsfilen är osignerad. Windows kan därför visa en varning.

1. Hämta [Seeberg Terminal 1.0.0](https://github.com/HampusSE/seeberg-terminal-desktop/releases/download/v1.0.0/Seeberg-Terminal_1.0.0_x64-setup.exe) och [SHA256SUMS.txt](https://github.com/HampusSE/seeberg-terminal-desktop/releases/download/v1.0.0/SHA256SUMS.txt) från [samma release](https://github.com/HampusSE/seeberg-terminal-desktop/releases/tag/v1.0.0).
2. Kör `Get-FileHash .\Seeberg-Terminal_1.0.0_x64-setup.exe` i PowerShell i nedladdningsmappen. Jämför hela SHA-256-värdet med filen. Installera bara om du litar på källan och värdena stämmer.
3. Öppna **Seeberg Terminal**. Första gången får du tio påhittade affärer att experimentera med. Du behöver varken Avanza, AI eller några kurser för att börja.

### Testa själv

Varje affär börjar med 100 aktier à 100 kr. En vinst ger 2 % och en förlust kostar 4 %. Sex vinster ger 1 200 kr, fyra förluster kostar 1 600 kr.

- Höj **Antal uppgångar** från sex till sju. Nu ligger du **200 kr plus**.
- Höj **Courtage per order** till 10 kr. Tio köp och tio försäljningar äter upp hela vinsten.
- Välj **Återställ** för att börja om. Du hittar tillbaka under **Min dag → Räkneexempel**.

Insatsen är densamma varje gång. Spread, skatt och prisglidning ingår inte i det här exemplet.

## Vad visste jag när jag valde aktien?

Det började med att jag byggde en [MCP-server för Avanza](https://github.com/HampusSE/avanza-mcp). Den gjorde det lätt att fråga en AI om ett bolag. Det jag saknade var ett sätt att följa upp svaret när det gått några dagar. Vilka nyheter fanns redan? Hur gammal var kursen? Hade tio olika strategier egentligen valt samma aktie?

| Jag vill … | Börja här |
| --- | --- |
| Se vad som hänt sedan sist | Stjärnmärk aktier i **Marknad** och gå till [Min dag](docs/Analys.md#min-dag) med **Alt D**. |
| Förstå en kursrörelse | Öppna [Nyheter](docs/Marknad.md) och jämför publiceringstid med när terminalen såg nyheten. |
| Följa upp en idé | Skriv ned vad som skulle få dig att ändra uppfattning i [Idéjournal](docs/Ideer.md). |
| Testa en regel i förväg | Välj **Strategier → Laboratorium → Nytt prov** och [lås regeln](docs/Signalprov.md) innan du ser utfallet. |
| Se om det gick att mäta | I [Datakvalitet](docs/Datakvalitet.md) ser du vilka senare avslut som faktiskt fanns och vilka val som saknar underlag. |

De 10 000 reglerna får samma marknadsbilder. Om flera regler väljer samma aktie vid samma tid kan de dela exakt samma prisrörelse. Därför visar terminalen även hur ofta reglerna skiljer sig åt.

![Återspelning i övningsläge med fiktiva uppgifter. Samma handelsdag jämförs med och utan courtage och med ändrad prisglidning.](docs/aterspelning.png)

*Återspelning av en simulerad dag med testdata.* När du har spelat in en egen dag kan du [ändra kostnader och väntetid](docs/Analys.md#spela-upp-en-handelsdag) utan att ändra det ursprungliga provet. En observerad kurs garanterar inget avslut.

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
