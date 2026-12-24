> **Purpose** Product screenshots and design previews | **Audience** Readers and contributors | **Status** Active | **Owner** Lyra | **Last updated** 2026-12-21

[Back to Lyra](../../README.md) · [Get started](../walkthroughs/README.md) · [Tools and views](#tools-and-views) · [Telegram](#telegram-updates) · [Design previews](#design-previews)

# Lyra on a phone

## Running apps

Captured on 21 December 2026 in fresh mobile browser sessions at 390 × 844. Both [Solo](https://solo.lyra.vivacityai.com.au) and [Lyra](https://lyra.vivacityai.com.au) reported v0.635.0. These examples use no personal account. Tap any screen to enlarge it.

### Choose how to start

<p align="center">
  <a href="solo-welcome.png"><img src="solo-welcome.png" width="318" alt="Solo welcome screen with Set up Lyra and Look around first"></a>
  <a href="lyra-welcome.png"><img src="lyra-welcome.png" width="318" alt="Lyra welcome screen with Create account, Look around first and Sign in"></a>
</p>

Choose **Look around first** on either welcome screen. Solo saves changes in this browser. Lyra opens a read-only demo and offers an account if you want to save changes across devices.

### From Home to the scan

<p align="center">
  <a href="lyra-home.png"><img src="lyra-home.png" width="318" alt="Lyra Home with the market strip, portfolio, watchlist and Setups turning up"></a>
  <a href="lyra-discover.png"><img src="lyra-discover.png" width="318" alt="Explore menu with Discover expanded and Today’s scan at the top of the group"></a>
</p>

Finish the quick tour or tap **Skip**. Home shows a shortlist under **Setups turning up**. To reach the full scan, tap **Explore** in the bottom bar, expand **Discover** and choose **Today’s scan**.

### Compare the scans

<p align="center">
  <a href="solo-radar.png"><img src="solo-radar.png" width="318" alt="Today’s scan in Solo with Microsoft at 95 and Adobe at 85, plus filters for strong and forming setups"></a>
  <a href="lyra-radar.png"><img src="lyra-radar.png" width="318" alt="Today’s scan in the Lyra demo with 99 stocks, 17 strong setups and 39 forming"></a>
</p>

In this snapshot, Solo scanned **9** stocks and Lyra’s demo scanned **99**. Choose **Strong** or **Forming** to narrow the list. Tap a score for the calculation or a ticker for the company page.

### Where the points came from

<p align="center">
  <a href="solo-score.png"><img src="solo-score.png" width="318" alt="Microsoft’s 95-point breakdown in Solo, with 30 points for momentum and 10 of 15 for the long-term trend"></a>
  <a href="lyra-msft.png"><img src="lyra-msft.png" width="318" alt="Microsoft in the Lyra demo with a one-month price chart, a daily gain of 2.9% and a recovery score of 95"></a>
</p>

Microsoft earned **95 out of 100**. It received full points for selling pressure, momentum, distance from its 60-day low and volume. Its long-term trend earned **10 of 15**. The **2.9%** beside the price is Microsoft’s one-day gain at the 18 December close. The chart covers a month.

[How the recovery score works](../walkthroughs/05-understand-the-score.md)

### Watch a level or inspect a stock

<p align="center">
  <a href="solo-watch.png"><img src="solo-watch.png" width="318" alt="Empty Solo watchlist with fields for a ticker and price level, plus Add and More"></a>
  <a href="lyra-ticker.png"><img src="lyra-ticker.png" width="318" alt="Nvidia in the Lyra demo with a daily gain of 2.5% and a score of 57, below the strong setup threshold of 75"></a>
</p>

In Solo, open **Watchlist** to enter a ticker and a price level. In the Lyra demo, Nvidia gained **2.5%** at the 18 December close and scored **57**. The strong setup threshold is **75**.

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
