# How Lyra reads the markets

The method behind Lyra's market charts, written for the founder to read and check. Draft 1, 18 December 2026, by Lyra-data. Every rule below is written before its code; the code follows this page, and when they disagree, this page is fixed first and the code second.

## 1. What this is, and what it is not

This layer is a check, not a trigger. It looks across the world's markets every evening and says, in counts and plain facts, where things are getting stronger, where they are getting weaker, and where a trend is starting to turn. Use it the way Stanley Druckenmiller says he uses his charts: an idea starts somewhere else (the economy, money and credit, a company), and the charts either confirm it or veto it. A turn on a chart is an early flag to look harder, never a reason on its own to buy or sell anything. Lyra never says "buy", "sell", "will" or names a target. Where the record shows a fact has told us nothing in the past, Lyra says "no better than usual", and most days that is the honest answer.

## 2. Where the idea comes from

Druckenmiller's own words are the source: his 2009 interview, checked by Lyra-comms against the published text. What he said, and what he did not:

| Point | Source |
| --- | --- |
| He looks at 272 charts each night, covering every stock market group, commodities, currency crosses and fixed income markets around the world | His 2009 interview. He never published the list, and he does not say whether 272 counts markets or views. |
| Each chart is read daily, weekly and monthly. Daily speaks to roughly the next 8 to 20 days, weekly to the next 8 to 20 weeks, monthly to the next 8 to 20 months | His 2009 interview |
| His system looked at the second derivative: how fast the rate of change itself is changing. He says it often turns a year or a year and a half before the fundamentals do | His 2009 interview |
| Most of his ideas (he says 75 to 80%) start from fundamentals and liquidity, central banks adding or draining money; the chart then checks the idea | His 2009 interview; later talks |
| He will not invest on a chart alone, and almost never against one. He calls breaking his chart rule "1 in 100" | His 2009 interview |
| He sells when a position stops acting well relative to the news | His 2009 interview |
| He calls the inside of the stock market the best economic predictor he knows, pointing at groups like trucking, retailers and homebuilders | Economic Club of New York, 2018 and 2019 (reported wording varies) |
| Relative-strength scanning, correlation breaks, "monthly for the regime, daily for the entry", breadth of participation as his own measure, and "no retail patterns" | Other writers' readings of him, not his words. Lyra uses some of these ideas below, and labels them as ours. |

So the count of 272 is not a target. Lyra judges its set by whether it covers his four buckets (stock groups, commodities, currency crosses, bonds around the world), plus money and liquidity, which is where he says his ideas start.

## 3. What runs, and when

