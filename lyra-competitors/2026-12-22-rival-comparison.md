# The best parts of Lyra's rivals, ranked, and a scorecard

*Read 21 and 22 December 2026. Lyra at version 0.722.0.*

**Test Lyra's score against the market before adding more signals to it.** Its strong setups have beaten costs only half the time since June, so a better display of the same score won't make anyone money. The ideas with the best evidence are the plain ones: know if you're beating an index fund, trade less, and avoid weak companies.

"Make money" here means better investing returns for a small group of friends, not selling the app. Nothing below promises a profit, and none of it is advice.

## Features worth building, ranked

Ranked by likely use to a small group of friends against the work involved. "Proven" means independent studies support the idea, not that it guarantees a gain.

| Feature | Best example | Does it help returns? | Work | Data cost |
| --- | --- | --- | --- | --- |
| 1. Score tested against the market | Danelfin | Plausible: stops money following a weak score | Small | Free |
| 2. Whole portfolio loaded correctly | Simply Wall St, Kyro | Plausible: 3 and 4 depend on it | Small to medium, first fixes in review | Free |
| 3. Your true return against an index fund | Sharesight | Proven: most pros trail the index | Medium | Free |
| 4. A check before each trade | None of the four | Proven: heavy traders earned less | Small to medium | Free |
| 5. Company health check beside the score | Simply Wall St | Plausible to proven | Medium | Free for US companies |
| 6. Insider buying that counts | Kyro | Plausible | Small to medium | Free |
| 7. What moved your portfolio today | Robinhood Cortex | Mostly presentation | Small | Free |
| 8. Alerts written in plain words | Kyro | Mostly presentation | Medium | Free |

## Scorecard

Lyra gets a C+: its messages and honesty hold up against paid apps, but its stock coverage, import and main score don't. Grades judge each app as a tool for Australian friends who want better returns. The overall grade is a judgement, not an average.

Lyra was graded on its live site and code. The rivals were graded from their own pages and reviews only, without using them, so treat their grades as less certain.

| Area | Lyra | Danelfin | Simply Wall St | Kyro | Robinhood Cortex |
| --- | --- | --- | --- | --- | --- |
| Evidence its signals work | C- | C+ | D | D | D |
| Stocks covered | D | B | A | B+ | C |
| Company research | B- | C+ | A | B+ | C |
| Portfolio view | C+ | C | A- | B+ | B |
| Getting holdings in | D | C- | A- | A- | A |
| Alerts and messages | B+ | C | B- | A- | B- |
| AI help | B | C- | C+ | A- | B+ |
| Price and Australian access | A | B- | B+ | B | F |
| Reliability | C+ | Not tested | Not tested | Not tested | Not tested |
| **Overall, for this group** | **C+** | **C** | **B+** | **B** | **F** |

### Why Lyra got each grade

- **Evidence, C-:** it publishes a live record, bad news included, and that record shows no edge yet.
- **Stocks, D:** it scans 99 US names, mostly tech. That is a deliberate choice: the 99 are for testing the score first, and storage is small.
- **Research, B-:** company accounts, insider trades and news come from real sources, but there is no judgement of whether a price is fair.
- **Portfolio, C+:** it shows spread by name, theme and currency, dividends and an index comparison. It leaves out shares you've sold.
- **Holdings, D:** the usual files from CommSec, Stake and Interactive Brokers failed in tests with made-up files.
- **Messages, B+:** Telegram, phone and Slack, with quiet hours, mutes and an hourly limit. This is its best area besides price.
- **AI, B:** answers are checked against Lyra's own figures and the models are free. It knows less about each company than rivals do.
- **Reliability, C+:** see the next section.

### Why the rivals got theirs

