> **Purpose** Product screenshots and design previews | **Audience** Readers and contributors | **Status** Active | **Owner** Lyra | **Last updated** 2026-12-25

[Back to Lyra](../../README.md) · [Get started](../walkthroughs/README.md) · [Tools and views](#tools-and-views) · [Telegram](#telegram-updates) · [Design previews](#design-previews)

# Lyra on a phone

## Running apps

Captured on 25 December 2026 in fresh browser sessions, signed out, at 390 × 844 for a phone and 1280 × 900 for a laptop. [Lyra](https://lyra.vivacityai.com.au) reported v0.980.3. These examples use no personal account. Prices and scores are snapshots. Tap any screen to enlarge it.

### Choose how to start

<p align="center">
  <a href="solo-welcome.png"><img src="solo-welcome.png" width="318" alt="Solo welcome screen with Set up Lyra and Look around"></a>
  <a href="lyra-welcome.png"><img src="lyra-welcome.png" width="318" alt="Lyra welcome screen with Create account, Look around and Sign in"></a>
</p>

Choose **Look around** on either welcome screen. Solo saves changes in this browser. Lyra opens a read-only sample and offers an account if you want to save changes across devices.

### From Home to the scan

<p align="center">
  <a href="lyra-home.png"><img src="lyra-home.png" width="318" alt="Home for a visitor, with an empty book and three steps to finish setting up"></a>
  <a href="lyra-discover.png"><img src="lyra-discover.png" width="318" alt="The Explore menu with Your desk and the ten Discover pages"></a>
</p>

Finish the quick tour or tap **Skip**. A visitor’s Home starts empty and offers three steps. To reach the full scan, tap **Explore** in the bottom bar and choose **Today’s scan** under **Discover**.

[![Home on a laptop for a visitor, with the menu along the top](lyra-home-desktop.png)](lyra-home-desktop.png)

### Compare the scans

<p align="center">
  <a href="solo-radar.png"><img src="solo-radar.png" width="318" alt="Today’s scan in Solo: nine stocks, none strong or forming, each row with its price and day’s move"></a>
  <a href="lyra-radar.png"><img src="lyra-radar.png" width="318" alt="Today’s scan in the Lyra sample: 99 stocks scored at the 24 December close, 4 strong and 13 forming. Each row shows the logo, price and day’s move"></a>
</p>

In this snapshot, Solo scanned **9** stocks and Lyra’s sample scanned **99**. Choose **Strong** or **Forming** to narrow the list, or tap a stock for its page.

### Where the points came from

<p align="center">
  <a href="lyra-ctsh.png"><img src="lyra-ctsh.png" width="318" alt="Cognizant in the Lyra sample: price $60.64, up 1.5% on Thursday, a one-month line, and a score of 75 on a row that opens"></a>
  <a href="lyra-score.png"><img src="lyra-score.png" width="318" alt="Cognizant’s score opened: 75, strong, beaten down and turning up, with RSI 47, MACD improving, 10.9% above its 60-day low and a strong trend"></a>
</p>

Cognizant scored **75 out of 100**, exactly where strong setups start. It had been beaten down and was turning up: momentum was improving but not confirmed, and the price sat **10.9%** above its 60-day low. The **1.5%** beside the price is its one-day gain at the 24 December close.

[How the recovery score works](../walkthroughs/05-understand-the-score.md)

### Check the record and the themes

<p align="center">
  <a href="lyra-track-record.png"><img src="lyra-track-record.png" width="318" alt="How past signals did. Does the score beat simply holding? Too early to say, with four-week bars against the average scanned stock"></a>
  <a href="lyra-themes.png"><img src="lyra-themes.png" width="318" alt="Themes: eleven themes and the companies in them, with Power Grid, Semiconductors and Cybersecurity at the top"></a>
</p>

**How past signals did** compares the score with simply holding. On this day its answer was **too early to say**. Themes are written research, and the page says how recent it is.

### Watch a level or ask a question

<p align="center">
  <a href="solo-watch.png"><img src="solo-watch.png" width="318" alt="Empty Solo watchlist with fields for a ticker and price level, plus Add and More"></a>
  <a href="lyra-ask.png"><img src="lyra-ask.png" width="318" alt="Ask Lyra with a question box and three questions to try"></a>
</p>

In Solo, open **Watchlist** to enter a ticker and a price level. **Ask** in the bottom bar takes a question in plain words.

### Light and dark, the running app

<p align="center">
  <a href="lyra-ticker.png"><img src="lyra-ticker.png" width="318" alt="Nvidia in the light theme: price $141.83, up 0.7% on Thursday, with a score of 47"></a>
  <a href="lyra-ticker-dark.png"><img src="lyra-ticker-dark.png" width="318" alt="The same Nvidia page in the dark theme"></a>
</p>

Lyra opens in the light theme. Change it in **Appearance**.

## Telegram updates

<a href="telegram-three-reads.png"><img src="telegram-three-reads.png" width="100%" alt="Three sample Telegram reads side by side, one short message each. Morning opens with a table of the main exchanges by continent, then what is new, small caps, large caps, government spending, themes and your names. Midday shows what is trading now and evening what closed, each with what is new since the read before"></a>

The figures and company names are made up. An account set to briefings only gets three reads a day in Sydney time: 8am, 12pm on weekdays and 6pm. Each is one short message that opens with the world pulse, then only what is new since the read before. **Full read** opens the rest in Lyra, and **Explore themes** opens the themes.

The morning and evening reads at full size, drawn from [the code that writes them](../../src/lib/circle/daily-read.ts) with sample data:

<p align="center">
  <a href="telegram-morning.png"><img src="telegram-morning.png" width="318" alt="Sample 8am Telegram read: a table of the main exchanges by continent, new today, small caps, large caps, government spending, themes on the move and your names"></a>
  <a href="telegram-evening.png"><img src="telegram-evening.png" width="318" alt="Sample 6pm Telegram read: the Australian and Asian markets today, one new story since midday, and when Wall Street opens"></a>
</p>

The Circle's invited members get their own market summary at these times, which are approximate and follow Sydney:

- **8:45 am, Tuesday to Saturday** - Catch up on Wall Street and Europe after the overnight session.
- **7:15 pm, Monday to Friday** - Review the close in Asia and Australia and see where US futures stand.

[See a personal price and score alert](../../README.md#telegram-updates) · [Connect Telegram to an account](../integrations/telegram.md)

## Design previews

Thirteen phone previews and two desktop layouts from the December 2026 mockups. Each screen uses sample data. Values vary between examples and some controls are still in design. Tap a screen to view it at full size.

[Home](#home-and-customisation) · [Scan](#scan-and-ask) · [Portfolio](#watchlist-and-portfolio) · [Themes](#light-and-dark) · [Events](#market-news-and-events) · [Updates](#updates-and-charts) · [Explore](#explore) · [Desktop](#desktop)

## Home and customisation

The market summary, your holdings and the companies you follow. The Customise sheet shows how to reorder the page.

<p align="center">
  <a href="home.png"><img src="home.png" width="318" alt="Home with a market summary, holdings, watched companies and upcoming events"></a>
  <a href="customise.png"><img src="customise.png" width="318" alt="Customise Home sheet with controls to move or remove a widget"></a>
</p>

## Scan and ask

Compare the leaders in Signal Radar with the answer in Ask Lyra.

<p align="center">
  <a href="radar.png"><img src="radar.png" width="318" alt="Signal Radar ranks sample stocks by score, with filters for your watchlist and holdings"></a>
  <a href="ask.png"><img src="ask.png" width="318" alt="Ask Lyra shows the same three leaders, a 30-day score chart and follow-up questions"></a>
</p>

## Watchlist and portfolio

A saved level belongs to the stock you're watching. Portfolio weights belong to the shares you own.

<p align="center">
  <a href="watchlist.png"><img src="watchlist.png" width="318" alt="Four watched stocks, their latest prices and distances from saved price levels"></a>
  <a href="portfolio.png"><img src="portfolio.png" width="318" alt="Portfolio value, daily change and a holding expanded to show cost and quantity"></a>
</p>

## Light and dark

The same company, price history and score breakdown in both themes.

<p align="center">
  <a href="ticker.png"><img src="ticker.png" width="318" alt="Light theme showing a stock's price chart, score breakdown and sources"></a>
  <a href="ticker-dark.png"><img src="ticker-dark.png" width="318" alt="Dark theme showing the same price chart, score breakdown and sources"></a>
</p>

## Market news and events

Follow a headline to its source or check the date of an upcoming event.

<p align="center">
  <a href="market-story.png"><img src="market-story.png" width="318" alt="Market summary with the source and read time for each observation"></a>
  <a href="calendar.png"><img src="calendar.png" width="318" alt="A week of earnings announcements and economic events filtered by date"></a>
</p>

## Updates and charts

Review the last trading session or change the time range on an economic series.

<p align="center">
  <a href="updates.png"><img src="updates.png" width="318" alt="Updates from the last US session with movers, score changes and a sample alert"></a>
  <a href="charts.png"><img src="charts.png" width="318" alt="Economic growth over a year with a choice of time periods"></a>
</p>

## Explore

Search for a page or browse by topic.

<p align="center">
  <a href="explore.png"><img src="explore.png" width="318" alt="Explore menu with search, shortcuts and grouped research pages"></a>
</p>

## Desktop

The same Home and ticker views with room for two columns.

[![Home with portfolio and watchlist widgets side by side on a wide screen](home-desktop.png)](home-desktop.png)

[![Wide stock view with the price chart beside the score and holding](ticker-desktop.png)](ticker-desktop.png)


## Tools and views

The [overview slide](lyra-capabilities.pdf) covers 35 Explore pages and 13 other tools and views. Some require an account or use sample data. In Solo, your records stay in this browser. Paper Bot uses virtual money.

### Your desk

Home, Today, Ask Lyra, Watchlist, Portfolio, Alerts.

### Stock discovery

Signal Radar, Ticker detail, Comparison Lab, IPO Radar, Small Caps, Emerging Winners (test).

### News and events

Morning guide, Updates, Market Story, Live Wire, Calendar, AI Briefing (paused).

### Practice and planning

Trade Plan, Calculators, Simulation Lab, Strategy Lab, Paper Bot, Live trading (off).

### Personal tools

Portfolio import, Trade Log, Your Twin, Saved, Settings, What’s New.

### Company research

Fundamentals, Filings & Evidence, Gov Awards, Investor Radar, Smart Money, Supply Chain.

### Markets and themes

World Radar, Australian Economy, Commodities, Capital Flows, Intelligence, Findings.

### Analysis and learning

Charts, Investigation Graph, Model Lab, Track Record, Stored data, Education.

[Phone layout](capabilities-mobile.png) · [Widescreen layout](capabilities.png) · [Lucide icon licence](lucide-license.txt)

[Back to Lyra](../../README.md)