| Step | When (Sydney time) | What it does |
| --- | --- | --- |
| Daily compile | 8:10am Tuesday to Saturday (21:10 UTC Monday to Friday), after the US close | Fetches ten years of closes for every chart, works out each chart's facts for the latest finished session, stores one row per chart and one summary for the day, and deletes rows older than its own horizons (35 days for rows, 400 days for summaries) |
| Settle check | Inside the daily compile | Re-reads the previous session's close for every chart and counts how many differ from the close stored yesterday. The count is printed in the run's output. If it is ever above zero for a market close (not a revised Treasury or Reserve Bank figure), the 5-minute wait after the close moves to 30 minutes, as the world board already uses |
| Daily read | After the compile, only once switched on | One short read written by an open model from the summary only, checked by code (section 16) |
| Weekly compile | Inside the Saturday run (Friday's US close) | Compares this Friday's summary with last Friday's and builds the weekly note (section 11) |

The daily read and the weekly note stay switched off (repository variable `ENABLE_INDICATOR_READ`) until every domain in section 12 meets its coverage standard. The compile runs and stores regardless, so the record builds up while coverage widens.

## 4. The facts for each chart (built: PR #1274 and #1276)

Every fact is computed from daily closes, the price at the end of each session. Changes are in percent, except for charts measured in points (yields, curves, spreads, rates, breadth), where they are the difference in points.

| Fact | Plain meaning |
| --- | --- |
| Trend, per frame | Daily, weekly and monthly. Up when the close is above its average and that average is higher than it was a little while ago (daily: 20-session average against 5 sessions ago; weekly: 10-week average against 3 weeks ago; monthly: 10-month average against 2 months ago). Down is the mirror. Anything else is flat. The running week or month counts, so a weekly or monthly trend can change before the period ends |
| Against the 50 and 200 day averages | Above or below, how far, and whether today's close crossed it |
| From the high | How far below the highest close of the last 252 sessions (about a year) |
| New 52-week high or low | Today's close is the highest or lowest of the last 252 sessions |
| Momentum turning | The daily MACD histogram (12, 26, 9) below zero and rising for two sessions (turning up), or the mirror (turning down) |
| 20-session change | How far it moved over the last 20 sessions |
| Divergence | For charts that usually move together or against each other: their one-year correlation of 5-session moves, and whether both made a large 20-session move (one standard deviation or more) against that relationship |
| Changes today | The day's events: a trend turned up or down, an average was crossed, a new high or low, momentum began turning |
| Record | For each change: of the past times this change fired on this chart in ten years, how often the close 20 sessions later was on its side (higher for an up change, lower for a down change). That is all "right" means: the sign of the close 20 sessions later. It does not mean the move was large, lasted, or could have been traded |
| Confirmed by | The chart's usual partners (its pair, and any chart naming it as theirs) whose weekly trend points the way their correlation says it should |

The record is quoted only with 30 or more past cases and a gap from the usual rate of at least two standard errors. Otherwise it reads "no better than usual" (or "too few cases"). Cases closer than 20 sessions to the previous case are skipped, so one long move is not counted many times.

## 5. Speed and change of speed (the second derivative)

This is the measure Druckenmiller describes, written out so anyone can check it. It sits beside the trend and average facts; it does not replace them.

**Speed** is how far the chart moved over a fixed window, per frame:

| Frame | Speed is the change over | Change of speed compares today's speed with | Speaks to (his windows) |
| --- | --- | --- | --- |
| Daily | 20 sessions (about a month) | its value 5 sessions ago (a week) | the next 8 to 20 sessions |
| Weekly | 13 weeks (a quarter) | its value 4 weeks ago (a month) | the next 8 to 20 weeks |
| Monthly | 12 months (a year) | its value 3 months ago (a quarter) | the next 8 to 20 months |

**Change of speed** is today's speed minus the speed one step ago. It counts as rising or falling only when it is at least a quarter of its own usual size (the standard deviation of that chart's change of speed: over 3 years for daily, 5 years for weekly, all 10 years for monthly). Smaller than that, it is steady. This keeps a chart from flipping between states on noise.

Each chart, in each frame, is then in one of six momentum states:

| Speed | Change of speed | Momentum state |
| --- | --- | --- |
| Positive | Rising | Rising, faster |
| Positive | Steady | Rising, steady |
| Positive | Falling | Rising, slowing |
| Negative | Falling | Falling, faster |
| Negative | Steady | Falling, steady |
| Negative | Rising | Falling, slowing |

**A speed turn** is the change of speed switching sides: from falling to rising (turned up) or from rising to falling (turned down), counted on the first period it clears the quarter-size line after last clearing it on the other side. Steady periods in between do not reset it. A speed turn is the early flag: a chart still rising but slowing has a speed that turned down before its price has.

The monthly speed turn is reported on its own as the slow, structural flag. The daily and weekly turns are the faster ones. Whether any of them has told us anything in the past is tested before the read leans on them (section 10).

## 6. Health stages for each chart

Each chart gets one of six stages each day, from three facts: which side of its 200-day average it is on, which side of its 50-day average, and its weekly trend and weekly change of speed. The rules are applied in this order, top to bottom, and the first that fits wins:

| Stage | Above the 200-day? | Rule |
| --- | --- | --- |
| 6. Healthy | Above | Weekly trend up, above the 50-day, and weekly change of speed not falling |
| 5. Losing momentum | Above | Weekly trend up or flat, above the 50-day, but weekly change of speed falling: still rising, slowing down |
| 4. Weakening | Above | Anything else above the 200-day: below the 50-day, or the weekly trend has turned down |
| 1. Broken | Below | Weekly trend down, below the 50-day, and weekly change of speed not rising |
| 2. Improving | Below | Weekly trend down or flat, below the 50-day, but weekly change of speed rising: still falling, the fall is slowing |
| 3. Repairing | Below | Anything else below the 200-day: back above the 50-day, or the weekly trend has turned up |