- **Simply Wall St, B+:** the widest coverage and clearest research, including Australian shares. It makes no claim that its scores beat the market.
- **Kyro, B:** the best mix of linked accounts, AI and alerts. It launched in October 2026 and has no phone app or published results.
- **Danelfin, C:** the most open testing of the four, but its top picks have trailed the market since going live. It has no Australian shares.
- **Robinhood Cortex, F from Australia:** a good portfolio summary, but [Robinhood doesn't accept Australian clients](https://brokerchooser.com/broker-reviews/robinhood-review/robinhood-australia). It would be about a B- if you could use it.

## Is Lyra productionised?

Mostly, for a friends' app: it is live and well tested, but it leans on free services and changes very fast.

**What holds up**

- On 22 December the live site had scanned about three minutes before it was opened.
- Of the 25 latest scheduled jobs on GitHub, 19 succeeded, 6 were skipped and none failed.
- The code holds more than 9,000 automated tests. They were counted, not run, for this review.
- Pages show where a price came from and when it was read.

**What doesn't yet**

- **The score:** strong setups were up by more than costs after 20 days in [50% of 6,602 signals](https://lyra.vivacityai.com.au/track-record) since 15 June. The average gain was 0.3%, against 0.8% for the lower-scoring group. Those totals count a stock again for every hour it stays in its band.
- **Outages:** Lyra's own November review says it was off from 26 October, for at least 11 days, when its free database was paused.
- **Prices:** they come from an unofficial Yahoo Finance tool that `COSTS.md` calls personal use only, with no service promise.
- **Import:** in the version reviewed, an Interactive Brokers file can load as the wrong company. A fix is in #1518.
- **Pace:** the changelog lists 208 releases dated 21 December. That makes it hard to tell which change broke something.

## Each feature in detail

### 1. Score tested against the market

- **Best example:** Danelfin shows what a portfolio of its top scores would have returned against an S&P 500 fund, after costs, with the live period kept apart from the backtest.
- **Lyra has:** a live record of every signal at 1, 5, 20 and 60 days. It has no market comparison, and its totals count a stock that stays strong again every hour.
- **Build:** count each setup once, then show it beside the Nasdaq-100 and the average of all scanned stocks over the same days.
- **Evidence:** the market matters here. The Nasdaq-100 was [16.9% below its October record](https://247wallst.com/investing/2026/12/15/the-nasdaq-100-is-about-to-flash-a-death-cross/) on 14 December, so today's figures can't show whether the score helped or hurt. A [study of 6,406 chart rules](https://link.springer.com/10.1007/s11408-023-00433-2), including RSI ones, found they mostly failed after costs.

### 2. Whole portfolio loaded correctly

- **Best example:** [Simply Wall St](https://support.simplywall.st/hc/en-us/articles/10974593931151) reads CSV, Excel and PDF files, then asks you to check them. [Kyro](https://kyro.app/) also takes screenshots.
- **Lyra has:** a CSV import with a good confirm screen, but it misreads or refuses the usual broker files.
- **Build:** start with #1518. A broker link could come later: [SnapTrade](https://snaptrade.com/pricing) is free for up to five connections, which might suit a small group.
- **Evidence:** none directly. Features 3 and 4 are wrong if holdings are missing.

### 3. Your true return against an index fund

- **Best example:** [Sharesight](https://www.sharesight.com/au/portfolio-tracker/), an Australian favourite, splits returns into price, dividends and currency, and compares them with an index.
- **Lyra has:** a line comparing what you still hold with the S&P 500 or ASX 200, on price alone.
- **Build:** include sold shares, dividends, fees and the dates money went in. Put one line at the top of Portfolio: "You're 2% behind the index since March."
- **Evidence:** [86% of US large-company funds](https://www.spglobal.com/spdji/en/documents/spiva/spiva-us-mid-year-2025.pdf) trailed the S&P 500 over the ten years to June 2025. If professionals struggle, you'd want to know early whether you're ahead.

### 4. A check before each trade

- **Best example:** none of the four does this. It's the idea with the strongest support.
- **Lyra has:** a trade log with your reason, a plan for each holding, position-size sums and a 12-month tax date. They sit on separate pages.
- **Build:** one screen when you log or plan a trade: the cost, the share of your portfolio, days to the tax date and your written reason. Each quarter, show whether your trades beat simply holding what you had.
- **Evidence:** across [66,465 US households](https://econpapers.repec.org/RePEc:bla:jfinan:v:55:y:2000:i:2:p:773-806) from 1991 to 1996, those who traded most earned 11.4% a year while the market returned 17.9%. It's old and US-based, and it shows a link rather than proof of cause.

### 5. Company health check beside the score

- **Best example:** [Simply Wall St](https://support.simplywall.st/hc/en-us/articles/360001740916-How-does-the-Snowflake-work) runs 30 yes-or-no checks on value, growth, past results, debt and dividends.
- **Lyra has:** annual accounts from US company filings and a quality score out of 80. Neither affects the recovery score, and several companies have no quality score.
- **Build:** Lyra's own six checks: profitable, cash positive, debt covered, sales growing, share count steady, and price against its own history. Show "beaten down but healthy" apart from "beaten down for a reason".
- **Evidence:** research by the fund manager AQR found [higher-quality companies did better](https://www.aqr.com/insights/research/working-paper/quality-minus-junk) in the US and 24 other countries. Danelfin's own live figures also favour avoiding weak stocks: its lowest scores trailed the market by 23.3% on average over three months.

### 6. Insider buying that counts

- **Best example:** Kyro alerts you to insider trades across everything you hold.
- **Lyra has:** real insider trades from US filings on each stock's page. The crossover worker, which looks for several signals at once, has a slot for them. It stays empty because Lyra keeps no daily history of those trades yet.
- **Build:** start saving that history, count only open-market purchases, and give more weight when several insiders buy. Send at most a weekly note.
- **Evidence:** non-routine insider trades were followed by [0.82% a month of extra return](https://www.nber.org/digest/apr11/decoding-inside-information) from 1986 to 2007, and routine ones by almost nothing. Such effects usually shrink: returns on 97 published signals were [58% lower after publication](https://rpc.cfainstitute.org/research/cfa-digest/2016/06/does-academic-research-destroy-stock-return-predictability-digest-summary). Lyra's own August test with insider data was its best yet, but not clearly better than its current model.

### 7. What moved your portfolio today

- **Best example:** [Robinhood's portfolio digest](https://robinhood.com/us/en/support/articles/cortex-digests) covers the market, what drove your return and what's coming up.
- **Lyra has:** morning, midday and evening messages with your names, and a notice when a holding is about to report results.
- **Build:** open the message with your total move, the two holdings behind most of it, and the index. Say "nothing needs you today" when that's true.
- **Evidence:** no sign that it lifts returns. It saves time, and it could tempt people to trade more.

### 8. Alerts written in plain words

- **Best example:** Kyro lets you type a rule, with quiet hours and a pause between repeats.
- **Lyra has:** price levels, score changes and set price steps, with quiet hours and limits.
- **Build:** let Ask Lyra turn "tell me if CBA drops below $150" into a rule that you confirm.
- **Evidence:** convenience only. Leave it until the first six are done.

## What to leave out

- **An AI score from thousands of inputs, like Danelfin's.** Its [own results page](https://audit.danelfin.com/ai-score-results.html) says no outside auditor has checked it. Since 2017, top scores held for three months returned 18.8% a year after costs, against 15.0% for an S&P 500 fund, but most of that is a backtest. On live scores since July 2025 they returned 2.0% a year against 15.5%. Danelfin says that period is still short.
- **A "fair value" for each share, like Simply Wall St's.** It would need analyst forecasts, which [Finnhub charges for](https://edgrapi.com/blog/finnhub-api).
- **Analyst upgrades and forecast changes.** They need the same kind of paid data. Finnhub's cheapest company-data plan is about US$50 a month for each market.
- **Trading on earnings surprises.** One study found the effect [gone in large US stocks since 2006](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3111607). A [smaller recent test](https://guptagaurav.info/articles/earnings-drift) found some, much of it lost to costs.
- **Orders and buy or sell calls.** Lyra's rule that it reports and never recommends is worth keeping, even among friends.

Take the ideas only. Don't copy a rival's wording, artwork, code or paid data.

## Side by side

| | Best for | Price | Markets | From Australia |
| --- | --- | --- | --- | --- |
| Lyra | Friends following US tech | Free | 99 US stocks scored | Built for Sydney time |
| [Danelfin](https://danelfin.com/pricing) | Ranking stocks for the next three months | Free, or from $22 a month billed yearly (currency not named) | US and Europe | No Australian shares |
| [Simply Wall St](https://simplywall.st/plans) | Understanding a company | Free, or from US$10.95 a month billed yearly | [120,000+ shares and funds](https://simplywall.st/features/portfolio), 129 exchanges | Yes. Broker linking is paid, and no Australian broker is named |
| [Kyro](https://kyro.app/) | Seeing many accounts in one place | Free, or US$18 a month, US$12 billed yearly | Global shares, funds and crypto | Not stated |
| [Robinhood Cortex](https://robinhood.com/us/en/support/articles/cortex-digests) | Robinhood customers | US$5 a month with Gold | Popular US shares, funds and crypto | No |

Two others are worth a look. **Sharesight** is strongest on Australian tax and dividends, and its paid plans start at [A$9 a month billed yearly](https://trackmyshares.com/blog/sharesight-pricing-plans-explained), according to a competitor. **Stockopedia** ranks shares on quality, value and momentum. Its [published results](https://www.stockopedia.com/stockranks/) cover UK shares only and leave out trading costs.

## Suggested build order

1. **Test the score (feature 1).** If strong setups still don't beat the average scanned stock, treat the score as a reading list, not a reason to buy.
2. **Fix the import (feature 2).** The first fixes are in #1518.
3. **Show the true return (feature 3).** It needs complete holdings, so it follows the import.
4. **Add the trade check (feature 4).** Most of the pieces exist and need joining up.
5. **Add company health (feature 5), then insider buying (feature 6).** Let either one change the score only if it passes the test from step 1.
6. **Add the portfolio summary and typed alerts (features 7 and 8).** These are for comfort, not returns.
7. **Go past the 99 stocks, later.** Only once the score has passed its test and storage has room. See below.

### The score's pass mark

Written on 22 December 2026, before any result was seen. It is a proposal, built into the test in #1520:

- **Beats both:** over 20 days and after 0.3% costs, strong setups do clearly better than the average of the 99 and than a Nasdaq-100 fund.
- **In both kinds of market:** they are ahead on average when the Nasdaq-100 rose and when it fell.
- **On enough history:** setups come in bunches, so each four weeks counts as one stretch, and fewer than six gets no verdict.

The record starts on 15 June, so 20-day results cover about six stretches. That can only show a large gap. The test works out from the results' own scatter when a gap of 1 point would show, and the page gives the date.

**Where it stands on 24 December 2026:** not enough history. Strong setups are 0.2 points ahead of the average of the 99 over 20 days, which six stretches cannot tell from no gap. A gap of 1 point would show from about 25 January 2027. Track Record says so.

**The counting changed on 24 December 2026, 8:13pm Sydney, after some results had been seen.** Each stock now counts once in each four-week stretch. It was counted again each time it came back after a week out of its band. "Each stock counted once" was written as the goal at 12:34pm that day. The figures under the first counting had been published by then, and the once-a-stretch gap itself was seen that evening, shortly before the change was built. So both are always shown:

| Strong setups over 20 days, after costs | As first counted | Each stock once a stretch |
| --- | --- | --- |
| Setups measured, in six stretches | 567 | 553 |
| Against the average of the 99 | +0.20 points | -0.08 points |
| Against the Nasdaq-100 fund | +3.58 points, ahead | +2.56 points, no clear difference |
| Verdict | Too early | Too early |
| A 1-point gap would show from about | 25 January 2027 | 2 August 2032 |

The second date is the fund's, now the later of the two. Against the average of the 99 it is 9 August 2027. Nothing else about the test changed: not the pass mark, the costs, the yardsticks or how the date is worked out. The scores tested are the hourly scan's own, made from hourly prices; the score on screen is made from daily prices.

**A counting fault was fixed on 24 December 2026, also after some results had been seen.** To pass, setups must be measured in at least two stretches when the Nasdaq-100 rose and two when it fell. Those stretches were counted from 1 January 1970, while the verdict's are counted from the first signal, so one stretch could count as two. A made-up history with a single falling stretch passed. Both now start from the first signal. On that evening's record the count goes from five rising and four falling to four rising and five falling, so the verdict does not change. The fix usually makes a pass harder. It can also allow one, when two real stretches had been counted as one. The pass mark itself did not change.

### Two rules that keep the test honest

Added on 24 December 2026. There is no held-back sample: the protection is that the pass mark was written before any result, and that the score may not change before it passes. Setting aside the last month of each quarter, a third of the history, would only push the first date a 1-point gap could show from 25 January to about mid May 2027.

- **A changed score starts again.** If the score's formula ever changes, every setup before the change is spent. The test starts again from that date, and Track Record must say so. `SCORE_CHANGED_ON` in `src/lib/score-test.ts` is that date: set it in the pull request that changes the formula, and earlier setups are left out. The reply then carries the day it started again, but no screen shows it yet: that sentence on Track Record is still to be built, and must be there before the date is set.
- **A finding is judged on later setups only.** Anything found by looking inside the test may be judged only on setups after the day it was found. The data that suggested an idea cannot also confirm it.

The second rule already applies once. On 24 December company health was compared inside the test: eight looks at the same 566 Strong setups, with no clear lift from passing more checks, and one clear result the other way (loss-making setups did better). Eight looks at one sample will often turn up one clear result by chance. So health is judged only on setups after 24 December 2026, and until then it stays beside the score and never in it.

The eight looks, each the gap in 20-day return between the setups picked and the rest, compared inside each four-week stretch after 0.3% costs. A look counts only setups whose filing answers it:

| Picked | Picked, rest | Gap, points | Smallest gap it could show | Clear? |
| --- | --- | --- | --- | --- |
| Passes every check answered | 328, 238 | -2.48 | 4.35 | No |
| Passes 4 or more | 379, 187 | -4.40 | 5.63 | No |
| Passes 3 or more | 503, 63 | -0.38 | 3.29 | No |
| Made a profit | 468, 98 | -6.87 | 3.28 | Yes, against |
| Cash came in | 486, 50 | +8.21 | 13.33 | No |
| Can cover its debt | 261, 77 | +3.09 | 7.95 | No |
| Sales grew | 513, 53 | +5.87 | 7.93 | No |
| Share count steady | 437, 129 | -3.47 | 6.41 | No |

**Where these figures come from:**

- The two countings side by side: the first column is the public `/api/track-record` on 24 December. The second is `src/lib/score-test.ts` run on that evening's averages for each stretch, read from the record.
- 0.2 points, six stretches and 25 January 2027: the public `/api/track-record` on 24 December, Strong setups over 20 days against the scan average (0.1995 points on 567 measured setups). `src/lib/score-test.ts` works out the date.
- Mid May 2027: the test needs seven four-week stretches of setups, then four weeks to measure the last. Counted from 15 June 2026 without March, June, September and December, that ends on 13 May 2027.
- The eight looks and "loss-making setups did better": one run by hand on 24 December, from the public setups list and the companies' SEC filings as they stood on each day. The first three rows are also in pull request 1585. The run rebuilt 594 measured setups where the live test has 567, and 566 of them had a health reading. Its scripts are not in this repository: they are kept with the Lyra-correctness notes for 24 December.

### What going past the 99 would take

These are estimates from the sizes in `DATA-ECONOMICS.md`, last measured on 18 December.

- **Each stock now:** about 1.6 MB for a year of prices, signals and readings, then about 0.6 MB more each year for its results.
- **Room today:** none under Lyra's own rules. The database was 294 MB, its check fails at 300, and the free limit is 500.
- **What fills it:** the largest growth is the Emerging Winner predictions table, at about 1.7 MB each trading day. It can't be trimmed as designed, so it needs a decision before any stock is added.
- **What could be trimmed:** hourly prices older than 125 days could become daily closes. Two tables that nothing reads could keep a week instead of a month. With old signal text emptied, a stock would need about half the space.
- **How many would fit:** if the predictions table stopped growing, stopping at 450 MB would leave room for about 70 more stocks under today's rules, or about 110 after the trims.

Australian shares have a second gate. The code can already score stocks you add yourself, but the switch is off by default, and nothing here shows the score has been tested on Australian shares.

## What would lift each grade

| Area | Now | What would lift it | Could reach |
| --- | --- | --- | --- |
| Evidence its signals work | C- | Publishing the market test, then passing it | A- |
| Stocks covered | D | Passing the test, then storage room | C |
| Company research | B- | Company health checks | B |
| Portfolio view | C+ | True return with sold shares and dividends | A- |
| Getting holdings in | D | The import fixes, then Stake files | B |
| Alerts and messages | B+ | What moved your portfolio, and typed alerts | A- |
| AI help | B | Answers that use the new checks and returns | B+ |
| Price and Australian access | A | Nothing needed | A |
| Reliability | C+ | A database that can't fill up or pause | B |

That would bring Lyra to about a B+ overall for this group, level with Simply Wall St.

**Where rivals will stay ahead:** Simply Wall St on the number of stocks and on fair-value estimates, which need paid data. Kyro on linking accounts, with 200 or more brokers, exchanges and wallets.

**Where Lyra can lead:** honest results against the market, a check before each trade, and a price of nothing.

## What could not be confirmed

- **Simply Wall St's prices:** its plans page showed none. The figure comes from [a review dated 15 October](https://katteb.com/blog/simply-wall-st-ai-agent/), and [a second one](https://stocksimplifier.com/reviews/simply-wall-st) by a competitor agrees.
- **Australian brokers:** neither [Simply Wall St's linking page](https://support.simplywall.st/hc/en-us/articles/11111546059919) nor Kyro's site names CommSec or Stake.
- **Kyro's Telegram alerts:** its own site lists them, but [one review](https://www.banklesstimes.com/kyro-review-2026/) mentions email only. Several Kyro reviews earn commission from sign-ups.
- **Storage figures for more stocks:** worked out from measured table sizes, not tested by adding any.
- **Lyra when signed in:** only the public demo was opened. Its code change checks on GitHub couldn't be read, though its scheduled jobs could.
- **Lyra against the index since June:** daily prices for the whole period weren't available to this review, which is why feature 1 comes first.
- **Finnhub's free limits:** its own pages didn't show them. The details come from a competitor's article checked on 18 November.
