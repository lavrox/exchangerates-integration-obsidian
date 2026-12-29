# Exchangerates-dev for Obsidian

Show currency exchange rates and conversions inside your notes, with daily and historical rates from [exchangerates.dev](https://exchangerates.dev), a currency exchange rates API.

This is a third-party plugin from Lavrox, which runs exchangerates.dev. It is not made or endorsed by Obsidian.

## What it does

**Inline.** Write a pair between backticks and the plugin shows the rate in reading view (inline code is not converted while you edit in Live Preview):

| You write | You see |
|---|---|
| `` `fx:usd:eur` `` | 1 USD = 0.9355 EUR |
| `` `fx:usd:eur:100` `` | 100 USD = 93.55 EUR |
| `` `fx:usd:eur:2026-12-18` `` | the rate on 18 December 2026 |
| `` `fx:usd:eur:100:2026-12-18` `` | 100 USD at that day's rate |

Hover over a result to see the rate and the day it is from. Ordinary inline code (`` `git:log` ``) is left alone: only text that starts with `fx:` is read.

**Code block.** One conversion per line (shown in reading view and Live Preview):

````
```exchangerates
100 USD to EUR
250 eur in jpy on 2026-12-18
GBP USD
```
````

**Command.** *Insert exchange rate* asks for two currencies, an amount and an optional date, and inserts the result as text at the cursor, so it stays in the note as it was that day. *Refresh rates* forgets the rates the plugin has kept.

## Set up

1. Create a free API key at [exchangerates.dev](https://exchangerates.dev).
2. In Obsidian, open **Settings → Exchangerates-dev**, choose **API key**, and paste the key. It is kept in Obsidian's secret storage, not in the plugin's data file.

Needs Obsidian 1.11.4 or later. It uses no desktop-only features, so it is not marked desktop only.

## Things to know

- **The latest rate is a daily reference value.** The plugin asks for each base currency once an hour and shows every pair of that base from the same answer, so a note with twenty rates in USD makes one request. Past days that can no longer change (more than two days old) are kept until you close Obsidian; the last two days, which can still be revised, are kept for an hour.
- **Weekends and holidays.** A rate for a day with no market data comes from the nearest earlier day. The hover text says which day.
- **Requests.** Every successful call counts as one request against your plan, however much data it returns. Errors never count. A failed call is not repeated for a minute, and after a rejected key or a rate-limit reply nothing is sent for a minute, so a broken note cannot use up your quota. The pricing page on [exchangerates.dev](https://exchangerates.dev) lists what each plan includes.
- **History starts in 1980.** Earlier days are refused without a request.
- **Amounts are calculated** from the rate: amount times rate, shown to the number of decimal places set in the plugin settings (a result below 1 always keeps at least four significant digits). Write amounts as 100, 12.5, 12,5 or 1,000: a comma followed by exactly three digits is a thousands separator.
- **Currency codes** are three letters, such as USD or EUR. The plugin covers the currencies of exchangerates.dev, not crypto assets.

## Network use and privacy

The plugin calls one service: `https://api.exchangerates.dev`, run by Lavrox. Each request carries your API key (in the `X-API-Key` header) and the currency code and day you asked for. It uses Obsidian's own network function and sends nothing anywhere else. The API's privacy policy is at https://lavrox.com/legal/privacy-policy. There is no telemetry in the plugin, no ads, and the plugin reads no files outside what Obsidian gives it. An API key (an account on exchangerates.dev) is needed; a free plan is available.

The plugin does not read your notes except for the text of inline code and `exchangerates` code blocks it is asked to render.

## Develop

```bash
npm install
npm run dev      # watch and build main.js
npm test         # unit tests
npm run lint
npm run build    # type check and bundle
```

To try a build, copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/exchangerates-dev/` and enable the plugin.

Source: https://github.com/lavrox/exchangerates-integration-obsidian. MIT licence.