The usual path down is healthy, losing momentum, weakening, broken. The usual path back is broken, improving, repairing, healthy. The numbers give the order: a move to a lower number is a step down, a move to a higher number is a step up.

**A stage move is the early-warning event.** To stop a chart sitting on its 50-day average from flipping every day, a move counts only once the new stage has held for a full week (5 sessions in a row); the event is dated the fifth session. Measured on ten years of six charts (S&P 500, ASX 200, gold, copper, AUD/USD, long Treasuries), the raw stage changed 34 to 42 times a year; held for 3 sessions, 14 to 18 times; held for 5, 8 to 12 times, about once every five or six weeks per chart. The stages are built on weekly facts, so a week's hold fits them and costs two days against a 3-session hold. "Losing momentum" and "improving" are the earliest warnings, because they come from the change of speed, before the price trend changes.

On the same six charts the share of days in each stage was: healthy 20 to 42%, losing momentum 6 to 19%, weakening 11 to 24%, repairing 7 to 21%, improving 2 to 9%, broken 11 to 34%. "Improving" is the rarest, because it needs a chart below both averages, still trending down, with its fall clearly slowing.

A stage describes the chart's own direction. For charts where rising does not mean strength (a yield, the VIX), the roll-ups turn them round first (section 7), so "healthy" in a roll-up always means stronger for that group.

## 7. Which way is "up" for each group

Some classes mix charts that point opposite ways: a rising yield is a falling bond price; a rising VIX means more fear. Before counting, every chart is placed in one group, and each group states what up means. Charts marked "turned round" are flipped (the series is multiplied by minus one for points, or inverted for prices) before the group's counts. Charts in groups marked "named only" have no health side; they are listed by name with their own facts and never counted into a health line.

