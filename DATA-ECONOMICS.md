# DATA-ECONOMICS.md - measured usage and free-tier runway

[`COSTS.md`](./COSTS.md) answers "what does each service cost?" (list prices). This file answers
"what does THIS deployment actually consume, and when does a free tier run out?" - measured from
the live database and CI history, not estimated from vibes. Every number below is either
**measured** (queried from prod / workflow logs) or **est** (derived, marked as such).

**Latest measurement: 2026-12-07, in [section 10](#10-measured-2026-12-07---the-500-mb-cap-is-about-six-weeks-away) - read it first.**
**Sections 1-6 were measured 2026-07-17 UTC.** Numbers drift - the [Refresh](#8-refresh-these-numbers) section at
the bottom regenerates every measurement in this file, and `npm run check:data-economics` runs
the budget/horizon gate version of it every night.

**The plan.** Lyra's web app is on Vercel's Pro plan and its database is on Supabase's Pro plan. List
prices for both are in `COSTS.md`; what is actually billed is not recorded here. Sections 1 to 12 were written while it was
on the free plan. Where they give the 500 MB cap, the 5 GB a month sent out, the idle pause, or a date
the free plan runs out, read that as the record of that time, not as today's limit. The Pro plan's own
limits are not restated here. The nightly gate's 250 MB and 300 MB lines are unchanged.

---

## TL;DR

| Question | Answer |
|---|---|
| Cash cost today | **Two plans are paid monthly: Vercel Pro (US$20 list) and Supabase Pro (from US$25 list)**, so from US$45 a month before any usage past what they include. Apple's developer membership and the domain are yearly (`COSTS.md`). Every other running service is on a free tier; the repo is public so GitHub Actions is unconditionally free |
| Database used | **87 MB** in July 2026, 89 public tables (later measures: sections 10 and 11). The database is on Supabase's Pro plan |
| Database growth | **~1.1 MB/day ≈ 33 MB/mo** measured in July 2026 (later rates: sections 10 and 11) |
| Biggest grower | `stock_candles` - ~45% of all growth; the audited 380-day retention horizon (section 6) caps it at ~66 MB steady-state |
| Retention doctrine | Every table's **benefit horizon** audited 2026-07-18 (every reader traced to its lookback, adversarially verified) - section 6. Nightly gate: `npm run check:data-economics` |
| Biggest compute consumer | Hourly scanner: ~4.6 executed scans/day (measured), 5-8 min each, all free (public repo) |
| AI spend ceiling | Hosted budget stops at 250k **counted** tokens a day. A chat counts as 600 whatever its real size, so that is about 416 chats: **~US$1.87/day, ~US$56/mo** at gpt-5.4-mini prices and the chat size in `COSTS.md`. Real spend ≈ $0 (every feature is set to open models or the reader's own key) |
| Dormant paid switches | WhatsApp templates - OFF today. Supabase Pro is in use |

---

## 1. The metronome - every scheduled job we run

| Job | Schedule | Measured cadence | Duration | External calls per run | Rows written per run |
|---|---|---|---|---|---|
| Hourly stock scanner (GHA) | cron `:17` + `:47` hourly | **32 executed scans / 7 days** (~4.6/day - market-hours gated; off-hours fires exit early) | 5-8 min (measured) | ~99 yfinance symbol fetches | ~282 candles, ~22 alerts, ~15 signals + scores + indicators (measured avg) |
| Nightly maintenance (GHA) | `22:05` UTC Mon-Fri | ~22 runs/mo | ~10 min full pass (est) | ~36 RSS fetches (scout), Finnhub 0 while key unset, 1 sweep POST to Vercel | scout items (~434 first night, est 50-150/night steady), ~70 outcomes, efficacy rebuild, digest events |
| RBA decision alert (GHA) | `03:31`/`04:31` UTC weekdays, seasonal months | ~22 runs/mo | 1-2 min | 1-2 RBA page fetches | 0-2 notification events (decision days only) |
| gov-awards ingestion (Vercel cron) | `13:00` UTC daily | 30/mo | seconds | 1 USASpending API call | small upserts |
| CI + Deploy Smoke (GHA) | per push | ~6-10 pushes/day lately (two live sessions) | ~3 min + ~3-4 min | npm/pip registries | none |

**GitHub Actions minutes, all-in (est):** scanner full scans ~27 min/day + off-hours gate exits
(~48 cron fires/day at ~1 min) + nightly ~10 min + CI/smoke ~50 min/day ≈ **3,500-4,500 min/mo**.
Cost: **$0** (public repo, standard runners). If the repo ever went private: US$12 of use a month is
included (2,000 minutes on a standard Linux runner), then US$0.006/min (read 2026-12-26) ≈
**US$9-15/mo** at that estimate. Section 10 later measured about 5,700 min/mo for the scanner alone,
which would be ≈ US$22/mo before any other workflow. Going private is the only way the
scanner starts costing money.

---

## 2. Everything we depend on - call volume vs the provider's gate

One row per external dependency. "Headroom" is how far current usage sits from the free gate.

| Dependency | Used by | Volume (measured/est) | Free-tier gate | Headroom | When the gate hits |
|---|---|---|---|---|---|
| **Supabase** (Postgres + REST + Auth) | everything | 87 MB DB; API requests uncapped on free | 500 MB DB, 5 GB egress/mo, 50k MAU, pauses after 7 idle days | ~11-13 mo on DB (section 4); MAU ~2 of 50k; idle-pause impossible while nightly crons live | project restricted (no paid overage on free) -> Supabase Pro US$25/mo |
| **yfinance** (Yahoo, unofficial) | scanner, market data | ~99 symbols x 137 scans/mo ≈ **~13.6k fetches/mo** (est); + EW nightly rotating window ~300 symbols/night ≈ ~6.6k/mo (est, v0.106.0) | none published - informal throttling, no SLA | unknowable by design | scans degrade / miss candles; scanner logs the misses; EW degrades per-name to the stooq fallback. Never a commercial data source |
| **FinanceDatabase** (GitHub raw CSV) | EW universe - non-US listings (ASX now, LSE flag-ready) | 1 fetch/market/day, cached 24h ≈ **~30-60 fetches/mo** (est) | public GitHub raw - generous, no key | vast | fetch fails -> stale cache served, else that market skipped + logged for the night |
| **Frankfurter API** (ECB reference rates) | EW FX normalisation (non-USD caps/volumes -> USD) | 1 fetch/currency/day, cached ≈ **~30/mo** (est) | free, keyless, no meaningful cap at this volume | vast | fails -> stale rate, else pinned approximate rate (logged); never blocks a scan |
| **Stooq** (free EOD CSV) | EW fallback price source (`yfinance+stooq` chain) | **0 baseline** - only fetches when Yahoo misses a covered name (est low single digits/night) | informal daily-hits limit on heavy scraping | vast at fallback volume | miss stays a miss for that symbol; daily-only + covered-markets-only by design |
| **Finnhub** | events, fundamentals, intelligence workers | **0 calls/mo - key unset in Actions env** (measured from run logs) | 30 calls/sec (verified; see COSTS.md) | infinite while unset; ~100-300 calls/night when enabled - trivially inside the gate | n/a at our scale |
| **USASpending API** | gov-awards Vercel cron | 30 calls/mo | public API, no key | effectively unlimited | n/a |
| **RBA website** | rate-decision alert | ~44 fetches/mo, seasonal | none (public pages) | fetch from GHA runner works; Vercel datacenter IPs are blocked (known gotcha) | fetch fails -> degraded no-number alert path |
| **SEC EDGAR** (13F) | `investor-filings.yml` | 8 submission lists a weekday; two information tables per manager only when a new filing lands (about 4 times a year each) | same gate | vast | n/a |
| **SEC EDGAR** | `/fundamentals` (web server) | on demand: at most 63 company files and 1 ticker list a day, 0 with no views (design bound, not measured) | free, no key; 10 requests/sec | vast; each file is a few MB and only the kept figures (~20 KB in all) reach the cache | n/a |
| **Telegram Bot API** | alert delivery | 162 deliveries lifetime (measured, all channels combined) | free; ~1 msg/sec per chat | vast | n/a at our scale |
| **Slack** (incoming webhook) | alert delivery | trivial | free; ~1 msg/sec per webhook | vast | n/a |
| **Web Push (VAPID)** | alert delivery | 2 subscriptions (measured) | free by W3C design | n/a | n/a |
| **WhatsApp Cloud API** | architecture-only | 0 | service replies free; business-initiated templates billed per message | $0 until templates are wired | Meta conversation pricing the day we wire it |
| **Vercel** (Lyra's own: Pro) | web app + 2 crons (13 runs a day) | single-digit users | not on the free gate. For a copy on Hobby: 100 GB transfer/mo, 1M invocations/mo, each cron **once a day at most**, personal/non-commercial only | vast on volume | Lyra: use past the US$20 a month the plan includes is billed. A copy on Hobby: `vercel.json`'s briefings cron runs 12 times a day, so the deployment fails until it is removed or made daily (`COSTS.md`, gotcha 3) |
| **GitHub Actions** | all scheduled compute | ~3,500-4,500 min/mo (est above) | unconditionally free (public repo) | infinite while public | private repo -> ~US$9-15/mo at this estimate, more at section 10's measured minutes |
| **Sentry** | error tracking (`lyra-observability-sentry`) | near zero | Developer plan ~5k errors/mo | vast | error storm during an incident could clip the month's quota |
| **OpenAI / Anthropic / Google** (BYOK or hosted key) | copilot (scout briefs, research summaries and paper-bot drafts use the reader's own key or the free pool only, never the hosted key, since v0.244.0) | hosted budget: 2,000 counted tokens/run, **250,000 counted tokens/day** (`LYRA_HOSTED_TOKENS_PER_*`; each call counts a fixed allowance, 600 for a chat, not its real tokens); per-scope rate limits (scout_brief 6/min, paper-bot, signals 30/min...) | user's own key = user pays; hosted key = our ceiling | at 416 chats a day of 3k input + 500 output tokens: ≈ US$1.87/day (mini) / US$0.51/day (nano) ≈ **US$15-56/mo if used up every day**; real spend ≈ $0. The default hosted model, `gpt-5.5`, has no listed price, so this does not cover it | budget verdict blocks the call - template/deterministic fallback stands, nothing errors |
| **Upstash Redis** (optional) | shared cache, rate limits and counters | in use on the live site; the public `/api/health` said it was over its limit on 26 Dec 2026 | 500,000 commands, 250 MB, 10 GB transfer a month | none on 26 Dec 2026 | each running copy falls back to its own memory; pay-as-you-go is US$0.20 per 100,000 commands |

**The scout reads free sources only:** 36 open RSS feeds and 1 API on a free Finnhub key (37 asked on
the 11 Dec 2026 nightly run; some feeds refuse on a given night). The 63 sources that needed a paid
Firecrawl key or X access were removed from the registry (row 635).

---

## 3. Supabase table economics (measured from prod)

Top tables by size, with measured growth. `bytes/row` includes indexes (total relation size / live rows).

| Table | Rows | Size | bytes/row | Growth (measured) | Retention | 12-mo projection |
|---|---|---|---|---|---|---|
| `stock_candles` | 139,445 | 51 MB | ~380 B | **1,287 rows/day** (9,009/7d) ≈ 0.49 MB/day | none | **+177 MB -> ~228 MB** |
| `stock_alerts` | 4,311 | 9.0 MB | ~2.1 kB | **102 rows/day** (716/7d) ≈ 0.22 MB/day | none | +79 MB -> ~88 MB |
| `stock_signals` | 2,080 | 5.0 MB | ~2.4 kB | ~69 rows/day (30d avg) | none | +61 MB -> ~66 MB |
| `stock_signal_scores` | 54,626 (18 Dec 2026) | 52.9 MiB | ~1.0 kB | **693 rows a scan day** (one per ticker per scan, Mon-Fri) | 30 days (`PRUNE_SCORES_NEWS`, on since 18 Dec 2026) | ~15 MiB steady at 30 days |
| `stock_indicators` | 2,080 | 1.2 MB | ~0.6 kB | ~69 rows/day | none | +15 MB |
| `signal_outcomes` | 647 | 0.7 MB | ~1.1 kB | ~69 rows/day at steady state | none | +27 MB |
| `scout_items` | 434 | 1.1 MB | ~2.5 kB | est 50-150/night after first-night backfill | **90 days** (pruned nightly) | plateaus ~10-30 MB by October, then ~flat |
| `notification_events` + `notification_deliveries` | 81 + 162 | 0.4 MB | ~2-2.5 kB | low single digits/day | none | +1-2 MB |
| everything else (80 tables) | small | ~16 MB | - | < 1 MB/mo combined | varies | +5-10 MB |
| **whole database** | - | **87 MB** | - | **~1.1 MB/day ≈ 33 MB/mo** | - | **~480 MB in 12 mo without intervention** |

Notes:
- The five learning ledgers shipped in v0.59.0 (`notification_engagements`, `component_efficacy`,
  `scout_attach_exceptions`, plus the two repo JSONL files) are at **0 rows** - they start
  accumulating with tonight's nightly and are all either bounded (efficacy is a full rebuild,
  ~hundreds of rows max) or human-paced. Not a growth concern.
- `news_items` currently persists **0 rows/night** - every write is rejected by a legacy `title`
  not-null constraint (known bug, intelligence worker lane). Its growth is counted at zero until fixed;
  when fixed it adds ~25 tiny rows/night.
- `ai_runs` was metrics-only (1 row) until v0.137.0; it now also holds the content record - the text of every message the workers send and each night's review of it - at about 1 MB a month (three messages and three reviews a weekday, a few kB each before TOAST compression). Budget raised to 25 MB. `content_feedback` (one row per reader per message) is tiny. `chat_turns` is consent-gated (0 rows).

---

## 4. Runway and tripwires

| Resource | Today | Burn rate | Runs out | Tripwire -> action |
|---|---|---|---|---|
| Supabase 500 MB DB | 87 MB | ~33 MB/mo unmanaged; ~5 MB/mo once section-6 horizons are enforced | **~mid-2027 unmanaged; ~2029+ with retention; forever with the rollup lever** | At **300 MB**: ship the pruning jobs for the ratified section-6 horizons (candles 380d - NOT 180d, that corrupts the yearly review; alerts 31d; signals 120d; indicators 30d). At 450 MB: Supabase Pro US$25/mo |
| Supabase 5 GB egress/mo | **EXCEEDED once - the project was restricted 2026-09-26 to 2026-09-30** (every API call returned HTTP 402 `exceed_egress_quota`; every scan failed). The earlier estimate here ("well under 1 GB - workers mostly write") was wrong: a write is also a download unless it says otherwise | Measured cause: each scan re-upserted ~120,000 candle rows and PostgREST echoed all of them back (~40 MB of JSON a run, 48 runs a day). Fixed in v0.132.0: the scanner writes only the bars that changed and asks for no echo, and the dashboard reads named columns (see section 9) | Not while the fix holds. **Not SQL-measurable - confirm in the Supabase dashboard (Reports -> Egress) a week after v0.132.0** | Egress is the binding free-tier quota, ahead of database size. Any new worker write must pass `returning=minimal` unless it reads the response; any new hot read must name its columns |
| Supabase idle pause (7 days) | impossible - nightly + hourly crons write continuously | - | never while crons live | The GHA keepalive step resets the 60-day workflow auto-disable clock. (It was refused with HTTP 403 on every run until v0.132.0 - the token lacked `actions: write` - so the clock was in fact running; fixed and now warns loudly if refused) |
| Vercel Pro | tiny fraction of the included traffic | builds as well as page views | does not stop: use past the US$20 a month included is billed | Watch the Usage page in Vercel. A copy on Hobby: the once-a-day cron rule first, then licensing (`COSTS.md`, gotcha 3) |
| GitHub Actions | $0 (public) | ~4,000 min/mo | never while public | Going private -> ~US$9-15/mo at this estimate (section 1) |
| Hosted AI budget | ≈ $0 | stops at 250k counted tokens/day (section 2) | the count can't overrun - budget verdict blocks, fallback stands. If the shared store is down, each running copy keeps its own count | Raise `LYRA_HOSTED_TOKENS_PER_DAY` only with a costed reason |

The honest summary: two plans are paid monthly today, Vercel Pro and Supabase Pro (Apple's developer
membership and the domain are yearly, in `COSTS.md`). The next would be usage past what those plans include.

---

## 5. The cost switchboard - what each dormant key would add

| Switch | Cost | What it unlocks | Worth it when |
|---|---|---|---|
| `FINNHUB_API_KEY` | **$0** (free tier covers us ~100x over) | events/fundamentals/intelligence workers fetch real data nightly | immediately - it is free and currently unset |
| WhatsApp templates | per-message (Meta pricing) | business-initiated WhatsApp alerts | probably never - Telegram covers it free |
| Hosted AI key funded higher | linear with ceiling | more copilot/brief calls per day for anonymous users | if hosted-beta usage actually hits the 250k/day ceiling |
| Supabase Pro | US$25/mo list price when this table was written | In use: the database is on the Pro plan | - |

---

## 6. Retention economics - audited benefit horizons (the sunk-row ledger)

Diminishing returns, applied to our own storage: past some age, a row's benefit is fully
extracted but its storage cost continues - a **sunk row**. The horizon where that happens is not
a matter of taste: it is the lookback window of the table's deepest reader. On 2026-07-18 every
reader of every growing table was traced to its exact lookback (12-agent sweep, each finding
adversarially verified by an independent agent hunting for longer readers). Results:

| Table | Binding reader (the one that sets the horizon) | Audited horizon | Prunable today | Steady-state plateau |
|---|---|---|---|---|
| `stock_candles` | **Yearly portfolio review baseline** (`first_close_at_or_after`, `review_job.py` - Jan 1 close read up to 5 grace days into the next year ~371d). Indicators/charts NEVER read this table (scanner fetches yfinance live; frontend synthesizes candles) | **380 days** | 0 rows (oldest bar is ~295d; first prunable ~Oct 2026) | **~66 MB** (~181k bars at 467 bars/day) |
| `stock_alerts` | 30-day price-move threshold dedupe (`recently_alerted` cooldown 24*30h) - prune younger and sent alerts re-fire | **31 days** | ~400 rows (~0.9 MB) | ~7 MB |
| `stock_signals` | Outcome labelling reads setups 125 days back (`outcome_job.py:41`); everything else reads each symbol's newest 8 rows at most, or 7 days (section 12) | **setups 125 days, other statuses 8 days, each symbol's newest 8 rows kept** | 1,811 rows on 18 Dec (~4.0 MiB), no setups | ~63 MiB steady |
| `stock_indicators` | The reader context card (`src/lib/ai/context-card.ts`, used by chat): newest close per holding, 5 days old at most | 30 days | ~400 rows (~0.2 MB) | ~1 MB |
| `stock_signal_scores` | **Audited 2026-12-18: no reader on main.** Only the writer (`supabase_repo.py:306`) touches it; no view, function or foreign key depends on it. The `component_efficacy` rebuild that read it is retired (row 285) | **30 days** (a month for a re-audit or retune) | 41,013 rows, ~39.7 MiB on 18 Dec | ~15 MiB steady |
| `ticker_news_map` | Tags for the newest 240 `news_items` (`intelligence-live.ts`), a stock page's own stories (`news/company-news.ts`), and which stories the messages may choose (`news/message-news.ts`). Since 26 Dec 2026 every scanned company is tagged, not 15: a guess of 3,300 more rows held at 10 days (about 0.6 MiB of rows, before indexes). The nightly fetch reads 7 days (`intelligence_worker/main.py:60`) with ignore-duplicates, so the horizon must be past 7 days | **10 days** on `published_at` | 0 rows on 18 Dec; the 8-11 Dec backfill (~53,200 rows, ~18.7 MiB) passes it by 21-22 Dec | ~4,500 rows, ~1.6 MiB steady |
| `signal_outcomes` | Public track record = ALL-TIME aggregate from raw rows; no persisted stand-in exists | **keep** | - | grows ~30 MB/yr |
| `notification_events` / `deliveries` / `engagements` | Verifier REFUTED a finite horizon: findings/graph project events age-unbounded; portfolio/watchlist dedupe keys are holding-lifetime; held deliveries must live until released; engagements are the behavioral ledger | **keep** (tiny - 0.4 MB) | - | ~2-4 MB/yr |
| `scout_items` | `/draft-vertical` chain reads the full retained window | **90 days** (already worker-enforced) | 0 (worker prunes nightly) | ~14 MB |
| `market_context_snapshots` | Yearly review benchmark baseline (earliest snapshot at/after Jan 1) | **372 days** | 0 rows | ~20 MB |
| `chat_turns` | Copilot cross-session memory reads newest-8 per user with NO age bound (a returning user must not be a cold start) | **200 per user and 90 days, newest 8 kept** (trigger, migration 112) | - | at most about 800 kB a user |
| `person_facts` | The reader's own remembered facts, at most 40 unexpired each (held by migration 109); not read after a year, the row stays until the reader forgets it | **keep** | - | tiny |
| `ai_runs` | The [AI-SEC-05] audit trail, and since v0.137.0 the content record the nightly review reads back (`content_judge.py`) - what a reader was sent is the evidence for their feedback | **keep** | - | ~12 MB/yr |
| `content_feedback` | Readers' ratings, reasons and notes per message - the evidence the reviews are calibrated against | **keep** | - | small |
| `ipos` | The /ipos explorer deliberately shows historical listings (full-table read) | keep | - | small |
| `news_items` | Read 30 hours back (`send-edition.ts:111`), from the previous US close (`market-story/server-load.ts:30`) and as the newest 240 (`intelligence-live.ts`). The nightly fetch reads 7 days with ignore-duplicates | **10 days** on `published_at` | 2,560 rows on 18 Dec (~2.0 MiB) | ~2.4 MiB steady |
| `hype_scores` | Zero code readers today (one row per ticker) | budget-guarded only | - | small |
| `event_risks`, `valuation_metrics` | The /data page shows their newest rows (row 543) | budget-guarded only | - | small |

**The free-forever math.** With the audited horizons enforced, the bounded tables plateau at
**~130 MB** and only the keep-forever learning tables still grow (~60 MB/yr, scores + outcomes
dominated). Trajectory: ~190 MB after year 1, crosses the 300 MB act-tripwire around **2029**
and the 500 MB free cap around **2032** - versus **mid-2027** doing nothing. The endgame lever
when the learning tables get heavy: persist an all-time track-record/efficacy rollup, then cap
raw `signal_outcomes` + `stock_signal_scores` at ~365d (requires changing both unbounded readers
first - they are listed above). That flattens the whole database at **~210 MB, free forever**.

**The standing gate.** `npm run check:data-economics` (nightly `schema-drift` job, `--require-db`)
measures every monitored table against its budget and horizon each night: DB size vs the
250/300 MB tripwires (FAIL at 300 - same line as the table above), per-table budget breaches
(FAIL), sunk rows past each horizon with reclaimable MB (report + WARN past 50%), 7-day write
rates, and the value each table feeds (engine correctness, personalization, portfolio, product
surfaces) so weight is always read next to worth. Manifest drift (ghost table/column) also FAILS.
The manifest lives in [`scripts/check-data-economics.mjs`](./scripts/check-data-economics.mjs)
and mirrors this section - change horizons HERE first, then the manifest.

**Pruning.** [`scripts/prune-old-rows.sql`](./scripts/prune-old-rows.sql) runs nightly after a
successful outcome job. It is under the repository variable `PRUNE_OLD_ROWS` (`dry-run`
prints counts, `on` deletes), which has been `on` since 10 Dec 2026, so a rule added here deletes from the
night after it merges. It refuses to delete anything while
a setup past the cut-off has no measured outcome. It honours the audited hazards: each symbol's
newest `stock_signals` row stays, notification
tables are never touched, and candles are kept 380 days (below ~372 the yearly-review query
silently returns a later bar).

## 7. Method - where each number came from

- **Table sizes/rows:** `pg_stat_user_tables` + `pg_total_relation_size` on prod via the pooler.
- **Growth rates:** `count(*) filter (where created_at > now() - interval '7 days')` on the hot
  tables; 30-day lifetime averages where a table is younger than 7 days of steady state.
- **Scan cadence + writes/run:** `stock_scanner_runs` count over 7 days, divided into the same
  window's candle/alert counts.
- **Workflow durations:** `gh run list` timestamps (startedAt -> updatedAt).
- **Scout source mix:** `src/lib/generated/scout-sources.json` method counts.
- **Provider prices/limits:** [`COSTS.md`](./COSTS.md) - list prices live there, not here; where
  COSTS.md marks a limit "indicative", so is the headroom math built on it.
- **Benefit horizons (section 6):** 2026-07-18 read-path audit - one tracing agent per table
  domain enumerated every SELECT (frontend, workers, scripts, SQL views/functions, skill chains)
  with its filter/order/limit as evidence, then an independent adversarial agent per domain tried
  to refute the horizon by hunting for longer readers. One refutation succeeded (notifications:
  90d claim killed by findings projections + lifetime dedupe keys) and is reflected above.

## 8. Refresh these numbers

```bash
# The nightly gate, on demand (budgets, horizons, sunk rows, tripwires)
npm run check:data-economics

# DB size + top tables (run against prod pooler)
psql "$SUPABASE_POOLER_URL" -c "select relname, n_live_tup, pg_size_pretty(pg_total_relation_size(format('%I.%I', schemaname, relname))) from pg_stat_user_tables where schemaname='public' order by pg_total_relation_size(format('%I.%I', schemaname, relname)) desc limit 15;" \
  -c "select pg_size_pretty(pg_database_size(current_database()));"

# 7-day growth on the hot tables
psql "$SUPABASE_POOLER_URL" -c "select (select count(*) from stock_candles where created_at > now() - interval '7 days') candles_7d, (select count(*) from stock_alerts where created_at > now() - interval '7 days') alerts_7d, (select count(*) from stock_scanner_runs where created_at > now() - interval '7 days') scans_7d;"

# Workflow minutes
for wf in hourly-stock-scanner nightly-maintenance ci deploy-smoke; do gh run list --workflow=$wf.yml --limit 5 --json startedAt,updatedAt,conclusion -q '.[] | "\(.conclusion) \(((.updatedAt|fromdate) - (.startedAt|fromdate))/60|floor)m"'; done
```

Re-measure quarterly, or whenever a new writer joins the nightly (a new accumulator, a new worker) -
then update the measured-at date at the top. If a number in this file and a fresh measurement
disagree, the measurement wins and this file gets corrected.

## 9. The 2026-10-05 correction - what the first version of this document got wrong

This document was written to be the free-tier runway. Two of its load-bearing claims were false,
and the gate that should have caught the drift was not running. Recorded here so the numbers above
are read with the right amount of trust.

**Egress was the binding constraint, and it was blown.** Section 4 said egress was "well under
1 GB" and scaled "with page views, not crons (workers mostly write)". A PostgREST write returns
every written row by default, so the scanner - which re-upserted the whole 180-day candle history
for every ticker on every run - downloaded about 40 MB of its own data 48 times a day. Supabase
restricted the project from 2026-09-26 to 2026-09-30 (HTTP 402 on every call) and all 188 scans in
that window failed. Nobody was paged: the failure alert read secrets that had never been set.

**The database is much bigger than section 3 says.** Measured 2026-10-05: **288 MB** (not 87), past
the 250 MB warning line and 12 MB short of the 300 MB act-now line. Four tables are over their
declared budget: `stock_signals` 77.5 MB (budget 40), `stock_alerts` 51.5 MB (30), `stock_indicators`
16.6 MB (10), `notification_events` 16.5 MB (15). About 58 MB sits past its audited benefit horizon
(`stock_alerts` 45.8 MB past 31 days, `stock_indicators` 12.1 MB past 30 days) - the pruning this
document asks the founder to ratify at 300 MB is now due. Growth is ~2.5 MB a trading day, almost
all of it `stock_signals` rows at ~2.5 KB each.

**The gate was masked for ten weeks.** `check:data-economics` rode in the same job as the schema
drift check and was skipped whenever drift failed - which was every night from 2026-07-17, because
three tables had never been applied. When it did get to run it exited at the first manifest
mismatch, before measuring anything. Both are fixed: it runs regardless, and it measures everything
it can before failing.

**Two reads were doing table scans on every page.** With no index leading on `candle_time`, the
dashboard's `stock_signals ... order by candle_time desc limit 80` scanned and sorted the whole
69 MB table - 1.5 s in the database on every page that draws the shell - and, because the universe
had grown to 99 names, silently dropped 19 of them. It now asks per ticker through the
`(symbol, timeframe, candle_time desc)` index: about 3 ms, and nothing can fall off a limit.

**Region.** The database and Redis are in Sydney; the functions ran in Washington DC (`iad1`), so
every query crossed the Pacific twice. `vercel.json` now pins `syd1`.

## 10. Measured 2026-12-07 - the 500 MB cap is about six weeks away

Read-only queries against production. This supersedes the size and runway figures in the TL;DR and
sections 3, 4 and 6, which predate it.

- **Database: 402 MB of 500 MB** (335 MB on 2026-10-19). About 2.7 MB per active day, so the free
  cap arrives around **mid-January 2027**, after which the project turns read-only.
- Over budget: `stock_signals` 121.6 MB (40), `stock_alerts` 62.3 MB (30), `stock_indicators`
  27.2 MB (10), `notification_events` 25.6 MB (15). Also large: `stock_candles` 68 MB,
  `stock_signal_scores` 47 MB.
- Past their audited horizons: `stock_alerts` older than 31 days (about 58 MB, 93% of rows),
  `stock_indicators` older than 30 days (about 23 MB), `stock_signals` older than 120 days
  (about 28 MB). A pruning job now exists (section 6); `PRUNE_OLD_ROWS` has been on
  since 10 Dec 2026. Deleted space is reused rather than returned, so the figure stops growing
  more than it falls. The one-off commands are in
  [`lyra-operations/2026-12-07-ci-data-intake-audit.md`](lyra-operations/2026-12-07-ci-data-intake-audit.md).
- Actions (12 days of runs): the hourly scanner fired 567 times, median 4.0 minutes (233 s of it the
  scan itself), about 5,700 minutes a month. Free while the repository is public.

## 11. Measured 2026-12-18 - 300 MiB this week, and two audited trims

Read-only queries against production (audit: Lyra-space, 18 Dec 2026). This supersedes section 10's
growth rate.

- **Database: 293.8 MiB** (`pg_database_size`, 18 Dec 3:40pm Sydney). The nightly gate fails at 300.
- **Growth: about 6.2 MiB a scan day** (Mon-Fri; 14-17 Dec, from each table's row dates, one-off
  backfills on 7 and 10-11 Dec left out), about 31 MiB a week. Largest: `emerging_winner_predictions`
  1.70, `stock_signals` 1.58, `stock_signal_scores` 0.67, `stock_indicators` 0.38, `scout_items` 0.37,
  `news_items` 0.33, `stock_candles` 0.32, `signal_outcomes` 0.23 MiB a scan day.
- **At that rate (no holidays allowed for):** 300 MiB after the 18 Dec scan; 400 MiB about 12 Jan 2027;
  500 MiB about 3 Feb 2027. With the indicator layer's 4 MiB: about 11 Jan and 2 Feb.
- **`stock_signal_scores` writes 693 rows a scan day**, not ~69: section 4's row was ten times low.
- **21 Dec 2026: news and scout now also run three times a day, weekends included** (`daily-news.yml`).
  Rows are deduplicated, so only items new since the last run are added. Not yet measured; allow up to
  double these two tables' rate (about +0.7 MiB a scan day at worst). `news_items` stays bounded by its
  10 days. `scout_items` keeps 90 days against a 40 MB budget, so it is the one to watch.
- **Two audited trims, on their own switch** (`PRUNE_SCORES_NEWS`, separate from the held
  `PRUNE_OLD_ROWS`): `stock_signal_scores` at 30 days and `ticker_news_map` at 10 days on
  `published_at` (section 6). Together they free about 58 MiB once the news backfill ages out. A delete
  frees space for reuse; the reported size falls only after the one-off reclaim in
  `scripts/reclaim-scores-news.sql`, run by hand after the founder's yes.
- After the trims the database still grows about 5.4 MiB a scan day: the larger retention design is
  the next audit.

## 12. The growth audit, 18 Dec 2026 - the lossless rules

Read-only audit (Lyra-space, 18 Dec 2026; full design in the shared notes). Two rules join the
`PRUNE_OLD_ROWS` switch, not `PRUNE_SCORES_NEWS`: that switch is the founder's yes for two tables
nothing reads, and must not cover a third. `PRUNE_OLD_ROWS` has been `on` since 10 Dec 2026, so both
rules delete from the night after this merges. The founder said yes on 18 Dec 2026 ("Yes, allow it", to
"Let the nightly clean-up also remove old signal rows and news stories?").

### `stock_signals`: setups 125 days, other statuses 8 days, each symbol's newest 8 rows kept

Every reader on main, with the age and statuses it reads (setups are `strong_setup` and `watchlist_setup`):

| Reader | Reads | Age | Statuses |
|---|---|---|---|
| Outcome labelling, `supabase_repo.py:756` via `outcome_job.py:41` | setups with candle_time in the window | **125 days** (`LOOKBACK_DAYS`) | setups |
| Outcome backfill by hand, `outcome-backfill.yml` (`OUTCOME_LOOKBACK_DAYS=365`) | the same query over 365 days, skipping setups already labelled (`supabase_repo.py:771`) | 365 days | setups |
| Crossover, `crossover/main.py:70,105` | rows since the baseline | **81 days** (`BASELINE_DAYS` + 1) | setups |
| Digest, `supabase_repo.py:920` via `digest_job.py:216,221` | latest per symbol since a cut-off | **24 hours and 7 days** | all |
| Daily read, `daily_read.py:1116-1125` | each ticker's newest rows | newest **8** (`SIGNALS_PER_TICKER`, `daily_read.py:1111`); 1 at `:1138` | all |
| Scanner, `supabase_repo.py:347` (`get_previous_signal`) and `:367` (`get_latest_signal_time`) | the newest row before or at a bar | newest 1 | all |
| Dashboard, `data.ts:623-628` (embedded) and `data.ts:689` (fallback) | newest row per ticker; fallback newest max(200, 2 x tickers) | newest | all |
| Sydney editions, `circle/send-edition.ts:82,92` | the newest 1h bar, then every row at that bar | newest bar | all |
| Events worker, `events_worker/main.py:432` | every row, newest first, keeping each symbol's latest | newest per symbol | all |
| Updates, `updates/facts.ts`, `session-view.ts`, `solo-read.ts` | the session and prior bar handed over by the daily read | newest 2 | all |
| `scripts/check-app-columns.mjs`, `dashboard-columns.json`, `summary_columns.json` | column names only | - | - |

`stock_alerts.signal_id` points here `on delete set null`, and no code reads it. No view or function
depends on the table, and `signal_outcomes` has no foreign key to it: an outcome outlives its signal row.

**The 365-day backfill.** It labels setups older than the nightly 125 days that have no outcome yet. The
rule cannot take one of those first: the unmeasured-setup block, unchanged, refuses every delete while a
setup older than 120 days could be measured and is not. So any setup the rule deletes already has its
outcome row, which stays. What the backfill can no longer do is relabel a setup older than 125 days
from its signal row, for example after a change to the labelling, because the row is gone. Today it skips
labelled setups anyway (`supabase_repo.py:771`), so nothing it does now is lost.

**What it would delete today (SELECT only, 18 Dec):**

| Status | Rows | Would delete | MiB |
|---|---|---|---|
| `strong_setup` | 5,520 | 0 | 0 |
| `watchlist_setup` | 8,504 | 0 | 0 |
| `no_signal` | 2,674 | 1,250 | 2.8 |
| `weakening` | 1,266 | 323 | 0.7 |
| `invalidated` | 413 | 238 | 0.5 |

No setup is old enough yet (the oldest row is from 16 Jun). The table levels off near 63 MiB, against
about 136 MiB under the 120-day rule over every status that this replaces. The 40 MiB budget is a gate
threshold and is left as it is.

### `news_items`: 10 days on `published_at`

**Before the scanned list grows to 600, news storage needs another look.** On 26 Dec 2026 `news_items` held 2,535 rows in
7.5 MB (about 3 kB a story with its indexes and some empty space), all naming one of 15 companies. This is the table to
watch, not `ticker_news_map`, which has empty space to reuse. Tagging all 99 is a guess, not a measurement: about 2,400 more
stories held at 10 days, which makes about 15 MB of the 20 MB budget. The ceiling is about 5,700 more: Finnhub gave about
4,020 stories in 7 days for the companies outside the 15, and only those that name a company are kept. About 4,200 more would
reach the budget, so look at this table's size after the first week. At 600 companies the guess is about 19,000 stories (about
57 MB), and smaller companies should get fewer. Measure a week of real runs first, then choose fewer days, shorter summaries
or a larger budget. The nightly read would also take about 11 minutes at Finnhub's free limit.

Readers: `circle/send-edition.ts:111` (30 hours, limit 100), `market-story/server-load.ts:30` (since the
previous US close less a margin, `market-story/load.ts:101`), `intelligence-live.ts:143` (newest 120). The
nightly fetch reads 7 days and inserts with ignore-duplicates (`intelligence_worker/main.py:60,272`), so 10
days stays past a straight refetch. `ticker_news_map.news_id` cascades, so a deleted story takes its tags.
Today: 2,560 of 8,340 rows, about 2.0 MiB; steady about 2.4 MiB. No row has a null `published_at`.

### `stock_scanner_runs`: traced, rule proposed, not written

| Reader | Window |
|---|---|
| Daily-read budget ledger, `daily_read.py:1154` via `:1290` | since the 1st of the month or 7 days back, whichever is earlier |
| Briefing budget ledger, `ai_briefing.py:584` via `:734` | since the 1st or 8 days back (`COVERED_DAYS` + 1), limit 80 |
| Judge budget ledger, `content_judge.py:396` via `:431` | since the 1st, limit 200 |
| Morning guide, `morning_guide.py:591` via `:660` | 8 days, limit 60 |
| Schedule watch, `schedule_watch.py:142` | 168 hours, limit 500 |
| Briefing page, `briefing-live.ts:54` (`/briefing` and `/updates`) | newest `ai_briefing` successes, 3 x limit: **21** for the page |
| Latest run, `data.ts:799`, `api/health/route.ts:21` | newest |

Proposed: **62 days, keeping each job's newest 30 runs**. A flat 62 days would empty the briefing page:
its five paid briefings are all from October or earlier (the newest 24 Oct). Today that rule would take
3,156 of 5,173 rows (9.6 MiB in all). It gets a manifest line now; the rule waits for its own go-ahead.

### Proved against real rows

`tests/sql/prune-signals-news.sql` runs `prune-old-rows.sql` in its dry-run mode against the
migrations-from-zero database in CI. It shows an old measured setup and an old `no_signal` row selected,
a newer setup, a fresh row, a symbol's newest rows and a 5-day `weakening` row kept, the unmeasured setup
caught by the block, and only the old news story selected.

## 13. Old signal text, 21 Dec 2026 - empty two columns, delete nothing

`stock_signals` passed its 40 MB budget (44 MB, 18,771 rows from 16 June, read-only query 21 Dec). The
founder said yes on 21 Dec to emptying `explanation` and `raw_payload` on rows that are both older than 8
days and outside their symbol's newest 8 per timeframe: 15,289 rows, about 23 MB in those two columns.
Switch: the repository variable `THIN_OLD_SIGNALS` (`dry-run` counts, `on` empties); **off until set**.

- Kept on every row: symbol, timeframe, candle time, type, status, score, previous score, delta, states.
- Lost for good: the reasons and indicator readings of older setups.
- The space shows as smaller only after one `VACUUM (FULL) public.stock_signals`, run by hand at a quiet
  hour after the first night.
- It buys time, not a guarantee: setups are still kept 125 days, so the table can pass 40 MB again.
  The budget is unchanged.

## 14. The score test's yardsticks, 22 Dec 2026 - eight short numbers a row, no new table

Migration 124 adds eight nullable numbers to `signal_outcomes`: what the average scanned name and the Nasdaq-100 fund
did over each setup's own window at 1, 5, 20 and 60 days. They are rounded to a thousandth of a percent, which is what
keeps them small.

- **Size (estimated from Postgres's numeric format, not measured):** at most about 64 bytes a row, so about 1.3 MB for
  the 20,091 rows there on 22 Dec and about 7 kB a scan day after that. Budget for the table unchanged (60 MB).
- **Reads:** the nightly now also reads time and close, and nothing else, for every scanned US name over its window.
  At 99 names, 125 days and 7 bars a trading day that is about 60,000 short rows, roughly 5 MB of the 5 GB monthly
  egress a night.
- **Writes:** none extra. The nightly already rewrites every outcome in its window.
