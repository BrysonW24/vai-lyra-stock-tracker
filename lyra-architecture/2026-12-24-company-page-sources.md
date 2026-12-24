# What a stock page can say from free sources - measure

Status: measure only. Nothing is built. Read 24 December 2026 against main v0.736.4, for the 99 names in that day's scan, from Wikidata, Wikipedia, published terms pages and main's own code.

**Two limits on this page.** No request went to the SEC for it, so every SEC count below says "run needed": the hand-started job `company-facts-measure.yml` prints them. And the database could not be read from the lane, so "stored" means "the code stores it", not a row count.

## The short answer

1. **Most of the page can be built for US names from what main already reads**, with three small additions: keep the officer's name and title from insider filings, keep quarters as well as years from the company-facts read, and keep the industry code.
2. **Four things have no honest free source**: analysts' forecasts, sales by part of the business, company buybacks, and deal or raising amounts as figures. The page should leave them out or link to the filing.
3. **News is the weakest part today.** Main matches headlines against 15 hard-coded company names, so most of the 99 never get a story.
4. **For ASX names almost nothing is both free and permitted.** Government contracts and head office are. Everything else comes only from Yahoo, unofficially, or not at all. The exact list is in the last section.

## Part 1: the five facts

| Fact | Free source | Covers, of 99 | Fresh | Spot check of ten | Main today |
| --- | --- | --- | --- | --- | --- |
| 1a. What it does, one sentence | See the four choices below | 91 (Wikidata), 79 read of 85 articles (Wikipedia) | Edited by volunteers | 10 of 10 true; 3 of 10 say almost nothing | Nothing stored. 26 of the 99 have a hand-written line in Lyra's themes |
| 1b. Sales by part of the business | **None that is practical.** SEC's company-facts file leaves out every figure split by segment; they sit only inside each annual report's own data file | 0 | - | - | Nothing |
| 2. Who runs it | Name and title: SEC insider filings (Forms 3 and 4). Photo and LinkedIn id: Wikidata, only when the names agree | Run needed. Wikidata alone: 67, at least 8 wrong | Run needed | Run prints ten to check | Not kept: the Form 4 reader drops the name and title |
| 3a. City and country | SEC submissions list (business address); Wikidata as a second source | Run needed. Wikidata: 91 | Company keeps it current with SEC | Wikidata: 9 of 10 a clean city, 1 a street address | Nothing stored |
| 3b. Exchange, industry, market value | Finnhub profile, already read weekly into `reference_stocks` | Not counted (no database read) | Weekly | Not checked | Stored |
| 3c. "3rd largest of 7 like companies" | See "like companies" below | Run needed | - | - | - |
| 4. Sales and profit by year | SEC company facts | Run needed | Within days of each annual report | - | Read live and cached, **one year only**, for the 63 names in the bundled list |
| 5. The year's move against the S&P 500 | `stock_candles` (kept 380 days) against daily S&P 500 closes in `world_sessions` | All 99 for the stock side | Half-hourly and daily | Not checked | Both stored. Whether `world_sessions` already holds a full year was not checked |

**The one sentence: five choices**

| Choice | Cost | Risk |
| --- | --- | --- |
| Wikidata description | One request a week for all names. No credit needed (public domain) | 29 of 91 are three words or fewer ("American company"). Too thin to use alone |
| First lines of the Wikipedia article | One request a name a week; Wikipedia limited my reads at about one a second. Needs a credit and a link (CC BY-SA) | Best wording of the four. Anyone can edit it; opening lines are long (some over 400 characters) and need a clean cut at a sentence end |
| The filing's own industry words | Free with the SEC read | "Semiconductors and related devices": a label, not a sentence |
| A sentence written once by the free model from the annual report, then kept | One model call a name, re-done when a new annual report lands. Uses the guard that filing summaries already use | A model can be wrong. Must be checked against the passage, as filing summaries are, and shown with its source |
| A sentence typed by hand with a link to the company's own page | A person's time for every name, and again when a company changes | Exists for 12 companies in unpushed work (`src/lib/company-purpose.ts` on the local branch `codex/phase5-comms`, dated 22 December 2026): 7 of the 99 scanned names and 5 ASX names. No sentence has been checked against its page, and it is not on main. Good as a check on the other choices, too slow as the source for 99 or 700 |

