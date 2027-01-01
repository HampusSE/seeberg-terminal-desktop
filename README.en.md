# Seeberg Terminal

[Svenska](README.md) · **English**

Six winning trades out of ten, and you're still down SEK 400. Seeberg Terminal lets you replay a trading day and see what changes if you adjust the fee or wait a little longer to buy. I built this Windows app to follow the Stockholm market and test my ideas with simulated money. The interface is in Swedish.

**[Try it on Windows](#try-it-on-windows)** · [How the experiment works, in Swedish](docs/Signalprov.md) · [Avanza MCP](https://github.com/HampusSE/avanza-mcp)

![Ten simulated trades in Seeberg Terminal, with six wins and a net loss of SEK 400.](docs/rakneexempel.png)

## Try it on Windows

Version 1.0.0 requires 64-bit Windows with WebView2. The installer is unsigned, so Windows may display a warning.

1. Download [Seeberg Terminal 1.0.0](https://github.com/HampusSE/seeberg-terminal-desktop/releases/download/v1.0.0/Seeberg-Terminal_1.0.0_x64-setup.exe) and [SHA256SUMS.txt](https://github.com/HampusSE/seeberg-terminal-desktop/releases/download/v1.0.0/SHA256SUMS.txt) from the [same release](https://github.com/HampusSE/seeberg-terminal-desktop/releases/tag/v1.0.0).
2. In your downloads folder, run `Get-FileHash .\Seeberg-Terminal_1.0.0_x64-setup.exe` in PowerShell. Compare the entire SHA-256 value with the one in the text file. Only install if you trust the source and the values match.
3. Open **Seeberg Terminal**. The first screen gives you ten fictional trades. You can try it without a brokerage account, an AI provider or market data.

### Try the numbers

Each trade starts with 100 shares at SEK 100 each. A win makes 2% and a loss costs 4%. Six wins earn SEK 1,200. Four losses cost SEK 1,600.

- Move **Antal uppgångar** from six wins to seven. You're now **up SEK 200**.
- Set **Courtage per order** to SEK 10. Ten buys and ten sells use up the entire profit.
- Choose **Återställ** to reset. Return any time via **Min dag → Räkneexempel**.

The investment per trade is fixed. This example excludes spread, tax and slippage.

## What did I know when I picked that stock?

I started by building an [MCP server for Avanza](https://github.com/HampusSE/avanza-mcp). It made it easy to ask an AI about a company. What I missed was a way to check the answer a few days later. Which headlines were available then? How old was the quote? Had ten strategies picked the same stock?

The linked guides below are in Swedish.

| I want to … | Start here |
| --- | --- |
| Catch up since my last visit | Star stocks in **Marknad** and press **Alt D** for [Min dag](docs/Analys.md#min-dag). |
| Investigate a price move | In [Nyheter](docs/Marknad.md), compare publication time with when the app first saw the item. |
| Follow up on an idea | Write down what would change your mind in [Idéjournal](docs/Ideer.md). |
| Test a rule prospectively | Choose **Strategier → Laboratorium → Nytt prov** and [lock your rule](docs/Signalprov.md) before you see the outcome. |
| Check the evidence | [Datakvalitet](docs/Datakvalitet.md) shows which later trades were observed and which selections lack data. |

All 10,000 rules see the same market snapshots. Several rules picking the same stock at the same time may share exactly the same price move. The app also measures how often the rules actually disagree.

![Practice replay using synthetic data, comparing the same day with and without commission and with different slippage assumptions.](docs/aterspelning.png)

*Replay of a simulated day with test data.* Once you've recorded a day, [vary costs and delays](docs/Analys.md#spela-upp-en-handelsdag) without changing the original experiment. Observing a price doesn't guarantee you could have traded at it.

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
