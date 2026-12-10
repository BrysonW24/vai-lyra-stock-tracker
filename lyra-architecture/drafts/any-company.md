# Any listed company can be found and opened (board row 530) - design note

Status: draft for the founder's decision. Nothing here is built. Plain hyphens throughout.

## What the reader gets
Type any listed company, by name or ticker, from the US and the ASX first and other exchanges after, and open a page for it with a price, an honest score or "not scored yet", and the sources it was read from. Today a name outside the scanned set gets "not in the current scan" and nothing else (audit V4-078, V4-126).

## 1. Where the full listing comes from
| Market | Source | State |
|---|---|---|
| US | Finnhub `stock/symbol?exchange=US` (one call), already read weekly by `workers/reference_stocks` into `reference_stocks` | built (row 442) |
| ASX | Finnhub `AU` if the key covers it; else the ASX's own listed-companies CSV | CSV fallback built, OFF until the founder confirms the ASX terms allow storing names and codes (`REFERENCE_STOCKS_ASX_FILE=1`) |
| LSE, TSX, HKEX, Euronext, others | Finnhub exchange codes (L, TO, HK, PA ...), one call each | not started; needs the key's market coverage checked first (a free key may refuse some) |

Rule: a market whose list we cannot get is named as not covered. We never invent a partial list.

## 2. How search works
Unchanged shape: `/api/reference/stocks?q=` ranks symbol then name, biggest first (`rankTickers`). Additions: a typed bare symbol listed in two places returns both with exchange and currency and the reader picks (built, row 445); a "markets covered" line under the box lists exactly which exchanges are loaded, with the date of the last weekly list.

## 3. What opens when a reader opens a name nobody follows
A page in three honest tiers, never a blank:
1. **Listed, unscored (default):** name, exchange, currency, market cap and sector from the reference list; a delayed quote and a 1-year daily chart read on demand; "Lyra does not score this name yet" with a button "Ask Lyra to cover it".
2. **Scored on demand (bounded):** the deterministic engine runs once over the daily bars already fetched (RSI, MACD, 60-bar range - the same functions, never a second formula) and the page says "scored once, from daily bars, not part of the hourly scan". Cached 24 hours. This is the only compute added.
3. **Followed:** a name a reader holds or watches joins the nightly rotating real-universe window (300 a night), so it gains history and the full page.

The AI never invents a number here: it only explains the engine's output, as everywhere.

## 4. Rate limits and cost
- Listing: 1 call per exchange per week (negligible).
- Profiles: already throttled at ~54 a minute, 2,400 a run, filling over weeks.
- On-demand quote and daily bars: Yahoo chart endpoint (the same one the snapshot uses), per-reader limit of 20 opens an hour, shared 24-hour cache per symbol so a popular name costs one call a day. Past the limit the page shows the tier-1 facts and "try again shortly".
- Database: names only (roughly 10k rows, a few MB). The 500 MB free cap is tight (350 MB used on 11 Dec), so no candles are stored for unfollowed names.

## 5. What is shown when a source does not cover a market
Plain words, per market: "Lyra does not list the Hong Kong market yet" on search, and on a typed ticker with that suffix "We cannot look this one up". Never a guess, never a US line substituted.

## 6. Build order (each a PR with tests)
1. Markets-covered line + not-covered wording (small).
2. Tier-1 page for any listed name (reference list + on-demand quote/chart + cache + limit).
3. Tier-2 on-demand score from daily bars (deterministic, cached).
4. Exchange codes beyond US/AU, one at a time, after the key's coverage is proven by a read-only call.

## Decisions needed from the founder
- ASX CSV terms: may we store names and codes (turns on the fallback)?
- Which exchanges after US and ASX, in order?
- Is a daily-bar on-demand score acceptable beside the hourly one if labelled as such?
