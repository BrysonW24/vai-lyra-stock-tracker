# Fair-value estimate for US stocks (goal B5) - method

Status: for the founder's yes. The calculation is built as a library with its tests (`src/lib/sec/history.ts`, `src/lib/fair-value/estimate.ts`). No screen uses it. Written 24 December 2026 against main v0.736.4.

**Proposal:** show price ranges per stock from three different methods, side by side with their inputs and dates. Never one number, never a blend, and nothing at all where the methods do not fit the company. No analyst forecasts are used, so every input is free.

## 1. The methods

| Range | How it is worked out | Why |
| --- | --- | --- |
| Against its own past | Price to sales, price to profit and price to free cash, each year-end for the last five years. The middle half of each ratio's history, times this year's figure per share. | Needs no other company and no forecast. Answers "what has the market usually paid for this business?" |
| Against similar companies | The same three ratios for companies in the same SEC industry code that Lyra covers. The middle half of the group, times this company's figures. At least three usable peers, or the part is left out. | A company can be dear against its own past while the whole industry is. Shown with a table: this company beside the group's middle on the three ratios, sales growth and gross margin, naming at most five peers. |
| From its cash flow | Ten years of free cash discounted back, plus a long-run value, plus cash, less debt, divided by the share count. | The only method that does not lean on today's prices. It is also the most sensitive, which is why it gets a low case and a high case and nothing between is claimed. |

Cash-flow assumptions, fixed for every company and printed on screen:

- **Starting cash:** the average of the last three years of cash from operations, less spending on plant and equipment, less pay given in shares (a real cost that the cash figure hides).
- **Growth:** the company's own three-year sales growth, never an outside forecast. High case: that rate, capped at 15% a year. Low case: half of it, capped at 8%. Both fade in a straight line to 2.5% by year ten.
- **Shrinking sales:** the cases swap so the low case is always the worse one. High case: half the fall. Low case: the whole fall, no worse than 10% a year. Both still fade to 2.5%.
- **Discount rate:** 8% in the high case, 11% in the low case, the same for every company. No per-company risk figure: it would add a number nobody can check.
- **Long-run growth:** 2.5% a year after year ten.

**One line per ratio, never combined.** The two ratio methods each give up to three ranges (sales, profit, free cash), and each gets its own line on screen. With the cash-flow range that is up to seven lines under three headings. The headline is one sentence counting where today's price sits: below, inside or above each.

- **The middle half, exactly:** with five year-ends it is the second to the fourth value; with four, the second to the third. For peers it is the 25th to the 75th percentile; with three peers that is halfway from the lowest to the middle value, to halfway from the middle to the highest.
- **A year with a loss or negative free cash** has no meaning for that ratio and is left out of it. A ratio needs four usable year-ends of the five, and a positive figure this year, or its line shows nothing.
- **A peer** with a loss or negative free cash is left out of that ratio. Each ratio needs three usable peers: three is the floor for showing a peer comparison at all.
- **Who counts as a peer:** only a company Lyra scans, in the same SEC industry code. Two share classes of one company count once. A company with no industry code recorded, or an unspecified one, has no peers, and the page says "No industry recorded for a peer comparison." A peer's year-end is not used when it is more than three months later than this company's.
- **How many are named:** the range uses every usable peer. The table names at most five, the nearest to this company by sales, and says how many the range used.

## 2. Data: what main has and what is needed

**Main already reads, from SEC EDGAR "company facts" (free, no key):** sales, sales growth, gross and operating margin, profit, free cash, cash, long-term debt and the change in diluted share count, for the latest full year only (`src/lib/sec/parse.ts`). It also has each company's SEC number, its filing list, share-split history and daily prices.

**Still needed, all free:**

| Need | Source | Limit |
| --- | --- | --- |
| The same figures for five-plus years | The same EDGAR file; the parser discards the older years today | Companies change tags between years; a missing year stays missing |
| Diluted share count, debt due within a year, pay given in shares | The same file | Not every company files every tag |
| Industry code | EDGAR's "submissions" file, already fetched for the filing list | Four-digit codes are coarse and sometimes dated |
| Five years of year-end prices | The price source Lyra uses now | Unofficial Yahoo, no service promise; goal B4 covers this |

