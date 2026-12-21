> **Purpose** Product screenshots and design previews | **Audience** Readers and contributors | **Status** Active | **Owner** Lyra | **Last updated** 2026-12-14

[Back to Lyra](../../README.md) · [Get started](../walkthroughs/README.md) · [Tools and views](#tools-and-views) · [Telegram](#telegram-updates) · [Design previews](#design-previews)

# Lyra on a phone

## Running apps

These screenshots came from fresh mobile browser sessions at 390 x 844 on 14 December 2026. Both sites reported v0.310.0. No personal account was used. Figures can change with the session and the data source.

### Choose how to start

<p align="center">
  <a href="solo-welcome.png"><img src="solo-welcome.png" width="318" alt="Solo welcome page with Set up Lyra and Look around first"></a>
  <a href="lyra-welcome.png"><img src="lyra-welcome.png" width="318" alt="Lyra welcome page with Create account, Try the read-only demo and Sign in"></a>
</p>

[**Solo**](https://solo.lyra.vivacityai.com.au) offers **Look around first**. [**Lyra**](https://lyra.vivacityai.com.au) offers **Try the read-only demo** and account access.

### Compare the scans

<p align="center">
  <a href="solo-radar.png"><img src="solo-radar.png" width="318" alt="Solo Signal Radar showing the daily price source, filters and ranked list"></a>
  <a href="lyra-radar.png"><img src="lyra-radar.png" width="318" alt="Read-only demo of Signal Radar showing the completed scan and daily price source"></a>
</p>

Solo uses its own daily list. The read-only demo shows the coverage of the account site's last completed scan. Check the source and time on each screen before comparing scores.

### Watch a level or inspect a stock

<p align="center">
  <a href="solo-watch.png"><img src="solo-watch.png" width="318" alt="Empty Solo watchlist with a ticker field, optional price level and score threshold"></a>
  <a href="lyra-ticker.png"><img src="lyra-ticker.png" width="318" alt="Nvidia in the read-only demo with the price, daily change, score and time of the price"></a>
</p>

The Solo watchlist starts empty on a new device. The ticker view in the read-only demo separates the price move from the recovery score.

## Telegram updates

<a href="telegram-three-reads.png"><img src="telegram-three-reads.png" width="100%" alt="Three sample Telegram reads side by side, one short message each. Morning opens with a table of the main exchanges by continent, then what is new, small caps, themes and your names. Midday shows what is trading now and evening what closed, each with what is new since the read before"></a>

The figures and company names are made up. An account set to briefings only gets three reads a day in Sydney time: 8am, 12pm on weekdays and 6pm. Each is one short message that opens with the world pulse, then only what is new since the read before. **Full read** opens the rest in Lyra, and **Explore themes** opens the themes.

The morning and evening reads at full size, drawn from [the code that writes them](../../src/lib/circle/daily-read.ts) with sample data:

<p align="center">
  <a href="telegram-morning.png"><img src="telegram-morning.png" width="318" alt="Sample 8am Telegram read: a table of the main exchanges by continent, new today, small caps, themes on the move and your names"></a>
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
