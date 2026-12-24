# Prices Lyra can stand behind: a second source that checks the first

Lyra-schedule, 24 Dec 2026, Sydney. Goal B4. Design and numbers only: nothing here is built. Main read at v0.736.4 (822da740).

**In one line:** every price Lyra shows or scores today comes from one unofficial Yahoo feed and nothing checks it. The plan is a nightly check of closing prices against a second free source (Finnhub for US, the ASX's own site for ASX), run in count-only mode first, then a label on the price, then "Data unavailable" when two sources disagree.

## 1. Where prices come from today

| What the reader sees | Source | If it is wrong | If it is late or down |
|---|---|---|---|
| Scores, Radar, alerts, the price on a scored row (hourly scanner, `workers/stock_scanner/market_data.py`) | Yahoo through yfinance. The setting `MARKET_DATA_PROVIDER` is not set on the repository, so the default `yfinance` runs alone | Scored and shown as given. Only the listing's name and type and share splits are checked, never the price | The unfinished bar is dropped. A name with no data is "not scored" and its old reading stays. Under 50% of names scored fails the run |
| Ticker page, trade check, Ask, the reads (`src/lib/market/quote.ts`) | Yahoo's chart address, kept 60 seconds | Shown as given, labelled "Yahoo Finance" | "No dated market price found" |
| ASX names on the same path (`eodhd-asx.ts`) | Yahoo first. EODHD only when Yahoo gives nothing, the reader is signed in and `ENABLE_EODHD_ASX` is on (off by default, 20 calls a day) | Shown as given | As above |
| Portfolio return, trade journal, index comparison, world board, dividends and splits, charts without a scan | Yahoo, the same host, called from at least ten more files across the app and the workers | Shown as given | That panel is empty |

- **The second source already in the code does not work.** `StooqProvider` is daily only, has no ASX, and is only a stand-in when Yahoo is empty: it never compares. Stooq answered all four of my requests today (AAPL, NVDA, CBA, BHP) with a browser check page, not prices. The code first recorded that wall on 1 August.
- **So the true count of independent price sources is one**, and it is unofficial with no service promise.

## 2. Free second sources

| Market | Source | Limits | Measured today |
|---|---|---|---|
| US | **Finnhub quote** (last price, previous close, time) | Free key, already in Lyra's stack for news and events. 60 calls a minute. US listings only. No service promise | Not measured: no key is used on this Mac. The first step measures it |
| ASX | **The ASX's own site feed** (`asx.api.markitdigital.com`, last price and previous close) | No key. Delayed about 20 minutes, as Yahoo's ASX prices are. Unofficial: the ASX publishes no terms for an app reading it, and it could be withdrawn | 20 large and small names against Yahoo, mid-session: 15 identical, largest gap 0.18% (PLS, half a cent on $2.84) |
| ASX, third | EODHD free plan | 20 calls a day, closing prices only, signed-in readers only | Not measured; enough for 20 held names, not for the ASX 200 |
| Not chosen | Stooq (walled), the Nasdaq site (answers without a key but unofficial, US only), Twelve Data and Alpha Vantage (free plans too small or US only) | | |

**What no free source fixes:** hourly bars. The score is built from Yahoo's hourly prices and I found no free second supplier of those. A second source can check each day's close and can stand in for a displayed closing price. If Yahoo stops, scoring pauses and Lyra says so with the date of the last score. Removing that last dependency means paid data, which is with the founder.

## 3. The rule

Compare like with like only: the same listing, the same currency, the same trading day, a close against a close.

| Case | Test | What the reader sees |
|---|---|---|
| Checked | Both answered for the same day and the closes are within **0.5%** (within **2%** for a live price while the market is open, because the two are read at different moments) | The price, with "Checked against [second source], [time]" one tap down |
| One source | The second source gave nothing, or covers a different day | The price, labelled "One source, not checked" |
| Disagree | Both answered and the gap is over the limit | "Data unavailable". One tap down: "Two sources disagree on this price", both sources named, and the last checked close with its date |
| Neither | No source answered | "Data unavailable", with the last checked close and its date |

- **Never a guessed price:** no average, no picking the likelier of two, no carrying an old price forward as today's.
- **Scores and alerts:** a name whose latest close disagrees is "not scored" for that run through the path that exists today, and its old score keeps its date. No price alert fires on a price that disagrees.
- **Why not "unavailable" when the second source is merely silent:** then Lyra would be down whenever either free source was down, which is worse than today.
- **The limits are a first proposal.** The 0.5% and 2% figures come from 20 ASX names on one day. The first step below replaces them with a week of real gaps.

## 4. Codex's unpushed price work (`codex/phase1-price-integrity`, commit e1cab4c96)

Read only. Main has not changed `quote.ts` or `eodhd-asx.ts` since Codex branched, so these parts lift cleanly.

**Worth bringing over**
- **Identity checks in `quote.ts`:** the answer must be for the symbol that was asked and in the expected currency (AUD for `.AX`); a time stamp in the future is refused; the name returned is the one asked for, not whatever Yahoo sends back; a bare code that resolves to a retired `.AX` name is refused. Small, pure and tested. It is the "same listing, same currency" half of the rule above.
- **The previous-close fix:** a five-day chart's opening reference is no longer used as yesterday's close, so a wrong daily move is not shown.
- **The session pair in `asx-close.ts` (`asxCloseWindow`):** a one-day move needs closes from two consecutive ASX trading days, taken from the market calendar. It is the "same trading day" half of the rule.
- **The list of refusal reasons** (empty, duplicate, wrong listing, invalid close, missing day) as the labels the check logs.

**Not worth bringing over**
- **The stored "evidence" record** (`asxEvidence`, `verifiedSnapshot`, revision tracking) carried on every quote and in the cache. It proves one source's answer is well formed, not that it is right: a wrong but tidy price passes. A second source replaces it.
- **The "older price" path** (`retainedAsxClose` and its rejected-read cache keys). The last checked close in the rule above does the same job with less.
- **Its screen changes** to the ticker page and the not-scanned card: those screens are being redrawn to their renders on main.
- All of it rests on EODHD, which is off by default and capped at 20 calls a day.

## 5. The smallest safe first step

**A nightly count-only check.** One new step in the nightly job, behind a switch that ships off (`PRICE_CROSS_CHECK`, read from the environment):

- For each scanned name, read the last completed close from Yahoo and from the second source and compare.
- Log counts only: checked, agreed, disagreed, no answer, and how many names fell within each step of gap. Never a gap itself (see section 6). No reader sees anything change, nothing is sent, no score changes.
- **Calls:** one per name per night to the second source. About 99 today (under two minutes at Finnhub's pace); about 700 at B2's target (12 minutes).
- **Storage:** none. No new table, no migration, no rows; the numbers live in the run log. The database is at 276.7 MB against a 300 MB fail line, so this step adds nothing to it.
- **Cost:** A$0. No new key: Finnhub's is already in the job's environment.

**Then, each its own pull request, after a week of counts:** (2) the identity checks from Codex in `quote.ts`; (3) the checked label and "Data unavailable" on the ticker page, checked on request and kept for the session, no storage; (4) the scanner holds a name whose close disagrees.

## Decisions that are not mine

1. **Reading the ASX's site feed.** It is free and it matched Yahoo today, but it is unofficial. Without it the ASX check falls back to EODHD's 20 calls a day.
2. **The limits** (0.5% and 2%), once the first week's gaps are in.
3. **Hourly prices stay single-source** unless data is paid for.

## 6. What the sources' terms allow (added 24 Dec 2026, evening)

Read on 24 December 2026; a reading, not legal advice.

- **Finnhub should not be the second source without its written approval.** Its [terms](https://finnhub.io/terms-of-service) bar sharing its data, or results worked out from it. This job's logs are public. So the switch stays off while Finnhub is the source.
- **A gap beside a stock's name gives the price away** to anyone holding Yahoo's figure. The job therefore prints how many names fell within 0.05%, 0.1%, 0.25%, 0.5%, 1% and 2%, and which names disagreed, and never a gap. Those counts still settle the limit after a week.
- **Twelve Data's free plan is the closest fit found**: US names, 800 calls a day, "internal non-display" use, not commercial use ([terms](https://twelvedata.com/terms)). Whether a free app for friends counts as internal is a question for its support. Using it is the founder's decision.
- **Barred or too small:** Tiingo's [terms](https://www.tiingo.com/tos) name checking another end-of-day dataset as a use its free plan does not allow. Alpha Vantage allows 25 calls a day. EODHD allows 20 and treats use for a group as commercial.
- **No free plan that could be read allows its price to be shown to a reader.** So a free second source can check a price and cannot stand in for one.