Limits that apply to everything: EDGAR allows ten requests a second with a declared sender, and Lyra already reads each company at most once a day. Figures are annual, so they can be up to about 15 months old; the date is always shown. Peers can only be companies Lyra has prices for, so peer ranges are thin at 99 names and improve when goal B2 brings about 500.

## 3. When Lyra shows nothing

One plain sentence replaces the estimate. The peer table can still show where it applies.

| Case | Rule | Examples |
| --- | --- | --- |
| Australian stocks | US stocks only. Most Australian company accounts need paid data, and the founder said no to paying on 24 December 2026. This holds even when the company also files US accounts, because its ASX price is in Australian dollars | BHP.AX, RMD.AX |
| Loss-makers | Lost money in the last year, or three-year average free cash is zero or less | RIVN, SNOW |
| Banks, insurers, property trusts | SEC industry codes 6000 to 6799: their cash and debt mean something different | JPM, BAC, BRK.B, O |
| Too little history | Fewer than five annual reports (four for the cash-flow range) | RDDT, ARM |
| Not US accounts in US dollars | The parser already returns nothing; no converted figures | ASML, TSM |
| Stale accounts | Latest year ended more than 550 days ago (the existing rule) | |
| Share count cannot be trusted | A split the figures cannot be put on one basis for, or share classes with no combined count | |
| Too few peers | Under three: the peer part is left out; the other two can still show | |
| A result that is not believable | A range below a fifth or above five times today's price, or a high end more than four times the low end. Shown as nothing and logged as a likely data fault. This is a guard against bad data, not a filter: see check 5 | |

## 4. How it is tested

Assumptions are fixed in this page before any run. A later change is dated here with its reason; they are never tuned until the answers look right.

1. **A named list of 40 companies, kept in the repo with saved copies of their filings.** About 28 must give ranges (AAPL, MSFT, GOOGL, KO, PG, JNJ, WMT, COST, CSCO, TXN, ADBE, HD, MCD, PEP and others across industries). About 12 must give nothing, each for a named reason from section 3.
2. **Five worked by hand.** Figures keyed from the annual report into a spreadsheet; the code must match to the cent.
3. **Rules that must always hold.** Low is under high. A higher discount rate never raises a value. Higher growth never lowers one. A split changes nothing (AAPL 2020, GOOGL 2022, NVDA 2024).
4. **Inputs cross-checked.** Price to sales and price to profit against Finnhub's free ratios where that key is set; any gap over 10% is listed.
5. **A look back, published whatever it shows.** For each of the six year-ends from 2019 to 2024, the ranges are worked out as they would have been that day, and Lyra records where the price sat and how the stock did over the next year.

**The pass mark, written before any run:** the estimate counts as working only if stocks priced below most of their ranges did better over the next year than stocks priced above most of them, after the same costs the score test takes off, by more than the smallest gap this much history could show. Anything else reads "no edge shown". Under six year-ends it reads "Not enough history", whatever the figures say.

Guards on the look back:

- **Figures as first filed.** EDGAR keeps a later restatement under the same period; the look back takes the earliest filing, and only reports filed by that day.
- **The price of that same day** in every rule, including "not believable". The count of estimates that rule hid is published beside the result, since what survives it sits near the price by construction.
- **Two yardsticks:** the S&P 500 and the average of the 40 themselves, so a lead that belongs to the list is not credited to the estimate.
- **Survivors.** The 40 were picked on 24 December 2026, so all of them lasted until then. Track Record says so, and says that 40 companies cannot prove the estimate works even on a pass.
- **Judging is shared with the score test** (`judge()` in `src/lib/score-test.ts`, taking a one-year stretch). Its storage is not: no rows in `signal_outcomes`, no nightly job.

### Settled while building, 24 December 2026, before any look back was run

The page above left these open or could not be followed as written. None was chosen by its effect on a result.

