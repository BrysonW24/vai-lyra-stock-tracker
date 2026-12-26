#!/usr/bin/env node
/**
 * Data-economics gate: is the database still on course to stay FREE forever?
 *
 * DATA-ECONOMICS.md holds the doctrine: the Supabase free tier is 500 MB, growth is ~33 MB/mo,
 * and each table has a BENEFIT HORIZON - the age past which no code path reads the row. Rows
 * older than their horizon are sunk weight: storage cost continues, benefit is already
 * extracted. This gate turns that doctrine from prose into a nightly measurement:
 *
 *   1. Whole-DB size vs the free-tier runway tripwires (warn 250 MB, FAIL 300 MB - the same
 *      "act now" line DATA-ECONOMICS.md declares; 300 MB still leaves ~6 months of runway).
 *   2. Per-table size vs its declared budget (FAIL on breach - a table that blows its budget
 *      is either a runaway writer or a stale manifest, both worth a red run).
 *   3. Sunk rows: how many rows sit past each table's benefit horizon, and how many MB
 *      pruning them would reclaim. REPORTING ONLY - this gate never deletes anything.
 *      Actual pruning is a founder-ratified, separately-shipped job per table.
 *   4. 7-day write rate per table -> days until the table hits its budget at current pace.
 *
 * Every monitored table also names the VALUE it feeds (engine correctness, personalization,
 * portfolio, product surfaces) so weight is always read next to worth - the point is not
 * "small database good", it is "every megabyte earns its keep".
 *
 * Horizons marked PROVISIONAL below come from the 2026-07-18 read-path audit (every reader of
 * each table traced to its lookback window, adversarially verified). Changing a horizon here
 * changes only the REPORT - re-ratify in DATA-ECONOMICS.md before any pruning job adopts it.
 *
 * Connection: SUPABASE_POOLER_URL / SUPABASE_DB_URL / DATABASE_URL from env or .env.local,
 * same as check-schema-drift.mjs. The URL holds the DB password - never printed.
 *
 * Usage:
 *   node scripts/check-data-economics.mjs                # skips loudly if no DB URL (local dev)
 *   node scripts/check-data-economics.mjs --require-db   # FAILS if no DB URL (nightly CI)
 *   node scripts/check-data-economics.mjs --json
 *
 * Exit: 0 = within budgets (or skipped without --require-db), 1 = tripwire/budget breach,
 * manifest drift (unknown table/column), or no DB URL when required.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { databaseRunway, runwayLine } from './lib/gate-logic.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsonMode = process.argv.includes('--json');
const requireDb = process.argv.includes('--require-db');

// ---------------------------------------------------------------------------------------------
// The manifest. Budgets are steady-state ceilings in MB (total relation size, indexes included).
// horizonDays: age past which no reader benefits (null = keep indefinitely, no sunk accounting).
// prunedBy: what enforces the horizon today ('worker' = already enforced, 'none' = report only).
const DB_FREE_LIMIT_MB = 500; // Supabase free tier - exceeding restricts the project (no overage)
const DB_WARN_MB = 250;
const DB_FAIL_MB = 300; // DATA-ECONOMICS.md "act now" tripwire

// Horizons below are AUDITED (2026-07-18): every reader of every table traced to its lookback
// window, then adversarially verified. The binding reader is named per table - tighten a horizon
// past its binding reader and that feature silently corrupts or degrades, it does not error.
const MONITORED = [
  // ~172 instruments x 260 sessions a year (about 45,000 rows). The app reads the newest 100 days; older rows are history.
  // `awaitingApply`: migration 063 is applied by hand, so a missing table is not drift yet.
  // Per-person message log (migrations 081 + 082, applied by hand): a few rows per account per day.
  { table: 'message_log', ageColumn: 'sent_at', horizonDays: 365, budgetMb: 20, prunedBy: 'none', awaitingApply: true, feeds: 'message centre, once it switches over' },
  { table: 'message_events', ageColumn: 'at', horizonDays: 365, budgetMb: 20, prunedBy: 'none', awaitingApply: true, feeds: 'message centre, once it switches over' },
  // One ~120-byte row per copy of a scheduled read (migration 127, applied by hand): friends and accounts x 2 reads a day.
  // The next firing of the same slot is its only reader, so a row is spent after a day; nothing prunes it yet.
  { table: 'read_claims', ageColumn: 'claimed_at', horizonDays: 3, budgetMb: 5, prunedBy: 'none', awaitingApply: true, feeds: 'the next firing of the same read slot, so no copy is sent twice' },
  // The database's copy of each published market read (migration 147, applied by hand): one row of a few KB per US
  // session, about 250 a year. The Updates page reads the newest one, and only when the shared store does not answer.
  { table: 'published_reads', ageColumn: 'saved_at', horizonDays: null, budgetMb: 5, prunedBy: 'keep', awaitingApply: true, feeds: 'the Updates page and /api/updates/latest, when the shared store does not answer' },
  // The facts each market read is written from (migration 152, applied by hand): one row of about 60 KB per US
  // session. The app deletes rows more than 30 days older than the session it saves, so about 22 rows are held.
  // Read only when the shared store does not answer, or answers and holds nothing for a session.
  { table: 'published_read_facts', ageColumn: 'saved_at', horizonDays: 30, budgetMb: 5, prunedBy: 'the app, at each save (src/lib/updates/saved-facts.ts)', awaitingApply: true, feeds: 'the facts route, the publish check and the Updates page figures, when the shared store does not answer' },
  // Market moves worth a look, a few hundred rows a year. Migration 080 is applied by hand.
  // Nightly dividend history (migration 094, applied by hand): a few rows per name per year.
  { table: 'dividends', ageColumn: 'ex_date', horizonDays: null, budgetMb: 5, prunedBy: 'keep', awaitingApply: true, feeds: 'dividend dates and amounts, each with its source and time read' },
  // Tonight's crossovers, rewritten each night (migration 101, applied by hand): a few dozen rows.
  { table: 'crossover_signals', ageColumn: 'read_at', horizonDays: null, budgetMb: 2, prunedBy: 'rewritten nightly (departed rows deleted)', awaitingApply: true, feeds: 'nothing yet - a ranked crossover view, once built' },
  // Insiders' open-market purchases (migration 125, applied by hand): one ~250-byte row a filing, a few hundred a year.
  { table: 'insider_buys', ageColumn: 'filed_on', horizonDays: null, budgetMb: 2, prunedBy: 'keep', awaitingApply: true, feeds: 'the insider family of the crossover job, and a later test of whether clusters of buying helped' },
  // Each scanned US company's year of profit and share counts (migration 135, applied by hand): one ~500-byte row a company, replaced in place.
  { table: 'company_values', ageColumn: 'tried_at', horizonDays: null, budgetMb: 2, prunedBy: 'keep', awaitingApply: true, feeds: 'the price for each $1 of profit and the company value on the scan list (src/lib/sec/company-value.ts)' },
  // The newest once-a-day score of each company outside the scan (migration 154, applied by hand): one row under 1 KB, written over.
  { table: 'daily_scores', ageColumn: 'tried_at', horizonDays: null, budgetMb: 2, prunedBy: 'keep (replaced in place)', awaitingApply: true, feeds: 'Small companies and the page of a stock outside the half-hourly scan' },
  // Live government awards as read (migration 095, applied by hand): tens of rows, rewritten in place by award id.
  { table: 'gov_awards', ageColumn: 'read_at', horizonDays: null, budgetMb: 5, prunedBy: 'keep', awaitingApply: true, feeds: 'the award record links, kept as read' },
  { table: 'market_events', ageColumn: 'session_date', horizonDays: 90, budgetMb: 5, prunedBy: 'nightly prune-old-rows.sql (under PRUNE_OLD_ROWS, on since 10 Dec 2026; skipped while the table is absent)', awaitingApply: true, feeds: 'nothing yet - the message jobs, once built' },
  // Eight managers x a few quarters of a small JSON list each: well under a megabyte a year.
  { table: 'investor_filings', ageColumn: 'filing_date', horizonDays: null, budgetMb: 5, prunedBy: 'keep', awaitingApply: true, feeds: 'Investor Radar page' },
  // The indicator layer (migration 120, applied by hand): ~244 rows a weekday, ~6,100 at the 35-day horizon (~3 MB);
  // one summary a weekday (~5 KB), ~280 at the 400-day horizon (~1-2 MB). The job prunes both at the end of every run.
  { table: 'indicator_days', ageColumn: 'as_of', horizonDays: 35, budgetMb: 5, prunedBy: 'worker (indicators job, every run)', awaitingApply: true, feeds: 'nothing yet - the indicator read and screen (each chart\'s newest facts; the job reads 10 days back to find what it stored)' },
  { table: 'indicator_summaries', ageColumn: 'as_of', horizonDays: 400, budgetMb: 3, prunedBy: 'worker (indicators job, every run)', awaitingApply: true, feeds: 'nothing yet - the daily indicator read (one summary a day)' },
  // How the charts connect (migration 141, applied by hand): 49 rows of about 1 KB, replaced in place each weekday.
  { table: 'indicator_connections', ageColumn: 'as_of', horizonDays: null, budgetMb: 1, prunedBy: 'keep (replaced in place)', awaitingApply: true, feeds: 'nothing yet - How they connect and If this, then what, under The world today' },
  { table: 'filing_summaries', ageColumn: 'written_at', horizonDays: null, budgetMb: 5, prunedBy: 'keep', feeds: 'the opened filing on /filings - each line with the SEC passage it came from (~3 KB a row, 12 a night at most)' },
  // The stock page's company facts (migration 129, applied by hand): at most four rows a company, replaced in place.
  // At 700 companies it measured 1.74 MB and is 2.27 MB at the most (24 Dec 2026, lyra-architecture/
  // 2026-12-24-company-page-sources.md). Nothing trims it, so the budget sits above that most: 3 MB.
  { table: 'company_facts', ageColumn: 'read_at', horizonDays: null, budgetMb: 3, prunedBy: 'keep (replaced in place)', awaitingApply: true, feeds: 'nothing yet - the stock page: what it does, who runs it, where it sits, a year of insider trades' },
  // The weekly reference stock list (migration 089, applied by hand): a few thousand rows, rewritten in place.
  { table: 'reference_stocks', ageColumn: 'profiled_at', horizonDays: null, budgetMb: 5, prunedBy: 'keep', awaitingApply: true, feeds: 'ticker type-ahead, company logos and size sorting' },
  { table: 'world_sessions', ageColumn: 'session_date', horizonDays: 730, budgetMb: 40, prunedBy: 'none', awaitingApply: true, feeds: 'world board + circle reads (100d)' },
  // Adds a reader confirmed in Ask (migration 118, applied by hand): a handful a reader a month, ~150
  // bytes a row, and every row goes with the account. Kept: no retention rule is needed at this size.
  { table: 'confirmed_changes', ageColumn: 'created_at', horizonDays: null, budgetMb: 2, prunedBy: 'keep', awaitingApply: true, feeds: 'Changes Lyra made (/account/changes)' },
  // The public issues a signed-in reader posted (migration 123, applied by hand): at most 20 a reader a day,
  // ~250 bytes a row, and every row goes with the account.
  { table: 'feedback_issues', ageColumn: 'created_at', horizonDays: null, budgetMb: 2, prunedBy: 'keep', awaitingApply: true, feeds: 'Your feedback (/api/feedback/mine)' },
  // A reader's goal as a plan (migration 132, applied by hand): one ~150-byte row an account, rewritten in
  // place, and it goes with the account.
  { table: 'account_goals', ageColumn: 'updated_at', horizonDays: null, budgetMb: 2, prunedBy: 'keep', awaitingApply: true, feeds: 'the goal a reader set (/api/account/goal); no screen reads it yet' },
  // What a reader said about their monthly amount (migration 133, applied by hand): at most twelve
  // ~150-byte rows a person a year, and they go with the account.
  { table: 'account_deposits', ageColumn: 'created_at', horizonDays: null, budgetMb: 2, prunedBy: 'keep', awaitingApply: true, feeds: 'the monthly question and its history (/api/account/goal/deposits); no screen reads it yet' },
  // How deep a fall a reader said they would sit through (migration 143, applied by hand): one ~60-byte row an
  // account, and it goes with the account.
  { table: 'account_fall_limits', ageColumn: 'updated_at', horizonDays: null, budgetMb: 2, prunedBy: 'keep', feeds: 'the reader\'s own limit, drawn on Portfolio and the stock page (/api/account/fall-limit)' },
  // Why a pretend buy was made and whether it paid (migration 134, applied by hand): one ~300-byte row
  // a pretend buy, and it goes with the trade or the account.
  { table: 'paper_trade_ideas', ageColumn: 'bought_at', horizonDays: null, budgetMb: 5, prunedBy: 'keep', awaitingApply: true, feeds: 'whether pretend trades paid, in Track Record; no screen reads it yet' },
  { table: 'call_records', ageColumn: 'called_at', horizonDays: null, budgetMb: 2, prunedBy: 'keep', awaitingApply: true, feeds: 'the owner-only record of exit, trim and wait calls on the AI Ops page' },
  // Binding reader: yearly portfolio review baseline (first_close_at_or_after Jan 1 + 5 grace
  // days ~ 371d; review_job.py). gte+asc+limit-1 returns a LATER surviving bar if pruned tighter
  // - a wrong performance %, not an error. Indicators/charts never read this table (scanner
  // fetches yfinance directly; frontend synthesizes candles).
  { table: 'stock_candles', ageColumn: 'candle_time', horizonDays: 380, budgetMb: 200, prunedBy: 'nightly prune-old-rows.sql (under PRUNE_OLD_ROWS, on since 10 Dec 2026)', feeds: 'yearly/quarterly review baselines + outcome labeling (90d) + latest close' },
  // Binding reader: 30-day price-move threshold dedupe cooldown (recently_alerted) - prune
  // younger and already-sent portfolio/watchlist alerts re-fire.
  { table: 'stock_alerts', ageColumn: 'created_at', horizonDays: 31, budgetMb: 30, prunedBy: 'nightly prune-old-rows.sql (under PRUNE_OLD_ROWS, on since 10 Dec 2026)', feeds: 'alert feed + digest (7d) + 30d threshold-dedupe memory' },
  // Split by status (growth audit 18 Dec 2026, DATA-ECONOMICS.md section 12): setups 125 days (outcome
  // labelling), other statuses 8 days (digest's 7-day snapshot), each symbol's newest 8 rows always kept.
  // horizonDays is the setup horizon, the longest the rule keeps a row. Steady state is about 63 MiB, over
  // this 40 MiB budget: the budget is a gate threshold and stays for Lyra-comms and the founder to set.
  { table: 'stock_signals', ageColumn: 'created_at', horizonDays: 125, budgetMb: 40, prunedBy: 'nightly prune-old-rows.sql (under PRUNE_OLD_ROWS, on since 10 Dec 2026)', feeds: 'outcome labelling (setups, 125d) + crossover (setups, 81d) + digest (7d) + each symbol\'s newest rows' },
  // KEEP: the component_efficacy rebuild that read the full history is retired (row 285). What else
  // needs all of it has not been audited, so check every reader before setting a horizon here.
  { table: 'stock_signal_scores', ageColumn: 'created_at', horizonDays: 30, budgetMb: 60, prunedBy: 'nightly prune-old-rows.sql (under PRUNE_SCORES_NEWS, on since 18 Dec 2026)', feeds: 'nothing on main (audited 2026-12-18: writer only, no view, function or foreign key) - a month kept for a re-audit or signal-quality retune' },
  // Audited: ZERO readers anywhere - write-only archive. 30d kept for incident debugging only.
  { table: 'stock_indicators', ageColumn: 'created_at', horizonDays: 30, budgetMb: 10, prunedBy: 'nightly prune-old-rows.sql (under PRUNE_OLD_ROWS, on since 10 Dec 2026)', feeds: 'nothing reads this table (audited 2026-07-18) - debugging archive only' },
  // KEEP: public track record is an ALL-TIME aggregate computed from raw rows - no persisted
  // stand-in exists. Pruning shrinks measured history and flips the UI back to "still measuring".
  { table: 'signal_outcomes', ageColumn: 'created_at', horizonDays: null, budgetMb: 60, prunedBy: 'keep', feeds: 'all-time public track record + efficacy (engine correctness) - the distilled learning' },
  { table: 'scout_items', ageColumn: 'created_at', horizonDays: 90, budgetMb: 40, prunedBy: 'worker (scout nightly prune)', feeds: 'ideas board evidence windows (14d drumbeat, 90d retention)' },
  // Stories per free feed per day, by theme (migration 140, applied by hand): up to 5 rows a day of ~200 bytes,
  // ~1,800 a year (under 1 MB with the key). Kept: it outlives scout_items, which is the point of it.
  { table: 'scout_theme_days', ageColumn: 'day', horizonDays: null, budgetMb: 5, prunedBy: 'keep', awaitingApply: true, feeds: 'nothing yet - whether a theme is louder than usual, once the theme page is approved' },
  // Two ids a row, one for each counted feed that listed a story; goes with the story at 90 days (on delete cascade).
  { table: 'scout_story_feeds', ageColumn: 'listed_at', horizonDays: 90, budgetMb: 5, prunedBy: 'worker (scout nightly prune, with its story)', awaitingApply: true, feeds: 'the nightly count per feed (scout_theme_days)' },
  // Stories that name a company, per counted feed per day (migration 150, applied by hand): up to 5 rows a day, each a
  // small map of symbol to count, ~1,800 a year (under 2 MB). Kept: the usual week is worked from it, and it outlives the stories.
  { table: 'scout_company_days', ageColumn: 'day', horizonDays: null, budgetMb: 5, prunedBy: 'keep', awaitingApply: true, feeds: 'News this week on a stock page: this week against the usual week' },
  // One row a counted story: the companies it names. Goes with the story at 90 days (on delete cascade).
  { table: 'scout_story_companies', ageColumn: 'counted_at', horizonDays: 90, budgetMb: 5, prunedBy: 'worker (scout nightly prune, with its story)', awaitingApply: true, feeds: "the week's list of stories under News this week" },
  // KEEP (audited - no safe finite horizon): findings/graph project events with no age bound,
  // and portfolio/watchlist threshold dedupe keys are date-less and holding-lifetime. Held
  // deliveries must live until released. All three are tiny.
  { table: 'notification_events', ageColumn: 'created_at', horizonDays: null, budgetMb: 15, prunedBy: 'keep', feeds: 'findings/graph projections + lifetime threshold dedupe + engagement validation' },
  { table: 'notification_deliveries', ageColumn: 'created_at', horizonDays: null, budgetMb: 10, prunedBy: 'keep', feeds: 'held-until-released rows + 24h retry window' },
  { table: 'notification_engagements', ageColumn: 'engaged_at', horizonDays: null, budgetMb: 5, prunedBy: 'keep', feeds: 'personalization - which alerts actually get acted on' },
  // Audited: no code reader today (worker computes hype from fresh provider fetches). Budget
  // guard only; ~25 tiny rows/night once migration 049 is applied.
  { table: 'news_items', ageColumn: 'published_at', horizonDays: 10, budgetMb: 20, prunedBy: 'nightly prune-old-rows.sql (under PRUNE_OLD_ROWS, on since 10 Dec 2026)', feeds: 'the Sydney briefings (30 hours) + market story (since the last US close) + newest 240 headlines + the own stories of a stock page - 10 days stays past the 7-day fetch' },
  // Audited 18 Dec 2026 (DATA-ECONOMICS.md section 12): readers look back at most a calendar month plus 7
  // days (the AI budget ledgers) or a fixed count of runs (the briefing page's newest 21). Proposed, not
  // written: 62 days keeping each job's newest 30 runs - a flat 62 days would delete every paid briefing.
  { table: 'stock_scanner_runs', ageColumn: 'started_at', horizonDays: null, budgetMb: 20, prunedBy: 'none (rule proposed, not written)', feeds: 'monthly AI budget ledgers + latest run + briefing pages (newest 21) + schedule watch (7d) + morning guide (8d)' },
  { table: 'ticker_news_map', ageColumn: 'published_at', horizonDays: 10, budgetMb: 25, prunedBy: 'nightly prune-old-rows.sql (under PRUNE_SCORES_NEWS, on since 18 Dec 2026)', feeds: 'ticker tags for the newest 240 headlines (intelligence-live.ts), the own stories of a stock page (company-news.ts) and which stories the messages may choose (message-news.ts) - 10 days stays past the 7-day news fetch, so a deleted link cannot come straight back' },
  // Capped by migration 112's trigger. The newest 8 are kept whatever their age (a returning user must
  // not be a cold start), so no age horizon is counted here. Gap-miner needs only 30d.
  { table: 'chat_turns', ageColumn: 'created_at', horizonDays: null, budgetMb: 10, prunedBy: 'trigger (migration 112)', feeds: 'copilot cross-session memory + gap-miner 30d; 200 turns and 90 days per reader, newest 8 kept (consent-gated)' },
  // KEEP: [AI-SEC-05] durable audit trail, and since v0.137.0 the content record - the text of every
  // message the workers send and its nightly review (content_judge.py reads it back). ~1 MB/month at
  // three messages and three reviews a weekday; re-ratify before pruning.
  { table: 'ai_runs', ageColumn: 'created_at', horizonDays: null, budgetMb: 25, prunedBy: 'keep', feeds: 'AI audit trail (AI-SEC-05) + the content record and its reviews (v0.137.0)' },
  // KEEP: what readers said about each message (v0.137.0) - one row per reader per message.
  { table: 'content_feedback', ageColumn: 'created_at', horizonDays: null, budgetMb: 5, prunedBy: 'keep', feeds: 'reader ratings, reasons and notes per message' },
  { table: 'component_efficacy', ageColumn: 'updated_at', horizonDays: null, budgetMb: 5, prunedBy: 'nothing writes it since row 285', feeds: 'nothing; the table waits to be dropped' },
  // Binding reader: yearly review benchmark/AUD baselines (earliest snapshot at/after Jan 1).
  { table: 'market_context_snapshots', ageColumn: 'captured_at', horizonDays: 372, budgetMb: 10, prunedBy: 'nightly prune-old-rows.sql (under PRUNE_OLD_ROWS, on since 10 Dec 2026)', feeds: 'macro strip latest + yearly/quarterly review benchmark baselines' },
  // Emerging Winner Engine (shadow-live). predictions is the IMMUTABLE append-only ledger (a trigger
  // blocks UPDATE/DELETE) - kept by design so the track record can be earned over the 12mo horizon; it
  // is small (one row per surfaced candidate per nightly run over a bounded universe). Runs = headers;
  // outcomes = matured 12mo labels that feed future calibration/retraining. Revisit budgets when the
  // real small-cap universe (Phase 1) expands the candidate count.
  { table: 'emerging_winner_runs', ageColumn: 'started_at', horizonDays: null, budgetMb: 5, prunedBy: 'keep', feeds: 'run headers for the shadow-live scoring loop' },
  { table: 'emerging_winner_predictions', ageColumn: 'predicted_at', horizonDays: null, budgetMb: 40, prunedBy: 'keep (immutable append-only ledger)', feeds: 'shadow-live winner predictions -> Emerging Winners surface + future calibration/track record' },
  { table: 'emerging_winner_outcomes', ageColumn: 'matured_at', horizonDays: null, budgetMb: 5, prunedBy: 'keep', feeds: 'matured 12mo winner labels -> calibration + retraining' },
];
// Not individually monitored (negligible or covered by the whole-DB tripwires): scout_runs
// (1 row/night), ipos + company_events + event_risks + valuation_metrics + hype_scores (small,
// some product-surface-unbounded like the IPO explorer), push_subscriptions, user tables.

// ---------------------------------------------------------------------------------------------
// 1. Resolve the connection URL without ever printing it (mirror of check-schema-drift.mjs).
function resolveDbUrl() {
  for (const k of ['SUPABASE_POOLER_URL', 'SUPABASE_DB_URL', 'DATABASE_URL']) {
    const v = process.env[k];
    if (v && /postgres(ql)?:\/\//.test(v)) return v.replace(/^.*?(postgres(ql)?:\/\/)/, '$1').trim();
  }
  const envLocal = path.join(root, '.env.local');
  if (fs.existsSync(envLocal)) {
    for (const line of fs.readFileSync(envLocal, 'utf8').split('\n')) {
      const m = line.match(/^(SUPABASE_POOLER_URL|SUPABASE_DB_URL|DATABASE_URL)\s*=\s*"?(postgres(ql)?:\/\/[^"\s]+)"?/);
      if (m) return m[2].trim();
    }
  }
  return null;
}

function skip(msg) {
  if (requireDb) {
    console.error(`[data-economics] FAIL - ${msg}`);
    console.error('  --require-db was passed, so a missing URL is a failure: this gate must never be silently skipped where it is meant to run.');
    process.exit(1);
  }
  console.log(`[data-economics] SKIPPED - ${msg}. (Pass --require-db where this must run.)`);
  process.exit(0);
}

const dbUrl = resolveDbUrl();
if (!dbUrl) skip('no SUPABASE_POOLER_URL / SUPABASE_DB_URL / DATABASE_URL configured');

function sql(query) {
  return execFileSync('psql', [dbUrl, '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', query], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

// ---------------------------------------------------------------------------------------------
// 2. Manifest drift check: every monitored table + age column must exist. A manifest that
//    names a ghost is the same lie as a check that always passes.
let live;
try {
  live = JSON.parse(
    sql(`select coalesce(json_object_agg(table_name, cols), '{}'::json) from (
           select table_name, json_agg(column_name) as cols
           from information_schema.columns where table_schema = 'public'
           group by table_name) t;`)
  );
} catch (err) {
  console.error(`[data-economics] FAIL - could not query the database: ${String(err.message || err).slice(0, 300)}`);
  process.exit(1);
}

// Drift is a FAILURE, but it is not a reason to stop looking. This used to exit here, before a
// single size was measured - so while three tables were missing from production (the Emerging
// Winner ledger, for ten weeks) the gate never once reported that the database itself had grown
// from 87 MB to 287 MB and crossed its own 250 MB warning line. A red gate must not hide the next
// red: measure everything that can be measured, then fail at the end with all of it.
const drift = [];
const measurable = [];
for (const m of MONITORED) {
  if (!live[m.table] && m.awaitingApply) continue;
  if (!live[m.table]) drift.push(`${m.table}: table missing from live schema`);
  else if (!live[m.table].includes(m.ageColumn)) drift.push(`${m.table}.${m.ageColumn}: age column missing`);
  else measurable.push(m);
}

// ---------------------------------------------------------------------------------------------
// 3. Measure. One query, one JSON blob.
const parts = measurable.map((m) => {
  const past = m.horizonDays
    ? `(select count(*) from "${m.table}" where "${m.ageColumn}" < now() - make_interval(days => ${m.horizonDays}))`
    : 'null';
  return `json_build_object(
    'table', '${m.table}',
    'rows', (select count(*) from "${m.table}"),
    'bytes', pg_total_relation_size('public.${m.table}'),
    'past_horizon', ${past},
    'rows_7d', (select count(*) from "${m.table}" where "${m.ageColumn}" > now() - interval '7 days'))`;
});
const report = JSON.parse(
  sql(`select json_build_object(
         'db_bytes', pg_database_size(current_database()),
         'tables', ${parts.length ? `json_build_array(${parts.join(',')})` : `'[]'::json`})::text;`)
);

// ---------------------------------------------------------------------------------------------
// 4. Judge.
const MB = 1024 * 1024;
const dbMb = report.db_bytes / MB;
const failures = drift.map(
  (d) => `manifest drift - ${d} (fix MONITORED in this script or apply the missing migration)`
);
const warnings = [];
const rows = report.tables.map((t) => {
  const m = MONITORED.find((x) => x.table === t.table);
  const mb = t.bytes / MB;
  const bytesPerRow = t.rows > 0 ? t.bytes / t.rows : 0;
  const sunkMb = t.past_horizon != null ? (t.past_horizon * bytesPerRow) / MB : null;
  const perDay = t.rows_7d / 7;
  const daysToBudget = perDay > 0 && bytesPerRow > 0 ? Math.floor((m.budgetMb * MB - t.bytes) / (perDay * bytesPerRow)) : null;
  if (mb >= m.budgetMb) failures.push(`${t.table}: ${mb.toFixed(1)} MB >= budget ${m.budgetMb} MB (runaway writer or stale budget)`);
  else if (mb >= m.budgetMb * 0.8) warnings.push(`${t.table}: ${mb.toFixed(1)} MB is >=80% of its ${m.budgetMb} MB budget`);
  if (sunkMb != null && t.rows > 0 && t.past_horizon / t.rows > 0.5 && m.prunedBy === 'none')
    warnings.push(`${t.table}: ${((100 * t.past_horizon) / t.rows).toFixed(0)}% of rows are past the ${m.horizonDays}d benefit horizon (~${sunkMb.toFixed(1)} MB reclaimable) - ratify pruning in DATA-ECONOMICS.md`);
  return { ...t, mb, sunkMb, perDay, daysToBudget, m };
});

if (dbMb >= DB_FAIL_MB) failures.push(`database ${dbMb.toFixed(0)} MB >= ${DB_FAIL_MB} MB tripwire - DATA-ECONOMICS.md says act NOW (retention or Supabase Pro)`);
else if (dbMb >= DB_WARN_MB) warnings.push(`database ${dbMb.toFixed(0)} MB >= ${DB_WARN_MB} MB - approaching the ${DB_FAIL_MB} MB act-now tripwire`);

// How long is left at the present growth: the monitored tables only, so a little under the true rate.
const runway = databaseRunway(report.db_bytes, report.tables, DB_FAIL_MB, DB_FREE_LIMIT_MB);
const runwayText = runwayLine(dbMb, runway, DB_FAIL_MB, DB_FREE_LIMIT_MB);

// ---------------------------------------------------------------------------------------------
// 5. Report.
if (jsonMode) {
  console.log(JSON.stringify({ ok: failures.length === 0, dbMb: +dbMb.toFixed(1), freeLimitMb: DB_FREE_LIMIT_MB, failures, warnings, runway: { ...runway, text: runwayText }, tables: rows.map(({ m, ...r }) => ({ ...r, budgetMb: m.budgetMb, horizonDays: m.horizonDays, feeds: m.feeds })) }, null, 2));
} else {
  console.log(`[data-economics] database: ${dbMb.toFixed(1)} MB of ${DB_FREE_LIMIT_MB} MB free tier (warn ${DB_WARN_MB}, fail ${DB_FAIL_MB})`);
  console.log('');
  console.log('  table                       size      budget   sunk-past-horizon        7d-rate    feeds');
  for (const r of rows) {
    const sunk = r.sunkMb != null ? `${r.past_horizon} rows ~${r.sunkMb.toFixed(1)} MB` : r.m.prunedBy === 'keep' ? 'keep (no horizon)' : 'no horizon set';
    console.log(
      `  ${r.table.padEnd(27)} ${`${r.mb.toFixed(1)} MB`.padEnd(9)} ${`${r.m.budgetMb} MB`.padEnd(8)} ${sunk.padEnd(24)} ${`${r.perDay.toFixed(0)}/day`.padEnd(10)} ${r.m.feeds}`
    );
  }
  console.log('');
  console.log(`  RUNWAY: ${runwayText}`);
  for (const w of warnings) console.log(`  WARN: ${w}`);
  for (const f of failures) console.log(`  FAIL: ${f}`);
  if (!warnings.length && !failures.length) console.log('  ok - every table inside budget, no tripwire in sight');
}

if (failures.length) {
  console.error(`\n[data-economics] FAIL - ${failures.length} breach(es). Doctrine + levers: DATA-ECONOMICS.md`);
  process.exit(1);
}
console.log(`\n[data-economics] OK${warnings.length ? ` - ${warnings.length} warning(s), no breach` : ''}`);
