# CI/CD, data intake and database health - 2026-12-07

Lane A of the 2026-12-07 six-lane audit. This lane only read production (transaction read-only). It
enabled, disabled or ran no workflow, and deployed nothing.

## Do these first

Done on 7 December: the founder applied migration 058 at about 01:30 UTC, closing the hole that let
any signed-in account give itself the hosted AI key (confirmed by a read-only query; no account had
used it).

Still owed:

1. **Remove holdings tickers from the public run ledger.** `stock_scanner_runs` is readable with the
   public key, and about 4,300 rows (since 16 June) list portfolio and watchlist symbols.
2. **Free database space.** 402 MB of the 500 MB free cap, about six weeks from read-only.
3. **Delete the sample data production is showing as real.** The IPO, calendar, fundamentals, news-hype
   and event-risk tables hold only the demo rows written in July, before demo runs stopped saving
   (the /ipos page lists Stripe and Discord as recent listings).
4. **Apply migration 061.** (056 and 057 were applied on 7 December.)
5. **Run the outcome backfill** before deleting any old signal (below).

The commands are under [Founder actions](#founder-actions).

## Findings and what was done

| Severity | Finding | State |
|---|---|---|
| Critical | Database 402 MB of 500 MB; no pruning job | Founder action |
| Critical | Migration 058 was unapplied (self-grant of `ai_included`, forged scout cards) | Done: applied by the founder on 7 December |
| Critical | Failed user lookups or dispatches could send one account's alerts to the operator's Telegram chat | Fixed: routing fails closed |
| High | Production serves July's demo rows as real: 12 IPOs, 21 events, fundamentals and valuations for 13 names, 15 hype scores, 206 event risks | Founder action (delete) |
| High | ANSS now resolves to a short-Anthropic ETF and was scored as "Ansys"; CFLT, CYBR and QRVO no longer trade; Pure Storage moved from PSTG to P | The scanner no longer scores a reused name or stale bars; migration 061 and the seeds retire the five and add P. `src/lib/` still lists the old symbols (another lane) |
| High | A failed delivery still finished "success", and unreadable alert preferences sent anyway | Fixed: found by an independent review of the diff |
| High | Run ledger published holdings and watchlist tickers | Code fixed; old rows need the scrub |
| High | A scan that scored nothing finished "success"; one bad ticker or account failed everyone | Fixed: coverage gate (under 50% fails), per-ticker and per-account isolation |
| High | FOMC dates ended at 2026 | Fixed: 2027 and 2028 added, test fails under 60 days of runway (RBA too) |
| High | Public Actions logs could print account ids and row contents on errors | Fixed in the scanner, digest, outcome and review jobs |
| High | Adding a Finnhub key would have turned the nightly red: wrong fundamentals endpoint, news rows missing `title` and repeating keys in one batch, IPO call without its required dates | News, events and IPOs fixed; fundamentals now skips and says why |
| Medium | Finnhub errors were returned as empty results | Fixed: they raise, and the worker reports failure |
| Medium | `retrain \|\| true` hid crashes (a missed floor already exits 0) | Fixed |
| Medium | Three tables existed only in `sql/`; run ledger had no index | Migration 061 |
| Medium | Names a user adds by hand (`user_logged`) are never scanned, so they get no score or alert | Open: a product decision |
| Low | `supabase/config.toml` said migrations apply on merge | Comment corrected: nothing applies on merge |

Row-level security is on for every table, and no write policy lacks `auth.uid()`.
`check:migrations` and `check:app-columns` pass. `check:schema-drift` fails on production until the
migrations below are applied.

## Why Nightly Maintenance never passed (0 of 82)

| Job | Cause | Now |
|---|---|---|
| schema-drift | Unapplied migrations 056, 057, 058 (all applied 7 December); budgets breached | Still red until the database is pruned |
| schema-drift, last run (26 Oct) | `tenant/user ... not found`, the day the project was paused | First step now says "secret stale or project paused" and gives the command |
| emerging-winner | Ledger tables missing (056, 057) | Skips with a notice while the engine is off |
| maintain | Database outages (28-29 Sep, 26 Oct). It passed on 19 Oct without a Finnhub key | Workers skip cleanly without the key; one failed step no longer stops the digest or sweep |

On the pooler secret: the host and user in the failing run match what `supabase link` reports today,
so the secret is probably still good and the pause caused the error. Only a run can confirm it.

## Scheduled workflows

The founder switched RBA Decision Alert, Nightly Maintenance and Morning Guide back on during
7 December. The nightly's schema-drift job stays red until the database actions are done; its other
jobs should pass with this change. Neither claim has been seen in a run yet.

Free Daily Read ran successfully at 01:00 UTC on 7 December (run 47726169259) and published the
4 December session; the repository variable `LYRA_APP_URL` points it at production.

Three remain off because they spend Anthropic credit. Re-enabling is the founder's call.

| Workflow | Safe to enable? | Model spend (monthly cap) | Command |
|---|---|---|---|
| Daily Read | Yes, operator only | up to US$10 | `gh workflow enable daily-read.yml --repo BrysonW24/vai-lyra-stock-tracker` |
| Content Review | Yes, after a sender is on | up to US$5 | `gh workflow enable content-review.yml --repo BrysonW24/vai-lyra-stock-tracker` |
| AI Briefing | Yes, but it sends to every account and subscriber | up to US$40 | `gh workflow enable ai-briefing.yml --repo BrysonW24/vai-lyra-stock-tracker` |

"Safe" is from reading the code and the unit tests. All run on GitHub's free public-repository minutes.

## Actions minutes

From the 600 runs between 25 November and 7 December: the hourly scanner fired 567 times (median
4.0 minutes, about 5,700 a month, 566 passed). It was left alone: it runs round the clock on purpose
because the app marks a scan older than two hours as stale.

The savings from this change are small. A notes-only push now skips CI (about 5.5 job-minutes), and
the Next.js build cache should shorten the frontend job (not yet measured). Cost is zero either way
while the repository is public.

## Founder actions

Run from `~/Developer/vai-lyra-stock-tracker`. **Apply 061 and run the sample-row files only after
pull request 17 is merged**: they are read from `origin/main`. Link the CLI once:

```bash
supabase link --project-ref droqoofjbclszlceowrp
```

Apply the migration still owed (read from `origin/main`, so your working copy is not touched):

```bash
git fetch -q && git show origin/main:supabase/migrations/061_scanner_ledgers_and_run_index.sql > /tmp/lyra.sql && supabase db query --linked -f /tmp/lyra.sql
```

Scrub the tickers from the run ledger. Count first (4,303 on 7 December), then update:

```bash
supabase db query --linked "select count(*) from public.stock_scanner_runs where payload ?| array['portfolio_symbols','watchlist_symbols']"
```

```bash
supabase db query --linked "update public.stock_scanner_runs set payload = payload - 'portfolio_symbols' - 'watchlist_symbols' where payload ?| array['portfolio_symbols','watchlist_symbols']"
```

Delete the sample rows. The first command only counts them (expected: 12, 21, 91, 221, 15, 206); the
second deletes exactly those, in one all-or-nothing statement:

```bash
git fetch -q && git show origin/main:sql/maintenance/2026-12-07_demo_rows_count.sql > /tmp/lyra.sql && supabase db query --linked -f /tmp/lyra.sql
```

```bash
git show origin/main:sql/maintenance/2026-12-07_demo_rows_delete.sql > /tmp/lyra.sql && supabase db query --linked -f /tmp/lyra.sql
```

Prune. **These delete rows for good**; export first if you want the history. Follow-up alerts are kept
for 120 days because they stop repeats, and each symbol's newest signal is kept. Run each count before
its delete. The numbers are from 7 December and grow as rows age.

Alerts: count (about 27,120), then delete.

```bash
supabase db query --linked "select count(*) from public.stock_alerts where created_at < now() - (case when alert_type = 'signal_followup' then interval '120 days' else interval '31 days' end)"
```

```bash
supabase db query --linked "delete from public.stock_alerts where created_at < now() - (case when alert_type = 'signal_followup' then interval '120 days' else interval '31 days' end)"
```

Indicators: count (about 41,013), then delete.

```bash
supabase db query --linked "select count(*) from public.stock_indicators where created_at < now() - interval '30 days'"
```

```bash
supabase db query --linked "delete from public.stock_indicators where created_at < now() - interval '30 days'"
```

Return the space to disk (locks each table briefly; if the CLI refuses, run it in the SQL editor):

```bash
supabase db query --linked "vacuum full public.stock_alerts"
```

```bash
supabase db query --linked "vacuum full public.stock_indicators"
```

### Signals: only after the outcome backfill has run

The track record is built from `stock_signals`, and most old setups have never been measured. The
outcome job read at most 1,000 rows, oldest first: on 7 December there were 17,574 setups since
16 April and 3,194 outcomes. Deleting signals first would lose that history for good.

Run the backfill once the pull request that adds it is merged. It adds about 15 MB, so prune the
alerts and indicators first. It sends no messages.

```bash
gh workflow run outcome-backfill.yml --repo BrysonW24/vai-lyra-stock-tracker -f lookback_days=365
```

When that run is green, this must print 0 (it was 678 on 7 December). If it does not, stop:

```bash
supabase db query --linked "select count(*) from public.stock_signals s where s.timeframe = '1h' and s.signal_status in ('strong_setup','watchlist_setup') and s.candle_time < now() - interval '120 days' and not exists (select 1 from public.signal_outcomes o where o.symbol = s.symbol and o.signal_candle_time = s.candle_time)"
```

Only then delete. Signals: count (about 11,224), then delete.

```bash
supabase db query --linked "select count(*) from public.stock_signals s where s.candle_time < now() - interval '120 days' and exists (select 1 from public.stock_signals n where n.symbol = s.symbol and n.timeframe = s.timeframe and n.candle_time > s.candle_time)"
```

```bash
supabase db query --linked "delete from public.stock_signals s where s.candle_time < now() - interval '120 days' and exists (select 1 from public.stock_signals n where n.symbol = s.symbol and n.timeframe = s.timeframe and n.candle_time > s.candle_time)"
```

```bash
supabase db query --linked "vacuum full public.stock_signals"
```

Keys still owed (each prompts for the value):

```bash
gh secret set FINNHUB_API_KEY --repo BrysonW24/vai-lyra-stock-tracker
```

```bash
gh secret set GROQ_API_KEY --repo BrysonW24/vai-lyra-stock-tracker
```

A Cloudflare Workers AI key would serve instead of Groq. `FINNHUB_API_KEY` exists in Vercel Preview
only. `UPDATES_PUBLISH_SECRET` and the circle codes were set on 7 December.

Only if the nightly says the database is unreachable while the project is running:

```bash
gh secret set SUPABASE_POOLER_URL --repo BrysonW24/vai-lyra-stock-tracker
```

## Not done, for later

- No automatic pruning job. Without one the database fills again. When built, it must run after the
  outcome job in the same night, never before.
- `component_efficacy` asks for 20,000 rows and is given 1,000, so it is rebuilt from a fraction of the
  outcomes. The app's own reads of `signal_outcomes` should be checked for the same cap.
- Live fundamentals need building against a real `stock/metric` response (fields and units differ,
  and `valuation_engine.py` mixes billions and millions).
- An account holding PSTG keeps that symbol, which is no longer priced; they would need to re-enter it as P.
- Account and position reads are not paged; PostgREST stops at 1,000 rows.
- `circle-reads.yml`, `free-daily-read.yml` and `model-bakeoff.yml` still use action tags, not commit
  SHAs (other lanes).
- `src/lib/catalysts.ts` and `src/lib/calendar.ts` still carry old sample FOMC rows (another lane).
- The new calendar dates reach the app when the nightly digest next seeds `market_calendar_events`.
- A self-hosted install with accounts, no `DEFAULT_USER_ID` and no router now gets no operator-chat
  fallback. That is intended.