- **The cash-flow range needs four annual reports, not three.** Three years of growth is measured between four year-ends.
- **A peer's ratio is today's price over its latest yearly figure.** A peer whose year ended over three months after this company's is read on its year before.
- **Loss of history, not of the company.** A jump in the share count that no split explains (a listing, a merger) drops the years before it. The estimate is refused only when the newest count is missing, or a spin-off sits in the price history as a split. Only whole and half splits (2-for-1, 3-for-2, 1-for-10) are read as splits. A factor such as 1.25 could be either, so it gives no estimate.
- **A report on form 20-F or 40-F gives no estimate.** One US share can stand for several of the company's own.
- **Free cash in section 3 is before share pay.** When share pay alone takes the average to zero or less, only the cash-flow range is left out.
- **Debt** is long-term debt with the part due within a year, plus bills and commercial paper. The part due within a year counts once: short-term borrowings at least as large as it are read as holding it, as AMD's and Analog Devices' do. If they are larger but do not really hold it, debt comes out too low and the range a little too high. A filing with no long-term debt figure gives no cash-flow range: missing is not zero. One exception: when there is a long-term figure but none for the part due within a year, for short-term borrowings or for commercial paper, that piece counts as zero, which can make the range a little too high.
- **To settle before NXP's range is shown:** its commercial paper is filed as exactly US$2,000m on eight balance dates in a row, which looks like a limit and not money owed, and its long-term debt total is less than its two parts. The filing has to be read.
- **How often debt is missing.** Of the 95 scanned companies with accounts, 36 give no long-term debt figure. Some, such as Palantir and Arista, may owe nothing; the filing does not say so under these tags, so Lyra does not assume it.
- **Cash** is cash itself, not the shares and bonds a company holds.
- **Sales tags are compared only within one report.** A company that sold a division restates its older years, and the old total is larger. When the newest report gives only a figure that an older report shows as part of a larger total, that year's sales are not known.

## 5. The words on screen

Title: **Fair-value estimate**

> Lyra's estimate, worked out 24 Dec 2026 from the annual report filed 1 Nov 2026 and the close of 23 Dec.
> **Against its own past five years**
> On sales: $160 to $205
> On profit: $150 to $210
> On free cash: $145 to $200
> **Against 8 similar companies**
> On sales: $140 to $230
> On profit: $155 to $240
> On free cash: no range, too few profitable peers
> **From its cash flow:** $120 to $260
> Today's price, $183, is inside all 6 ranges.

"How this was worked out" opens every input with its source and date, and the assumptions above.

Under it, always: "An estimate, not advice. Small changes in the assumptions move it a long way. A price below a range is not a reason to buy. Check the company's health and why it fell."

When nothing is shown: "No estimate for JPM. Banks' cash and debt do not fit these methods." For an Australian stock: "No estimate for BHP. Fair value covers US stocks only. ASX prices are in Australian dollars, and most Australian companies have no free accounts to read." That is true of ResMed too, which does file free US accounts.

Lyra says below, inside or above a range. It does not say cheap, undervalued, bargain or overvalued. Ask Lyra may quote a range only with its date and the same sentence, under the existing guard.

## 6. Storage

No new database table in the first build. The estimate is worked out on the server and kept in the shared cache, the way company accounts are today: one key per stock, about 1.5 KB, so 500 stocks is under 1 MB of cache and no database rows. Own-past and cash-flow ranges are reworked when a new annual report arrives; peer ranges weekly. The test list and the look-back results are files in the repo.

If the founder later wants a range's history on screen, that is one small row per stock per annual report, about 500 rows a year, and it would need a migration number from Lyra-comms.

## Not in this proposal

- Australian companies: most need paid data, and the founder said no to that on 24 December 2026. They show no estimate, with the reason.
- Analyst forecasts and price targets: paid.
- Quarterly figures: a later step that would make the inputs fresher.
- The older `rich` / `fair` / `cheap` flag in `workers/fundamentals_worker/valuation_engine.py` uses words this page rules out. Whether to retire or reword it is a separate decision.