| Class | Group | Up means | Charts (today's ids) |
| --- | --- | --- | --- |
| Shares | US share groups | Prices rising | EQ15 to EQ30 (sector funds and industry groups) |
| Shares | World share markets | Prices rising | EQ01 to EQ14 |
| Commodities | Energy | Prices rising | CM01 to CM04 |
| Commodities | Precious metals | Prices rising | CM05 to CM07 |
| Commodities | Industrial metals | Prices rising | CM08 to CM11 |
| Commodities | Farm goods | Prices rising | CM12 to CM18 |
| Currencies | US dollar | US dollar stronger | FX02, FX05, FX06, FX07, FX08, FX12 as they are; FX01, FX03, FX04, FX09 turned round |
| Currencies | Bitcoin | Price rising | FX13, named only |
| Bonds and rates | US Treasury prices | Bond prices rising (yields falling) | BD02 to BD05 and BD08 turned round; BD10 as it is |
| Bonds and rates | Credit | Prices rising | BD11 to BD13 |
| Bonds and rates | Curve and inflation expectations | Named only | BD06, BD07 (up means steepening), BD09 (up means higher expected inflation) |
| Bonds and rates | Short rates | Named only | BD01 |
| Volatility and internals | Calm | Volatility falling | VI01, VI03, VI04 turned round; VI02 as it is (rising means calmer) |
| Volatility and internals | Breadth | More of the market taking part | VI05 to VI08 |
| Australia | ASX shares and sectors | Prices rising | AU01 to AU14 |
| Australia | Australian bond prices | Bond prices rising (yields falling) | AU15, AU16 turned round |
| Australia | Australian dollar | Australian dollar stronger | FX01, FX10, FX11, AU18 |
| Australia | Cash rate | Named only | AU17 |

AUD/USD sits in two groups, turned round in one. That is deliberate: it is a US dollar chart and an Australian dollar chart at once. The class line for currencies uses the US dollar group; the Australian dollar group is read under Australia. The 60 ETFs are read as their own two groups (US and ASX funds) and are left out of the class lines, because most of them repeat a market already counted.

The new domains (section 12) add their own groups, each with its "up means" written the same way before any code reads it.

## 8. Roll-ups: from 100 charts to a picture

Everything here is a count or a rank with its definition stated. There is no composite score and no weights.

### 8.1 The health line for each group

For each group, from its current charts, all turned the right way round:

- Charts, and how many are current.
- Share in a rising weekly trend, and share in a rising monthly trend.
- Share above the 200-day average.
- New 52-week highs against new lows, over the last 5 sessions.
- How many charts are in each of the six stages.
- Each share as it is today, 5 sessions ago and 20 sessions ago, and the change.

A group is **strengthening** over 20 sessions when at least two of its three shares (weekly trend, monthly trend, above the 200-day) rose by 10 points or more and none fell by 10 or more. **Weakening** is the mirror. Anything else is little changed. The same rule over 5 sessions gives "this week".

### 8.2 The classes side by side

All groups with a health side in one table, same measures, same order. A group is named "strongest" or "weakest of the N" on one measure at a time (for example, "weakest of the six on share above the 200-day"), never on a blend. **Rotation this week**: a group whose share in a rising weekly trend rose by 20 points or more over 5 sessions while another group's fell by 20 points or more. Both are named.

### 8.3 Strongest and weakest charts in each group

Charts in a group ordered by stage (6 at the top), and within a stage by their 60-session strength (section 8.5). The top three and bottom three are listed.

### 8.4 Participation: is a move wide or narrow?

Where a group has a headline chart, Lyra counts how many of its members moved the same way over 20 sessions as the headline did. A move is **narrow** when the headline moved and fewer than half its members did.

| Headline | Members |
| --- | --- |
| S&P 500 (EQ01) | the 11 US sector funds (EQ15 to EQ25) |
| ASX 200 (AU01) | the 11 ASX sectors (AU04 to AU14) |
| A world index fund (proposed in section 12) | the world share markets |
| A broad commodity fund (proposed in section 12) | the 18 commodities |

### 8.5 Relative strength across everything

Each chart's 20-session and 60-session change, divided by that chart's own usual size of a 20-session or 60-session move (the standard deviation over 3 years). A 2 means a move twice its usual size. This puts a yield, a currency and a share index on one scale. All current charts are ranked on the 60-session figure, turned the right way round, and the note lists:

- the ten leaders and ten laggards;
- the five biggest risers and five biggest fallers in rank over the week.

### 8.6 The inside of the market: cyclical against defensive

Druckenmiller points at the groups that move first with the economy. Lyra builds one line for each cyclical group against a defensive basket and gives each line the same facts, speed and stage as any chart.

| | US | Australia |
| --- | --- | --- |
| Cyclical groups | Transports (EQ29), homebuilders (EQ30), consumer discretionary (EQ20), materials (EQ23), industrials (EQ19), regional banks (EQ27), retail (proposed, section 12) | Materials (AU05), energy (AU06), industrials (AU08), consumer discretionary (AU09), financials (AU04) |
| Defensive basket | Staples (EQ21), utilities (EQ22), health care (EQ18) | Staples (AU10), health care (AU07), utilities (AU13) |

The defensive basket is the three defensive groups' average daily change, chained into one line (each group counts equally; this is the only averaging in the method, and it is stated here). Each cyclical line is the cyclical group divided by that basket: rising means the cyclical group is doing better than the defensives.

One count per country: how many of the cyclical lines have a rising weekly change of speed (improving) against how many have a falling one (deteriorating). Chemicals is not covered: see section 12.

### 8.7 Story checks: do the markets agree?

A short fixed list of named stories. Each is a set of markets that should move a stated way if the story is playing out. For each, Lyra counts on the weekly trend: how many agree, how many go against, and how many are not moving. The output is "4 of 5 agree, 1 against: high yield credit", with every member listed. No weights, no score. A story's count is a description; no record is quoted for it until it has been tested (section 10).

| Story | Members, and the way each should move |
| --- | --- |
| Growth picking up | Copper up; US 10 year yield up; US cyclical lines mostly rising (more than half in a rising weekly trend); Russell 2000 up; Australian dollar up |
| Risk coming off | US dollar index up; long Treasuries ETF up; US cyclical lines mostly falling; VIX up; high yield credit down; gold up |
| Australia | Australian dollar up; iron ore up; copper up; ASX 200 up; Australian 10 year yield up |
| Inflation pressure | WTI crude up; US 10 year breakeven up; gold up; US 10 year yield up |
| China and emerging markets | US dollar against the yuan down; Hang Seng up; Shanghai Composite up; copper up; emerging market bonds up; emerging markets ETF up |
| Money getting easier | Fed balance sheet up; US 10 year real yield down; US dollar index down; gold up; high yield credit up (needs the liquidity domain, section 12) |

### 8.8 Do the frames agree?

For each chart: the daily, weekly and monthly trends all up, all down, or mixed. The count of charts where all three agree, per group. The monthly speed turn is listed separately as the slow flag (section 5). Lyra does not claim that agreement or a monthly turn means anything until the test in section 10 says so.

## 9. What sits around a warning

For each early warning, Lyra looks up, by fixed rules, what agrees and what does not. The output is two lists, "confirmed by" and "not confirmed by", never a story.

| Look-up | Confirms when | Status |
| --- | --- | --- |
| Its own group | More than half of the rest of the group points the same way on the weekly trend (turned the right way round) | To build |
| Its usual partners | A partner's weekly trend points the way their one-year correlation says, the correlation is 0.3 or more either way, and the pair is not diverging | Built (#1276) |
| Related markets in other classes | Each chart may list `related` charts in the registry, each with the way it should move (for example the Australian dollar with copper, iron ore and ASX materials, all the same way; US yields with US banks and regional banks; the US dollar with gold, copper and emerging market bonds, the opposite way). A related chart confirms by the partner rule, and only if this year's correlation has the stated sign; if not, it is listed as "link not holding this year" | To build |
| Economy | A pointer to the matching Economy tile (inflation, wages, jobs, growth, the dollar) and its next release date. Not used to confirm: the Economy figures are read live by the app and are not stored, so the job cannot see their direction. Storing them (a few hundred rows a year) would let them confirm | Pointer to build; confirmation needs storage |
| Coming dates | Calendar dates in the next 10 sessions for the chart's area (FOMC for US yields and the US dollar; RBA decisions and minutes for Australian rates and the Australian dollar; inflation, jobs and growth releases), from `market_calendar_events`. Listed beside the warning, never counted as confirmation | To build |
| Headlines | A count of stored headlines over the last 5 days that match the chart's keywords (a `keywords` list in the registry). Listed only, never counted as confirmation | To build; see below |

**Price against news** (how a market reacts to its news, Druckenmiller's sign that a position has stopped acting well) is a later measure. It needs dated headlines tagged to each chart, and the chart's move on those days, over at least a year to have any record. Lyra's stored headlines start on 3 December 2026 and are tagged to share tickers, not to market charts. It is not built in this pass.

## 10. The track record, and how much of it is luck

### 10.1 The rule (unchanged)

A record is quoted only with 30 or more past cases and a gap of two standard errors or more from the usual rate. Otherwise it is "no better than usual" or "too few cases". This holds for every new fact in this method.

### 10.2 Testing his windows on ten years

Before the read leans on any frame, Lyra tests it. For each event and frame:

- A case is a period where the event fired, not within 20 periods of the previous case on the same chart.
- It counts as **right** when the average close over the 8th to the 20th period after it is on the event's side of the close on the day it fired (higher for an up event, lower for a down event). That is his "8 to 20" window as a single test.
- The usual rate is the same measure over every period of the chart's history.
- Cases are pooled across a group. Cases on the same period in the same group count as one, scored right when more than half of them were right (ties are dropped), because charts in one group move together and are not independent.

Events tested: each stage move (by the stage moved into), each speed turn in each frame, each trend turn in each frame, the three frames coming into agreement, and the monthly speed turn on its own. Each is tested for each group, daily against sessions, weekly against weeks, monthly against months. Ten years gives about 100 usable months per chart, so many monthly tests will come back "too few cases". The report says so rather than loosening the rule.

**An early probe, before any of this is built.** On ten years of six charts (S&P 500, ASX 200, gold, copper, AUD/USD, long Treasuries), stage moves held for a week were tested against the 8-to-20-session window. None beat the usual rate: the gaps ran from 1.6 standard errors below to 0.7 above, against a bar of 2. For example, the 136 moves into "healthy" were followed by a higher average close 58% of the time, exactly the usual rate for those charts. Stage moves on their own, on these charts, told us nothing about the next few weeks. That fits Druckenmiller's own rule (the chart checks an idea, it does not make one) and the finding on 11 December for the 100 charts. Expect the full test to read "no better than usual" for most rows; the stages are still worth having as a description of where each market stands, but the read must not imply they predict.

The same six charts, speed turns (section 5) against 8 to 20 of their own periods:

| Turn | Cases | Followed its way | Usual | Gap in standard errors |
| --- | --- | --- | --- | --- |
| Weekly speed turned down | 51 | 51% | 36% | +2.2 |
| Weekly speed turned up | 64 | 66% | 57% | +1.3 |
| Monthly speed turned down | 11 | 18% | 34% | too few cases |
| Monthly speed turned up | 8 | 50% | 57% | too few cases |

One result, the weekly turn down, clears two standard errors. It is not a finding yet: these probes ran 14 tests, and about 0.6 of them would clear that bar by chance; its cases were not yet de-duplicated by date across charts; and six charts is not a group. It is the first thing the full test should look at. The monthly turn, his slow structural flag, has too few cases on ten years of six charts to say anything; pooled over a full group it may reach 30.

The test runs inside the Saturday compile (the history is already in memory), and its table is stored in that week's summary. The read may only lean on a frame's facts where this table shows a pass; everywhere else it says "no better than usual".

### 10.3 How many results pass by luck

On 11 December, 55 changes fired across the 100 charts. With speed turns, stage moves and three frames on a wider set, the count of tests a day grows to several hundred (section 15 gives the figure once the wider set is fixed). At two standard errors, about one test in twenty passes by luck alone, so on a busy day several "better than usual" results are expected to be chance.

Two rules follow:

1. **The daily read never leads with a record**, and every record it quotes sits beside the day's count of tests and the number expected to pass by luck. The code's last line already says that about 1 in 20 passes by chance; it gains the day's two numbers ("of 55 changes tested today, about 3 would pass by chance") when this method is built.
2. **The weekly note leads only with records that clear a stricter bar**: one high enough that, across all the tests that week, fewer than one half is expected to pass by luck. In numbers: with T tests that week, a record must clear z standard errors, where z is the point the normal curve leaves 0.25/T in each tail. With 1,000 tests that is about 3.5 standard errors; with 2,000 it is about 3.7. The note prints T and the bar. This is the Bonferroni rule, chosen because it is simple to state and check, and errs on the side of saying nothing.

## 11. The weekly note

Built in the Saturday run, from this Friday's summary against last Friday's. In this order, always:

1. **Risk first: what deteriorated.** Groups that weakened this week (section 8.1), charts that stepped down a stage, by class, with counts.
2. **What improved.** The mirror.
3. **What rotated.** Section 8.2.
4. **Early warnings, at most three.** Picked by rule: records that clear the weekly bar first, then moves into "losing momentum" or "improving" on charts whose group is not already moving that way, then new 52-week extremes, then weekly trend turns; within a tier, the larger gap between the record's rate and the usual rate first. Each carries its "confirmed by" and "not confirmed by" lists and its record.
5. **Stories and the inside of the market.** Each story's count; the cyclical-against-defensive count for the US and Australia.
6. **Worth exploring this week: up to three topics**, picked by rule from the week's events. Each points at one place in the app: a lesson, an Economy tile or a chart.

| When this happened this week | The topic points at |
| --- | --- |
| Five or more charts moved into "losing momentum" or "improving" | Lesson: how-markets-fit-together / speed-and-change-of-speed |
| The US or Australian cyclical count changed side (more improving than deteriorating, or the reverse) | Lesson: how-markets-fit-together / inside-the-share-market |
| A story went from fewer than half agreeing to more than half, or back | Lesson: how-markets-fit-together / when-markets-agree |
| A liquidity group (section 12) changed stage | Lesson: how-markets-fit-together / liquidity |
| A record cleared the weekly bar | Lesson: how-markets-fit-together / the-track-record |
| A group weakened (section 8.1) | Lesson: how-markets-fit-together / risk-first |
| Australian bond prices or the Australian dollar changed stage | Economy tile: the dollar, or prices (inflation) |
| A chart stepped down two stages in one week | That chart |

Topics are taken in the table's order until three are chosen; one per row at most. Each topic is stored as `{id, kind: lesson | economy | chart, target, because}`, where `because` names the events that chose it. That shape is what the reader nudges (NUDGES.md, not built) can later pick from per reader, by matching a topic's lesson to the checklist lines that reader has not yet met.

The wording stays descriptive: where risk is rising, where strength is building, what would change the read ("a move back above the 200-day would put it back to repairing"), and what to look into. No "buy" or "sell", no targets, nothing about what will happen.

## 12. Coverage: what "strong" means for each domain

To be completed from the source research before this draft is sent.

## 13. Slow series: weekly and monthly figures

Some of the new domains (central bank balance sheets, money supply, futures positioning) publish weekly or monthly. These are kept on their own cadence:

- A slow series is stored on the date of the figure (the Wednesday of a Fed balance sheet week, the Tuesday a positioning report measures, the month a money supply figure covers), not the date the job ran.
- It is current when its newest figure is no older than its cadence allows: 9 days for weekly, 45 days for monthly (plus any published lag, written per series in the registry).
- Its facts use its own periods: speed over 13 weeks or 12 months, change of speed a month or a quarter back, the same stages with the 200-day and 50-day averages replaced by the 40-week and 10-week (weekly) or the 10-month and 3-month (monthly) averages.
- An event is reported only on the day a new figure lands, once.
- Its record looks 8 to 20 of its own periods ahead.
- Daily facts never wait for a slow series; the summary says how old each slow figure is.

## 14. Known limits, in plain words

- **Futures rolls.** Commodity futures charts follow the front contract. When it rolls to the next contract, the price can jump though nothing happened. Lyra holds any futures session that moved 4 standard deviations (against the last 60 sessions) as a possible roll and reports no changes that day. Two limits: a small roll that moves less than that is not caught; and the day after a held roll, the chart is compared against the held day at the shifted level, so a trend or average cross caused only by the roll can be announced a day late. Two fixes would close it: back-adjusting the history at each roll (needs the roll dates and the gap, which free data does not give reliably), or holding the chart's events until its 60-session window has moved past the roll. The second is free and can be built; the first is not available.
- **Closes only.** No intraday highs and lows. A 52-week high is the highest close.
- **Prices, not total return.** Funds that pay income (long Treasuries, credit funds) drop on each payout day, so their trends understate what a holder earned. Adjusted closes would fix it but rewrite past values after every payout.
- **The 5-minute wait after the close.** The world board waits 30 minutes. The settle check (section 3) tells us if 5 is too short.
- **Data terms.** Most market closes come from Yahoo's chart endpoint, paced at under three requests a second. That is a terms question the founder has been told about and can reverse. Every other source is used under its published terms (section 12).
- **Shorts.** See section 12: what free data can and cannot say about short selling.
- **Tests and luck.** Section 10.3.

## 15. Size and requests

To be completed with the coverage table: rows a day, steady storage, and requests a run for the widened set.

## 16. What the read may say

The daily read is written by an open model from the day's summary only, and code checks every sentence before it is kept (built: #1283):

- Every chart name, number and direction must be in the summary, in the role it has there.
- No forecast or advice words: will, expect, target, buy, sell, bullish, bearish, signal, score, risk-on, risk-off, and the like.
- Two to five sentences. The last line is written by code.
- Under 90 current charts, or when no model's draft passes, code writes "No read today" and why.
- Only open models, never a paid key.

The weekly note follows the same checks, plus the weekly bar in section 10.3.

## 17. What is built, and what is not

| Piece | State |
| --- | --- |
| Registry of 100 charts and 60 ETFs, pure facts, record rule | Merged (#1274) |
| Daily compile, store, prune, workflow, migration 120 | #1276, waiting for migration 120 to be read and applied |
| Daily read with the code guard | #1283, switched off until coverage is met |
| Speed and change of speed, stages, groups, roll-ups, participation, inside of the market, stories, frame agreement, related markets, the window test, the weekly compile | Not built. This page first |
| The wider registry for full coverage | Not built. Section 12 first |
| Price against news | Not built; needs chart-tagged headlines |
| A screen | After all of the above, mockup first with Lyra-ux-ui |
