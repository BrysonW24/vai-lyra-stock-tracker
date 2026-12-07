# Market events detector - design (board row 24)

2026-12-07, lane A. Design only: no migration, no workflow, no code yet. Build order: after the
outcome backfill and the pruning job.

## What it does

It notices that something happened and writes one row about it. It sends nothing, recommends nothing
and never says why a price moved. Lyra-ai-harness decides who gets a "take a look" cue from these rows,
and Lyra-messaging delivers it.

The founder's example becomes three rows that point at each other: chip names fall in Asia, then in
Europe, then in the US ("day one"), and a further fall the next session is "day two".

## Event kinds, sources and thresholds

Sources are free and need no scraping. Prices are Yahoo daily bars, the same source the scanner and the
world board (`src/lib/world/instruments.ts`) already read.

All numbers below live in one file, `contracts/market-events.json`, so changing one is a one-line edit.
A move counts in either direction, measured close to close.

### 1. Overseas index move (and the US close)

| Instrument | Threshold | Days a year at that size |
|---|---|---|
| Nikkei 225 `^N225` | 3.0% | 18 |
| KOSPI `^KS11` | 5.0% | 24 |
| Taiex `^TWII` | 3.5% | 16 |
| STOXX Europe 600 `^STOXX` | 2.0% | 6 |
| DAX `^GDAXI` | 2.5% | 9 |
| S&P 500 `^GSPC` | 2.0% | 12 |
| Nasdaq 100 `^NDX` | 3.0% | 10 |

The counts are from two years of daily closes read on 7 December. Those two years were rough, so a calm
year will produce fewer.

### 2. Theme move (semiconductors first)

| Session | Measure | Names | Threshold | Days a year |
|---|---|---|---|---|
| Asia | median move | `2330.TW` `005930.KS` `000660.KS` `8035.T` `6857.T` | 4.0% | 41 |
| Europe | median move | `ASML.AS` `ASM.AS` `BESI.AS` `IFX.DE` `STMPA.PA` | 4.0% | 31 |
| US | index move | `^SOX` | 4.0% | 35 |

A median needs at least three names with a finished bar that day, otherwise no event.

Which companies an event touches comes from the existing theme map
(`src/lib/generated/theme-companies.json`): every company in the `semiconductors` theme or carrying a
`semi-` supply-chain node, plus scanner-universe names in a semiconductor industry. Nvidia and TSMC are
filed under `agi-infrastructure` in that map, so the node test is what catches them. Foreign listings
are matched to the US symbol a reader is likely to hold (`2330.TW` to `TSM`, `ASML.AS` to `ASML`) by a
short alias list in the same config file.

A second theme is added by adding its names and threshold to the config.

### 3. Big single-name move or drawdown

Only names someone holds or watches, plus the theme names above.

| Rule | Threshold | How often |
|---|---|---|
| One-day move | 8% | about 6 a year per large technology name |
| Drawdown from the 20-session high | 15%, once, on the day it is first crossed | about 5 a year per name |

The detector reads the list of symbols, never who holds them. A row names a symbol and no account.

### 4. Scheduled events

| Event | Source | Notice |
|---|---|---|
| US and Australian rate decisions | `macro_calendar.py` and `rba_schedule.py` (already seeded, with a runway test) | the day before |
| Earnings | Yahoo's company calendar (`yfinance`, no key). Answered for NVDA, TSM, Samsung and ASML on 7 December | the day before |
| US congressional hearings | Congress.gov committee-meeting API | second version, see below |

Earnings dates can move, so the row is updated, never duplicated, and carries the date it was last read.

**Hearings** need a free key from [api.congress.gov](https://api.congress.gov/sign-up/), which only the
founder should create. The API gives a meeting's title, date, status and committees, with a stated limit
of 5,000 requests an hour. It does not say which companies a hearing concerns, so matching would be on
words in the title (a company name, "semiconductor", "export control"). That will miss hearings and
should be shown as "a hearing mentions", never "a hearing about your shares". I have not called the API.

## The record

One table, `market_events`. Market facts only, readable by the app, written only by the worker.

| Column | Meaning |
|---|---|
| `kind` | `index_move`, `theme_move`, `name_move`, `drawdown`, `scheduled` |
| `subject` | the symbol, `theme:semiconductors:asia`, or a scheduled-event id |
| `session_date` | the trading date at the exchange, not the date the job ran |
| `direction` | `up`, `down` or empty for scheduled |
| `move_pct`, `threshold_pct` | the size and the line it crossed; `strength` is one divided by the other |
| `tickers`, `themes` | what it touches |
| `evidence` | each figure used: symbol, previous close, close, bar time; for a theme, every name and any missing |
| `thread_key` | for example `semiconductors:down` |
| `thread_day`, `previous_event_id` | "day two of the chip sell-off", and the row it follows |

Unique on (`kind`, `subject`, `session_date`), so a re-run changes nothing.

**Threads.** An event joins an open thread when the same `thread_key` had an event in the previous three
sessions. `thread_day` counts distinct dates, so Asia, Europe and the US falling on one date are all day
one. A quiet three sessions closes the thread. A move the other way starts its own.

An index event carries a theme only if that theme also moved in the same session and region. A falling
Nikkei on its own is not a chip story.

## Where it runs

A new workflow, `market-events.yml`, with its row in the `LOOPS.md` register.

| Run (UTC, weekdays) | Reads |
|---|---|
| 07:15 | Japan, Korea, Taiwan |
| 17:15 | Europe (after the later winter close) |
| 21:45 | US, then scheduled events for the next day |

A bar is used only after its exchange has closed. Yahoo shows a half-formed bar during the session (it
did for the Asian markets while I was reading them), so the config holds each exchange's close time and
the job ignores today's bar before then. GitHub often starts scheduled jobs late, which is fine here.

Cost: an estimated 2 to 3 job-minutes a run, about 200 a month. The repository is public, so they are
free.

**Holidays and failures. Nothing is invented.**

- No new bar for a market: no event, and the run records "no new session" for it.
- A fetch that fails: the run records the symbol as failed. If more than a quarter of the symbols fail,
  the run is red.
- A symbol whose bars are stale or whose name no longer matches: skipped by the existing
  `ticker_health.py` check and reported.
- A market not read is never described as flat. The consumer must be able to ask "was Korea read for
  this date?", so each run writes the markets it did and did not read to the run ledger.

## Retention

Roughly 200 index and chip events a year, plus single-name and scheduled rows: low thousands, a few
megabytes at most. The pruning job deletes rows with a `session_date` older than 90 days, in the same
nightly pass as the other tables. `previous_event_id` is `on delete set null`, so a long thread survives
losing its oldest link.

## What the harness should know before building cues

On these thresholds there is an index or chip event on about 85 days a year, one trading day in three,
and single-name events on top. The detector records all of them. Limiting how often one reader hears from
Lyra is the cue layer's job: use `strength`, the thread and what the reader holds.

## Left out of the first version

- Moves during a session. Everything is close to close.
- News, and any statement of cause. "Chip names fell 5%" is recorded, "because of the hearing" is not.
- Hearings (waits for the key above).
- Themes other than semiconductors.
- Currencies, bonds, oil, volatility and crypto, which the world board already shows.
- Learning thresholds from reader feedback. They change by hand, in the config.

## Choices for the founder

None block the build. Defaults used: both directions count, and the thresholds above. Two he may want to
change: whether rises should raise a cue at all, and whether to create the Congress.gov key.