Recommendation: the model-written sentence from the company's own annual report, checked and kept, with the Wikipedia opening as the fallback where there is no annual report.

**"Like companies"**

| Basis | Covers | Honest? |
| --- | --- | --- |
| SEC industry code (4 digits) | Run needed. Read today into a worker's disk cache only, never stored | The most defensible: it is the company's own registration. Groups can be tiny or odd (Amazon is filed as retail). The fair-value page (#1550) proposes the same code with a floor of five peers, so use one rule for both |
| Finnhub industry in `reference_stocks` | Stored for US names | Usable, broader groups, one provider's opinion |
| Lyra's own themes | 26 of 99 | Not for this: three quarters of the scan has no theme |

**Fact 4 and the fair-value work (#1550): one read serves both.** Both need the same file from the same reader (`src/lib/sec/read.ts`, `parse.ts`). Today the parser keeps one fiscal year and no earnings per share. Widen that one parser to keep several years and the newest quarters; do not add a second reader.

## Part 2: the six added items

| Item | Free source | Covers | Fresh | Main today | Gap |
| --- | --- | --- | --- | --- | --- |
| 1. Latest quarter against a year earlier: sales, profit, earnings per share | SEC company facts | Run needed | With each quarterly report | A quarterly sales parser exists for back-tests only (`emerging_winner/edgar_source.py`). No table holds quarters | Keep quarters in the one parser |
| 1. Next results date | Finnhub earnings calendar, 30 days ahead | US names | Nightly | Stored in `company_events`, shown on the ticker's More page | None. A date further than 30 days out is not known |
| 1. Analysts' forecasts | **None usable.** Finnhub and Alpha Vantage return some estimates on free keys, but both license personal use only and Finnhub bars showing data or anything derived from it to others without written approval. Yahoo's terms bar automated reading | - | - | Nothing, and nothing searches for it | Lyra says what was reported, never "beat" or "missed" |
| 2. Insiders | SEC Forms 3 and 4 | Run needed | Two business days after a trade | Two reads. `insider_buys`: purchases only, one row a filing, SEC's number and a role bucket. The ticker page: buys and sells, six filings in 90 days, no person | Name and title are dropped by both. See "Keeping the name and title" |
| 2. Big investors | SEC 13F | 8 hand-picked managers, top 15 holdings each | Up to 45 days after a quarter | Stored in `investor_filings` | It answers "what did these eight do", not "who owns this stock". All-holder data is not free in usable form |
| 2. Buybacks | **None structured.** The amounts are in the text of quarterly reports | - | - | Nothing | Leave out, or link the report |
| 3. US government awards | USAspending, official, free, no key | Today: the 30 small names in themes, plus the week's 25 largest awards | Daily; defence runs about 90 days late | Stored in `gov_awards`. Matched by exact company name with one blocked namesake. **No hand-typed register** | See "Matching a company to awards" |
| 3. Other major contracts | SEC 8-K, item 1.01 | Run needed (names with each item code) | Four business days | The item code is turned into words on /filings; up to 12 new filings a night are summarised by the free model, checked line by line. No amounts as figures | The contract value sits in the text or an exhibit the summary does not read |
| 4. Acquisitions and raisings | SEC 8-K items 2.01, 2.03, 3.02; offering forms (S-1, S-3, 424B) | Run needed | Days | Items 2.01 and 2.03 show as words; 3.02 shows as a bare code; 424B is not read. 31 typed events in themes | Say "filed an offering document on this date" with the link. No free source gives the amount as a figure |
| 5. News per stock | Finnhub company news, asked per ticker | In practice **15 names** | Four runs a day, kept 10 days | The ticker Finnhub was asked about is ignored; each story is text-matched against 15 hard-coded names and dropped if it matches none | The largest fix on this page: trust the ticker asked for, and keep the name check as a guard against a wrong story, not as the gate |
| 6. Dividends | Yahoo, through yfinance | Active names; added and ASX holdings read live | Nightly | Stored: ex-date and amount, three years. No pay date, no next date | A declared next date is not in the stored read; the live read looks 120 days ahead |

**What a news story can honestly carry.** Main keeps a headline, a summary, a source label, a link and the publish time. The stock page wants more: the original publisher, its parent, the canonical link, when the thing happened as distinct from when it was published, and when Lyra fetched it.

- **Does the provider send them? Not shown, and probably not.** The repo holds no recorded reply from the news provider; the tests build their own small samples. The worker reads five fields. Finnhub's published reply for company news lists a category, a time, a headline, an id, an image link, the related ticker, a source label, a summary and a link, and none of the four wanted fields. That is from its documentation, not from a recorded reply.
- **To settle it without a build:** have one news run log the set of field names it received, names only, and read the log.
- **What can be kept regardless:** the time Lyra fetched the story (main already has it as the row's own time) and the related ticker the provider sends, which the worker ignores today.
- **Cost if the fields did exist:** about 150 bytes a story in the spare `payload` column. `news_items` is pruned at 10 days and holds about 2,560 stories in 2.4 MiB, so roughly 0.4 MiB more at today's volume (150 bytes on 2,560 stories).
- An event time cannot come from this provider. For filings it can: the filing's own date is exact, which is a reason to put filings, not headlines, on the chart.

**Matching a company to awards without a typed register.** Award records carry the recipient's government id and its parent's name and id. No free public list maps a ticker or SEC number to that id. So the only free automatic route is the one main uses: match the parent name once, then keep the parent's id and use the id from then on. What goes wrong: one company has many records ("Lockheed Martin" returns 272), spellings vary, and similar names collide. A match on an exact cleaned name, with a short list of blocked namesakes, is the honest floor; anything looser should not ship.

**Keeping the name and title on insider filings (not written; migration numbers are Lyra-comms')**

- **This reverses a choice made on purpose.** The table's own note says the buyer is kept as SEC's number, not a name. The names are public officers in public filings, so it is allowed, but it is a decision to make, not a tidy-up. Codex's unpushed insider reader does not keep the name or title either, so it is new on both sides.
- Columns on `insider_buys`: owner's name and officer title, both as filed. About 60 bytes a row more.
- To show insiders "by name, role, shares, dollars and date" Lyra must also keep sales, which `insider_buys` drops today. **Sales must not go into `insider_buys` as it is.** It has no column that says bought or sold, `workers/crossover` counts every row in it as a buyer, and it holds one row a filing, where one filing can report a purchase and a sale. So sales need either a table of their own, or a bought-or-sold column with `workers/crossover` filtered to purchases first, in that order.
- **Size, and why it needs a keep rule.** Large technology companies' insiders mostly sell, so rows would go from a few hundred a year to roughly 30 to 60 a company a year: about 3,000 to 6,000 rows, 1 to 2 MB a year at 99 names (not measured; the run's count of insider filings in two years will firm it). `insider_buys` has a 2 MB budget and nothing trims it, so trades kept one row each pass that budget within two years at 99 names, and at 700 names they add 7 to 14 MB a year. Whatever holds sales needs a rule for how long a row is kept, written with the table.
- **What is being built instead** (branch `claude/company-facts`, migration 129, not applied): a new `company_facts` table that holds, for each company, twelve monthly totals by role, bought and sold, and the newest trade of each kind, rewritten in place each week. No person is kept, and `insider_buys` is not touched. It cannot grow with time. Measured on a throwaway database with 500 US and 200 ASX names after 13 weekly rewrites: 1.74 MB with busy insiders, and 2.27 MB if every role at every company both bought and sold in every month.
- A backfill: one hand-started run with the lookback set to 400 days (the worker already takes `INSIDER_BUYS_LOOKBACK_DAYS` up to 400).
- The chief executive for the card comes from the same parse: the newest filing whose title names the chief executive.

## Storage and the weekly read

| What | Rows | Size |
| --- | --- | --- |
| Company card: sentence, city, country, industry code, chief executive, photo file name and credit, LinkedIn id, sources and dates | one a company | about 1 kB, so 0.1 MB at 99 and 0.7 MB at 700 |
| Years and quarters of sales, profit, earnings per share | none new | already in the shared cache, about 1.5 kB a stock |
| Insider names and sales, one row a trade | see above | 1 to 2 MB a year at 99 names, 7 to 14 MB a year at 700; over `insider_buys`' 2 MB budget within two years, so it needs a keep rule |
| Insider totals by month and role, in `company_facts` | one a company | 1.74 MB at 700 names, measured; 2.27 MB at the most |

Weekly read for 99 names: about 200 SEC requests (two a name, under a minute at SEC's limit), one Wikidata request, up to 99 Wikipedia requests at one a second. Row security must be on from the table's first migration, and a card whose read is older than a set age (say 35 days) shows nothing.

**The photo.** Loading it straight from Wikimedia would send each reader's address there, so it goes through Lyra's own image route: Lyra fetches the thumbnail once, serves it from its own address and caches it. Cost: about 100 small images, under 5 MB of cache and a few hundred fetches a week. On Vercel's free plan each distinct image counts against a monthly allowance of image transformations, which 100 to 700 portraits sit well inside; the exact allowance was not checked for this page.

## ASX names: what is free, item by item

This is the list the paid Australian data decision rests on. "Permitted" means the source's own terms allow an app to read it.

| Item | Official, free and permitted | Unofficial only | Nothing free |
| --- | --- | --- | --- |
| What it does | Wikidata, Wikipedia (coverage of ASX names not measured) | | |
| Sales by part of the business | | | Nothing |
| Who runs it | | Wikidata, with the stale-name problem and no second source to check against | No official free source. ASIC extracts are paid |
| Head office | GLEIF, the global company-id register: free, public domain, no key | | |
| Exchange, industry group | | The ASX's own company file has name, code and industry group, **but the ASX site terms (updated 25 May 2026) ban any automated reading** | |
| Market value, like companies | | Yahoo | |
| Sales and profit by year | | Yahoo | No official structured source; results are PDFs |
| Latest results | | Yahoo | |
| Next results date | | Yahoo; the ASX publishes a yearly PDF | |
| Analysts' forecasts | | | Nothing |
| Directors' trades, large holders | | | Nothing confirmed. Notices are PDFs on the ASX site |
| Buybacks | | | Nothing |
| Government contracts | **AusTender**, official, free, no key, each supplier with its business number | | Contracts won by a subsidiary carry the subsidiary's number and are missed |
| Other contracts, deals, raisings | | | Nothing. The ASX's announcement feed is a paid subscription |
| News | | Yahoo | Finnhub's company news is North America only |
| Dividends | | Yahoo (no franking) | |
| Year's move against the ASX 200 | | Yahoo prices, which main already uses | |

So for ASX names, free and permitted gives: a description, a head office, and government contracts. A price, a score, dividends and basic results exist only through Yahoo, whose terms bar automated reading (the same footing as every price Lyra shows today). Who runs it, directors' trades, large holders, announcements, deals and news per stock need paid Australian data.

**The ASX's company file: the code can read it, and it is off.** Main's weekly reference job can read the ASX's company file by program (`ASX_FILE` in `workers/reference_stocks/main.py`), but only when the repository variable `REFERENCE_STOCKS_ASX_FILE` is `1`. That switch stays off until the founder confirms the ASX's terms allow it, and Lyra-data read the last weekly run (20 December): it was blank, so the file was not read. This measure read the file once by hand. The ASX terms ban reading it by program without written consent, so before the switch is ever turned on: either ask the ASX, or take the list from the paid directory the app already supports.

## What could not be confirmed

- Every SEC count: run needed. The run also counts names with five or more and eight or more recent quarters, and industry codes with three or more usable companies; its quarter count takes the latest filing for each quarter, so it is an upper bound on quarters that pass a stricter first-original-filing rule.
- Row counts in the database: not readable from the lane.
- Spot checks here used Wikidata and Wikipedia against each other and against general knowledge, not each company's own site.
- Finnhub's free coverage of ASX insider trades and its by-ticker US awards feed: listed as not premium, not tested, and bound by its ban on showing data to others.
- Vercel's image allowance, and the ASIC and ABN Lookup pages (their sites refused the reads).
