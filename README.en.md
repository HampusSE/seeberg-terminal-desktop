# Seeberg Terminal

[Svenska](README.md) · **English**

Seeberg Terminal 1.0 for Windows lets you follow the Stockholm market and research companies with your own AI. Pick a rule before the market opens, compare it with 9,999 others and replay the trading day with simulated money. The interface is in Swedish.

**[Download 1.0.0 for Windows x64](https://github.com/HampusSE/seeberg-terminal-desktop/releases/tag/v1.0.0)** · [Get started](#try-it-on-windows) · [Build from source](#build-from-source) · [Avanza MCP](https://github.com/HampusSE/avanza-mcp)

![Seeberg Terminal tracks five fictional stocks with price histories, turnover and performance since the selection was locked.](docs/rorelsebevakning.png)

*[Rörelsebevakning](docs/Modelltest.md) tracks five stocks picked before the market opened. The model can abstain from predicting direction. All screenshots use fictional data. The linked guides are in Swedish.*

## Try it on Windows

You’ll need 64-bit Windows with WebView2. You can try the first exercise without an Avanza account, BankID or an AI provider.

1. Download the [1.0.0 installer](https://github.com/HampusSE/seeberg-terminal-desktop/releases/download/v1.0.0/Seeberg-Terminal_1.0.0_x64-setup.exe) and [SHA256SUMS.txt](https://github.com/HampusSE/seeberg-terminal-desktop/releases/download/v1.0.0/SHA256SUMS.txt).
2. In your downloads folder, run `Get-FileHash .\Seeberg-Terminal_1.0.0_x64-setup.exe` in PowerShell. Compare the entire SHA-256 value with the one in the text file.
3. **The installer is unsigned.** Windows may display a warning. Only install if you trust the source and the values match.

### Try the numbers

**Six winning trades out of ten, and you’re still down SEK 400.** The first screen gives you ten trades of 100 shares each at SEK 100 per share. Six wins at 2% earn SEK 1,200. Four losses at 4% cost SEK 1,600.

Move **Antal uppgångar** from six wins to seven. Now you’re up SEK 200. Set **Courtage per order** to SEK 10. Ten buys and ten sells use up the entire profit.

<details>
<summary>Show all ten trades in the opening exercise</summary>

![The opening exercise shows each gain and loss in SEK, with controls for win count, price changes and commission.](docs/rakneexempel.png)

Select **Återställ** to reset. Return any time via **Min dag → Räkneexempel**. Each trade starts with the same amount. This exercise excludes spread, tax and slippage.

</details>

## What did I know when I picked that stock?

I started by building an [MCP server for Avanza](https://github.com/HampusSE/avanza-mcp). It made it easy to ask an AI about a company. A few days later, I wanted to go back and check what information the answer was based on.

### When did the news reach me?

In this example, a company raises its guidance at 09:29:30. The headline reaches the app 30 seconds later. The first trade we see after the news took place at 09:31, but the price only came through at 09:46. Pick a time in [Nyheter → Händelsearkiv](docs/Analys.md#vad-visste-jag-då) and select **Visa då** to see what had arrived by then.

![The event archive shows a guidance revision, its publication and arrival times, and price changes after five and thirty minutes.](docs/handelsearkiv.png)

### How fast would earnings need to grow?

A share costs SEK 101 and earns SEK 5. Assume an 8% annual required return and a P/E of 15 in five years. Earnings per share would need to grow **14.6% a year**. This calculation excludes dividends, tax and fees. In [Bolagsanalys → Värdering](docs/Analys.md#vad-kräver-dagens-kurs), adjust the assumptions and save them with your investment thesis.

![Three earnings growth and exit P/E scenarios. The bars compare the present value of each scenario with today’s share price.](docs/vardering.png)

### Would I have made the same trades without commission?

In [Strategier → Laboratorium](docs/Signalprov.md), lock in a rule before you see the outcome. All 10,000 rules then see the same market snapshots. [Datakvalitet](docs/Datakvalitet.md) shows how often they picked the same stock and which picks had enough data to measure.

Replay a recorded day and change one assumption at a time. In this example, the simulation made **five buys with commission and eleven without**. In the app, select the time under **Första skillnad** to jump to the first decision where the two runs diverged, here at 09:37.

![Commission, slippage and delay scenarios. The run without commission made eleven buys and ten sells, leaving one position open.](docs/handelskostnader.png)

<details>
<summary>Show the full replay</summary>

![Practice replay with a timeline, simulated cash balance, costs and outcomes for individual signals.](docs/aterspelning.png)

You can [vary costs and delays](docs/Analys.md#spela-upp-en-handelsdag) without changing the original experiment. Observing a price doesn’t guarantee you could have traded at it.

</details>

## Find your way around

- **[Min dag](docs/Analys.md#min-dag)** brings together headlines, price moves and upcoming reports for stocks you star in **Marknad**. Press **Alt D** to open it.
- **[Idéjournal](docs/Ideer.md)** lets you record what would change your mind and follow up later.
- **[AI-chatt](docs/Windows.md#analysera-ett-bolag)** gathers material on a company or a comparison. Review the sources before sending your question.

## Choose what to connect

**Markets and news.** Select **Starta marknadsflödet → Starta flödet** only if you have permission to retrieve the data automatically. The app checks public sources while open. Pause with **Automatiska uppdateringar** in **Marknad**. The choice persists. Prices can be delayed. Sleep and shutdown leave gaps.

**Avanza.** Some company data and experimental account access require a separate, trusted copy of Avanza MCP. [Windows setup](docs/Windows.md#första-kursbilden) explains how to connect it. You decide when to sign in using BankID. This project is independent of Avanza.

**AI.** Choose whether a model should summarise the day in the [startup briefing](docs/Startbrief.md). You can also [review the material](docs/Windows.md#granska-och-skicka) and copy it to your own service. Access depends on your provider and account. You cover any usage and charges.

The simulator places no orders. [Bankärenden](docs/Avanza.md) opens Avanza's own pages, where actions can affect real money. Verify the information before making decisions. Simulations and AI answers cannot establish future returns.

A new installation stores working data in `%LOCALAPPDATA%\se.seeberg.terminal.desktop\data`. Keep that folder, exports and credentials private.

## Build from source

The app uses Tauri 2, Rust, React and a local Node.js service. You'll need Windows x64, WebView2, Visual Studio's Desktop development with C++ tools, the Windows SDK, stable Rust for MSVC and Node.js 24.14 or newer in the 24 series with npm. From the repository root, run

```powershell
npm ci --ignore-scripts
npm --prefix desktop ci --ignore-scripts
npm test
npm --prefix desktop run windows
```

The installer normally lands in `src-tauri\target\release\bundle\nsis`. See the [Windows guide](docs/Windows.md#kontrollera-en-ny-version) for packaging checks, UI tests and the longer test covering 20 synthetic trading days.

## License

Seeberg Terminal’s own code is available under the [MIT License](LICENSE). Keep the copyright and license notices when redistributing it. Dependencies have their own licenses in the installed `runtime` folder. Rights to market data, news and external services are separate.
