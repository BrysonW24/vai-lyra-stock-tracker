# Fair-value estimate for US stocks (goal B5) - method

Status: method only, for the founder's yes. Nothing is built. Written 24 December 2026 against main v0.736.4.

**Proposal:** show three price ranges per stock, each from a different method, side by side with their inputs and dates. Never one number, never a blend, and nothing at all where the methods do not fit the company. No analyst forecasts are used, so every input is free.

## 1. The methods

| Range | How it is worked out | Why |
| --- | --- | --- |
| Against its own past | Price to sales, price to profit and price to free cash, each year-end for the last five years. The middle half of each ratio's history, times this year's figure per share. | Needs no other company and no forecast. Answers "what has the market usually paid for this business?" |
| Against similar companies | The same three ratios for companies in the same SEC industry code that Lyra covers. The middle half of the group, times this company's figures. At least five peers, or no range. | A company can be dear against its own past while the whole industry is. Shown with a table: this company beside the group's middle on the three ratios, sales growth and gross margin. |
| From its cash flow | Ten years of free cash discounted back, plus a long-run value, plus cash, less debt, divided by the share count. | The only method that does not lean on today's prices. It is also the most sensitive, which is why it gets a low case and a high case and nothing between is claimed. |

Cash-flow assumptions, fixed for every company and printed on screen:

- **Starting cash:** the average of the last three years of cash from operations, less spending on plant and equipment, less pay given in shares (a real cost that the cash figure hides).
- **Growth:** the company's own three-year sales growth, never an outside forecast. High case: that rate, capped at 15% a year. Low case: half of it, capped at 8%. Both fade in a straight line to 2.5% by year ten.
- **Discount rate:** 8% in the high case, 11% in the low case, the same for every company. No per-company risk figure: it would add a number nobody can check.
- **Long-run growth:** 2.5% a year after year ten.

Each range is shown on its own. The headline is one sentence saying where today's price sits: below, inside or above each range.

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
| Loss-makers | Lost money in the last year, or three-year average free cash is zero or less | RIVN, SNOW |
| Banks, insurers, property trusts | SEC industry codes 6000 to 6799: their cash and debt mean something different | JPM, BAC, BRK.B, O |
| Too little history | Fewer than five annual reports (three for the cash-flow range) | RDDT, ARM |
| Not US accounts in US dollars | The parser already returns nothing; no converted figures | ASML, TSM |
| Stale accounts | Latest year ended more than 550 days ago (the existing rule) | |
| Share count cannot be trusted | A split the figures cannot be put on one basis for, or share classes with no combined count | |
| Too few peers | Under five: no peer range; the other two can still show | |
| A result that is not believable | A range below a fifth or above five times today's price, or a high end more than four times the low end. Shown as nothing and logged as a likely data fault | |

## 4. How it is tested

Assumptions are fixed in this page before any run. A later change is dated here with its reason; they are never tuned until the answers look right.

1. **A named list of 40 companies, kept in the repo with saved copies of their filings.** About 28 must give ranges (AAPL, MSFT, GOOGL, KO, PG, JNJ, WMT, COST, CSCO, TXN, ADBE, HD, MCD, PEP and others across industries). About 12 must give nothing, each for a named reason from section 3.
2. **Five worked by hand.** Figures keyed from the annual report into a spreadsheet; the code must match to the cent.
3. **Rules that must always hold.** Low is under high. A higher discount rate never raises a value. Higher growth never lowers one. A split changes nothing (AAPL 2020, GOOGL 2022, NVDA 2024).
4. **Inputs cross-checked.** Price to sales and price to profit against Finnhub's free ratios where that key is set; any gap over 10% is listed.
5. **A look back, published whatever it shows.** For each of the last five year-ends, the ranges are worked out using only reports filed by that day. Lyra records where the price sat and how the stock did over the next year against the S&P 500. Forty companies over five years cannot prove the estimate works, and Track Record will say so.

## 5. The words on screen

Title: **Fair-value estimate**

> Lyra's estimate, worked out 24 Dec 2026 from the annual report filed 1 Nov 2026 and the close of 23 Dec.
> Against its own past five years: $150 to $210
> Against 8 similar companies: $140 to $230
> From its cash flow: $120 to $260
> Today's price, $183, is inside all three.

"How this was worked out" opens every input with its source and date, and the assumptions above.

Under it, always: "An estimate, not advice. Small changes in the assumptions move it a long way. A price below the range is not a reason to buy on its own: check the company's health and why it fell."

When nothing is shown: "No estimate for JPM. Banks' cash and debt do not fit these methods."

Lyra says below, inside or above the range. It does not say cheap, undervalued, bargain or overvalued. Ask Lyra may quote a range only with its date and the same sentence, under the existing guard.

## 6. Storage

No new database table in the first build. The estimate is worked out on the server and kept in the shared cache, the way company accounts are today: one key per stock, about 1.5 KB, so 500 stocks is under 1 MB of cache and no database rows. Own-past and cash-flow ranges are reworked when a new annual report arrives; peer ranges weekly. The test list and the look-back results are files in the repo.

If the founder later wants a range's history on screen, that is one small row per stock per annual report, about 500 rows a year, and it would need a migration number from Lyra-comms.

## Not in this proposal

- Australian companies: they need paid data, and wait on the founder.
- Analyst forecasts and price targets: paid.
- Quarterly figures: a later step that would make the inputs fresher.
- The older `rich` / `fair` / `cheap` flag in `workers/fundamentals_worker/valuation_engine.py` uses words this page rules out. Whether to retire or reword it is a separate decision.
