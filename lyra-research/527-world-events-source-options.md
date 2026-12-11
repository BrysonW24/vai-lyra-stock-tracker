# Row 527 - a source for what happened in the world that our own data does not hold

Status: proposal for the founder. Nothing here is built or paid for. Prices read from each provider's own page on 2026-12-11; re-check before paying.

## What the story has today

The market story (`src/lib/market-story/`) is built from facts only: index moves, regime, catalysts, our scan, and headlines from `news_items` (open RSS + Finnhub, written by the scout). Every sentence traces to a stored row with an outlet and a link. What it cannot say is anything outside those feeds: a war, an election, a central-bank surprise, a supply shock that none of our outlets carried that day.

## The rule any option has to meet

A world event enters the story only as a fact with an outlet, a time and an https link, the same as a headline today (`build-facts.ts` already drops anything without one). So the source is a headline source, not an explainer: it supplies "Reported as: ...". No model writes the event.

## Options

| Option | Cost | Key | What it adds | Limits and risks |
|---|---|---|---|---|
| A. Finnhub general news (already in the stack) | $0 | already held | Broad market and world-business headlines, 30 calls/sec | Mostly business wires; thin on non-market world events. Personal use, no redistribution (COSTS.md) |
| B. GDELT DOC 2.0 API | $0 | none | Global news in 100+ languages, searchable by theme and time, updates every 15 minutes | Headline and link only, noisy, needs a theme filter and an outlet allow-list; credit GDELT; no SLA |
| C. Wikipedia "Current events" portal | $0 | none | A short human-curated daily list of notable world events, each with a cited source link | Daily, not intraday; CC BY-SA text, so quote the source link and credit it; curation lag of hours |
| D. Marketaux | free 25 requests/day and 3 articles per request; Basic US$29/mo (2,500/day, 20 per request) | yes | Market news tagged to tickers and entities, 5,000+ sources, 80+ markets | Free tier is too small for a story that refreshes; Basic is the first useful tier |
| E. NewsAPI.org | Developer $0 (100/day, articles delayed 24h, "for development and testing"); Business US$449/mo | yes | General headlines, 5 years of archive | The free tier is not for production and is 24h late; the first production tier is US$449/mo - not worth it |
| F. Alpha Vantage news and sentiment | free 25 requests/day; Premium from US$49.99/mo | yes | News with ticker sentiment | Sentiment scores are the vendor's, not a fact we can trace; free tier tiny |

## Recommendation

Do A first (zero cost, already keyed, one more query in the scout), then add B behind an allow-list of outlets and a small theme list (central banks, elections, conflict, energy, trade policy), with C as the cross-check so a world event shows only when two independent sources carry it. Total new cost: $0 and no new keys. D (US$29/mo) is the one paid step if the free layer proves too thin after a week of reading what it produces; E and F are not worth their price for this.

## Decision needed

1. Approve A + B + C at $0 (no key, no spend).
2. Or approve D at US$29/mo now.
3. Or hold: the story stays "what our sources show" and says so.

Build (once approved): a scout job writing outlet-linked rows into `news_items` with a `world` tag; `build-facts.ts` already turns a row into a headline fact; the story's "why" beat gets a world line only when two sources agree; a test per source for the https-and-outlet rule. No workflow is dispatched and no message is sent by this change.
