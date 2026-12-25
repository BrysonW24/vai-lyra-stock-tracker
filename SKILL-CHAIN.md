# SKILL-CHAIN.md - the skill-chain registry and coverage map

Every section of this codebase is maintained by at least one **skill chain** - a staged
agent playbook in `.claude/commands/` with verification gates and an explainability
contract. This file is the registry: which chains exist, when to run each one, and the
coverage map assigning every code section an owning chain. The map is machine-checked by
`npm run check:chains` (`scripts/check-skill-chains.mjs`, runs in CI) - an unowned
section fails the gate. The enforcement layers around the chains live in
[HARNESS.md](HARNESS.md).

## What a skill chain is

A chain is plain markdown any agent can follow (in Claude Code they run as `/<name>`).
Every chain honours the same contract:

1. **Staged with gates** - each stage ends with an explicit pass condition; a failed
   gate stops the chain until fixed at the root cause.
2. **Execution, not advice** - chains end with verified, shipped work (version bump via
   `RELEASES` in `src/lib/version.ts`, `npm run release`, commit, push, announce), never
   a recommendations list.
3. **Explainability** - the chain's report states what changed and the evidence why, in
   plain language with engine-owned numbers. "It's fine" is not a finding.
4. **Doctrine-carrying** - each chain restates the doctrine for its vertical (engine owns
   numbers, demo always works, fail-closed auth, quiet hours defer never drop, ...) so
   the rule travels with the work.

## The chains

| Chain | Run it when | One-line job |
|---|---|---|
| [/setup](.claude/commands/setup.md) | Fresh clone, new user or agent | Stage-gated end-to-end setup, demo to deployed |
| [/production-keeper](.claude/commands/production-keeper.md) | Scheduled, pre-deploy, "is it healthy?" | Static/test/build/runtime/drift gates -> fix -> ship |
| [/feedback-loop](.claude/commands/feedback-loop.md) | Feedback accumulated, or on a cadence | Pull all channels -> triage -> engineer -> ship -> close loop |
| [/signal-quality](.claude/commands/signal-quality.md) | Outcomes accumulated, scoring change proposed | Measure edge -> evidence-backed tuning -> mirrors in lockstep |
| [/ai-quality](.claude/commands/ai-quality.md) | AI change, model drift suspected, monthly | Evals -> guardrails red-team -> cost/resilience -> system card |
| [/notification-health](.claude/commands/notification-health.md) | Delivery doubts, new notification type | Measure delivery -> template completeness -> root-cause fixes |
| [/onboarding-funnel](.claude/commands/onboarding-funnel.md) | Activation data accumulated, funnel change | Measure drop-offs -> fix worst friction -> demo promise audit |
| [/onboarding-parity](.claude/commands/onboarding-parity.md) | Stack/costs/routes/env/version changed | Sync human + companion + agent onboarding surfaces (`npm run check:onboarding`) |
| [/data-integrity](.claude/commands/data-integrity.md) | Schema change, new data module, RLS doubts | Migrations lockstep -> RLS audit -> demo parity -> ingest wired |
| [/security-sweep](.claude/commands/security-sweep.md) | New route/secret/dependency, quarterly | Secrets -> authz fail-closed -> abuse limits -> deps triage |
| [/ux-surface](.claude/commands/ux-surface.md) | A surface feels rough, after feature work | One surface to premium: demo render, 375px, states, a11y, engine truth |
| [/logs-to-genui](.claude/commands/logs-to-genui.md) | Operational question needs a view | Logs/events -> deterministic metrics -> GenUI (AI does layout only) |
| [/scout-intel](.claude/commands/scout-intel.md) | Scout cards look junky, feeds die, access lands | Registry health -> attachment honesty -> cluster quality -> access expansion |
| [/draft-vertical](.claude/commands/draft-vertical.md) | A scout card was accepted (`npm run scout:queue` shows it) | Queue -> evidence -> author+verify draft -> vertical PR (human merges) |
| [/emerging-winner](.claude/commands/emerging-winner.md) | Winner-model change, new domain/gate/analogue, scoring drift, before promoting from shadow-live | Domain scorecard -> classifier -> analogues -> archetype+rank -> risk gates -> immutable ledger; shadow-live + calibrated, engine owns numbers, research never advice |
| [/model-generation-eval](.claude/commands/model-generation-eval.md) | A model generation completes (build -> retrain -> compare -> eval -> holdout -> record + promotion) | Archive + visualise the cycle: head-to-head board, generation-log entry, report snapshot |

Sub-skills (invoked by chains, not standalone owners):
[/sync-human-onboarding](.claude/commands/sync-human-onboarding.md),
[/sync-companion-onboarding](.claude/commands/sync-companion-onboarding.md),
[/sync-agent-onboarding](.claude/commands/sync-agent-onboarding.md) - the three
per-surface arms of `/onboarding-parity`.

## Coverage map

Machine-checked: `scripts/check-skill-chains.mjs` parses the table between the markers,
verifies every path exists, every named chain exists, no chain file is orphaned, and
every enumerated code section is claimed by at least one row. Multiple paths per row and
multiple owning chains per row are allowed; a parent path claims everything under it.

<!-- chain-coverage:begin -->
| Section | Paths | Owning chains |
|---|---|---|
| Scanner + scoring engine | `workers/stock_scanner/` | signal-quality |
| Signal + scoring libs | `src/lib/live-signals.ts` `src/lib/day-move.ts` `src/lib/engine-read.ts` `src/lib/outcomes.ts` `src/lib/signal-history.ts` `src/lib/prime-setups.ts` `src/lib/strong-setups.ts` `src/lib/setup-changes.ts` `src/lib/score-breakdown.ts` `src/lib/score-model.ts` `src/lib/track-record.ts` `src/lib/track-record-signals.ts` `src/lib/score-test.ts` `src/lib/flag-calibration.ts` `src/lib/score-verdict.ts` `src/lib/signal-events.ts` `src/lib/signal-intelligence.ts` `src/lib/simulation.ts` `src/lib/strategy.ts` `src/lib/universe.ts` `src/lib/watchlist-rule.ts` `src/lib/twin/` `src/lib/request-signal.ts` `src/lib/calls/` `src/lib/company-size.ts` `src/lib/use-company-tiers.ts` `src/lib/measured-win-rate.ts` | signal-quality |
| Pine mirror + recovery model + paper spine + edge/plan math | `src/lib/pine/` `src/lib/ml/` `src/lib/trading/` `src/lib/edge/` `src/lib/trade-check.ts` `src/lib/size-limit.ts` | signal-quality |
| Worker dispatch seam | `workers/stock_scanner/notification_dispatch.py` `workers/stock_scanner/reader_day.py` `workers/stock_scanner/digest_job.py` `workers/stock_scanner/goal_standing.py` | notification-health, signal-quality |
| Daily read (engine facts, Claude prose, guard, budget) and the morning guide (engine only) | `workers/stock_scanner/daily_read.py` `workers/stock_scanner/ai_read_guard.py` `workers/stock_scanner/read_meaning.py` `workers/stock_scanner/summary_columns.json` `workers/stock_scanner/morning_guide.py` `.github/workflows/morning-guide.yml` `workers/stock_scanner/reader_guide.py` `.github/workflows/reader-guide.yml` `workers/stock_scanner/trading_facts.py` `content/trading-facts.jsonl` `workers/stock_scanner/delivery_canary.py` `.github/workflows/delivery-canary.yml` `workers/stock_scanner/send_queue.py` `supabase/migrations/077_send_queue.sql` | ai-quality, notification-health |
| Free updates (the app serves the session facts, an open model writes the read and the evening briefing, the app checks and stores both, the Updates page shows them - no database, no paid key) | `src/lib/updates/` `src/app/updates/` `src/app/api/updates/` `src/components/updates/` `contracts/updates/` `workers/stock_scanner/app_client.py` `workers/stock_scanner/free_daily_read.py` `workers/stock_scanner/free_read.py` `workers/stock_scanner/open_model.py` `workers/stock_scanner/ai_usage.py` `workers/stock_scanner/free_evening_briefing.py` `workers/stock_scanner/page_text.py` `.github/workflows/free-daily-read.yml` `.github/workflows/free-briefing.yml` `.github/actions/local-model/` | ai-quality, notification-health |
| Messaging preferences and harness (one profile, ranking by code, schedules, fun facts, pilot requests, the messaging exam and ledger) | `src/lib/preferences/` `src/lib/knows/` `src/lib/messaging/` `contracts/preferences/` `contracts/telegram/` `src/app/api/preferences/` `src/app/api/messages/` `src/components/preferences/` | ai-quality, notification-health |
| The circle (Lyra on Telegram for a few invited friends: private AI chat on the free pool, twice-daily world reads, feedback to the owner - Redis only, no paid key), the three Sydney reads for a briefings-only account (`daily-read.ts`: morning, weekday midday and evening, composed by code from stored data) and the world board (Asia, Europe, the US and Australia from Yahoo daily closes, the tech pulse, Finnhub headlines and IPOs) | `src/lib/circle/` `src/app/telegram/` `src/lib/world/` `src/app/api/circle/` `scripts/circle-read.mjs` `.github/workflows/circle-reads.yml` `.github/workflows/account-reads.yml` | ai-quality, notification-health |
| AI briefing (web research, source checks, router fan-out, in-app page, the subscribe-by-link audience) | `workers/stock_scanner/ai_briefing.py` `workers/stock_scanner/briefing_guard.py` `workers/stock_scanner/briefing_text.py` `workers/stock_scanner/briefing_subscribers.py` `src/lib/briefing.ts` `src/lib/briefing-live.ts` `src/lib/briefing-schedule.ts` `src/app/briefing/page.tsx` `src/lib/subscribe.ts` `src/lib/subscribe-server.ts` `src/lib/subscribe-store.ts` `src/lib/email/` `src/app/subscribe/` `src/app/api/subscribe/` `src/components/subscribe/` `src/lib/notifications/telegram-pairing.ts` `src/app/api/notifications/telegram/` `workers/stock_scanner/fun_facts.py` `content/finance-facts.jsonl` | ai-quality, notification-health |
| Content record, nightly review and reader feedback (every message on the record, six-pillar review, 👍/👎 buttons) | `workers/stock_scanner/generation_record.py` `workers/stock_scanner/feedback.py` `workers/stock_scanner/content_judge.py` `workers/stock_scanner/open_content_judge.py` `tests/fixtures/content-review/` `.github/workflows/free-content-review.yml` `contracts/feedback/` `src/lib/feedback/` `scripts/telegram-webhook.mjs` `.github/workflows/content-review.yml` `supabase/migrations/060_content_feedback.sql` `workers/stock_scanner/message_log.py` `workers/stock_scanner/scheduled_send.py` `supabase/migrations/081_message_log.sql` `supabase/migrations/082_message_events.sql` `supabase/migrations/099_message_log_generation.sql` | ai-quality, notification-health |
| AI layer | `src/lib/ai/` `lyra-evals/` `src/lib/knowledge/` `src/lib/api/` `src/lib/daily-brief.ts` `src/lib/own-reports.ts` `src/lib/saved-prompts.ts` `content/` `src/lib/market-story/` `src/lib/data-source-words.ts` `src/lib/changes/` `src/lib/local-changes.ts` | ai-quality |
| AI routes + founder ops surface | `src/app/api/ai/` `src/app/api/memory/` `src/app/ai-ops/` `src/lib/pilot-gates/` | ai-quality |
| Notification spine + channels | `src/lib/notifications/` `src/lib/push/` `src/lib/alert-prefs.ts` `src/lib/alerts-control.ts` `src/lib/alert-status.ts` `src/lib/alert-health.ts` `src/lib/timezone.ts` `contracts/` | notification-health |
| Notification routes | `src/app/api/notifications/` `src/app/api/push/` `src/app/api/webhooks/` | notification-health |
| Onboarding + activation libs | `src/lib/onboarding.ts` `src/lib/onboarding-save.ts` `src/lib/onboarding-beat.ts` `src/lib/onboarding-progress.ts` `src/lib/onboarding-summary.ts` `src/lib/saved-profile.ts` `src/lib/money-currency.ts` `src/lib/solo-currency.ts` `src/lib/sync-onboarding.ts` `src/lib/setup-status.ts` `src/lib/install-platform.ts` `src/lib/welcome-entry.ts` `src/lib/product-tour.ts` `src/lib/local-dashboard.ts` `src/lib/local-watchlist.ts` `src/lib/local-portfolio.ts` `src/lib/holding-plans.ts` `src/lib/local-trades.ts` `src/lib/account-trade.ts` `src/lib/demo-carryover.ts` `src/lib/come-along.ts` `src/lib/activation/` | onboarding-funnel |
| Funnel pages + routes | `src/app/welcome/` `src/app/onboarding/` `src/app/auth/` `src/app/api/activation/` `src/app/api/onboarding/` `src/app/api/demo/` `src/app/api/names-scored/` `src/middleware.ts` | onboarding-funnel |
| Onboarding docs + companion | `docs/walkthroughs/` `docs/onboarding/` `ONBOARDING.md` `AGENT-ONBOARDING.md` `QUICKSTART.md` `public/setup-companion.html` | onboarding-parity, setup |
| Schema + SQL | `supabase/` `sql/` | data-integrity |
| Supabase access layers | `src/lib/supabase/` `src/lib/merge-lots.ts` `src/lib/cache.ts` `src/lib/done-within.ts` `src/lib/today-here.ts` `src/lib/data.ts` `src/lib/dashboard-columns.json` `src/lib/demo-data.ts` `src/lib/sample-book.ts` `src/lib/ingestion/` `src/lib/market/` `src/lib/generated/` `src/lib/symbols.ts` `src/lib/tradingview-symbol.ts` `src/lib/fx.ts` `src/lib/retired-symbols.ts` `src/lib/ended-listings.ts` `src/lib/portfolio-totals.ts` `src/lib/cost-basis.ts` `src/lib/solo-trade-words.ts` `src/lib/portfolio-import/` `src/lib/ipos-demo-rows.ts` `src/lib/use-solo-quotes.ts` `src/lib/portfolio-frame.ts` `src/lib/person-data.ts` `src/lib/trade-journal.ts` `src/lib/people/` `src/lib/pilot.ts` `src/lib/mark-price.ts` `src/lib/score-bands.ts` `src/lib/score-words.ts` `src/lib/watch-rule-reason.ts` `src/lib/reading-words.ts` `src/lib/solo-prices-reading.ts` `src/lib/bar-basis.ts` `src/lib/portfolio-lines.ts` `src/lib/steps.ts` `src/lib/day-steps.ts` | data-integrity |
| Market-intel data libs | `src/lib/price-context.ts` `src/lib/price-context-live.ts` `src/lib/backing-checks.ts` `src/lib/calendar.ts` `src/lib/calendar-live.ts` `src/lib/calendar-public.ts` `src/app/api/calendar` `src/lib/local-day.ts` `src/lib/local-day-server.ts` `src/lib/capex-events.ts` `src/lib/cgt.ts` `src/lib/catalysts.ts` `src/lib/home-events.ts` `src/lib/commodities.ts` `src/lib/feed.ts` `src/lib/filings.ts` `src/lib/finance-facts.ts` `src/lib/fundamentals.ts` `src/lib/gov-awards.ts` `src/lib/insider-flow.ts` `src/lib/intelligence.ts` `src/lib/intelligence-live.ts` `src/lib/ipos.ts` `src/lib/ipos-live.ts` `src/lib/macro-context.ts` `src/lib/market-board.ts` `src/lib/market-context.ts` `src/lib/market-context-live.ts` `src/lib/small-cap-lifecycle.ts` `src/lib/small-cap-research.ts` `src/lib/small-caps-view.ts` `src/lib/research-as-of.ts` `src/lib/theme-facts/` `src/lib/smart-money.ts` `src/lib/smart-money-live.ts` `src/lib/transcripts.ts` `src/lib/value-chain.ts` `src/lib/chain-tier.ts` `src/lib/world-radar.ts` `src/lib/sec/` `src/lib/holding-splits.ts` `src/lib/holding-splits-server.ts` `src/lib/level-splits.ts` `src/lib/use-split-history.ts` `src/lib/request-holding-actions.ts` `src/lib/request-quote.ts` `src/lib/listing-check.ts` `src/app/api/holdings` `src/lib/fundamentals-live.ts` `src/lib/source-urls.ts` `src/lib/recent-tickers.ts` `src/lib/ticker-words.ts` `src/lib/request-holding-closes.ts` `src/lib/request-portfolio-frame.ts` `src/lib/portfolio-first-card.ts` `src/lib/portfolio-figures.ts` `src/lib/fair-value/` | data-integrity |
| Australian economy read (ABS Data API + RBA tables, live or absent - never seeded; the deterministic read of what growth, living standards, jobs and inflation mean together) | `src/lib/economy/` `src/app/economy/` | data-integrity, ux-surface |
| Data API routes | `src/lib/latest-day-anywhere.ts` `src/app/api/portfolio/` `src/app/api/trades/` `src/app/api/trading/` `src/app/api/watchlist/` `src/app/api/market-story/` `src/app/api/small-caps/` `src/app/api/ticker-lookup/` `src/app/api/ingestion/` `src/app/api/interaction/` | data-integrity |
| Signal engine route | `src/app/api/signals/` | signal-quality |
| Track record (measured outcomes) | `src/app/track-record/` `src/app/api/track-record/` | signal-quality |
| True return (what a sale sold and its tax dates, and the return with sold shares, dividends and currency counted) | `src/lib/true-return/` `src/lib/saved-sales-client.ts` | data-integrity |
| World markets (the shared instrument list, the recorded sessions job and the store-first board read) | `workers/world_sessions/` `contracts/world/` `.github/workflows/world-sessions.yml` `supabase/migrations/063_world_sessions.sql` `workers/market_events/` `contracts/market-events.json` `supabase/migrations/080_market_events.sql` | data-integrity |
| Indicator layer (200 market charts and 60 funds as daily facts: the chart registry, the pure functions, the weekday job that compiles, stores and prunes them, and the daily read written from the summary by open models and held to it by a code guard - trend per frame, against the 50 and 200 day, from the high, new extremes, momentum turning, 20 session change, divergence, events and the strict track-record rule, plus how the charts connect and what tended to follow; no prose, no weights, no market score - and The world today at /world, which reads them through one function, counts by direction and says when a read failed) | `workers/indicators/` `lyra-harness/indicators.json` `lyra-harness/connections.json` `.github/workflows/indicators.yml` `supabase/migrations/120_indicator_layer.sql` `supabase/migrations/141_indicator_connections.sql` `src/lib/world-today` `src/components/world-today` `src/app/world` | data-integrity, signal-quality, ai-quality |
| Ingest workers (horizon 2) | `workers/events_worker/` `workers/fundamentals_worker/` `workers/intelligence_worker/` `workers/dividends/` `supabase/migrations/094_dividends.sql` `workers/crossover/` `supabase/migrations/101_crossover_signals.sql` `workers/insider_buys/` `supabase/migrations/125_insider_buys.sql` `workers/company_value/` `supabase/migrations/135_company_values.sql` `workers/company_measure/` `.github/workflows/company-facts-measure.yml` | data-integrity |
| Investor filings (SEC 13F into the Investor Radar) | `workers/investor_filings/` `.github/workflows/investor-filings.yml` `supabase/migrations/091_investor_filings.sql` `src/lib/investor-filings.ts` | data-integrity |
| Filing summaries (new SEC filings summarised nightly on open models, each line checked against its passage; the opened filing on /filings) | `workers/filing_summaries/` `.github/workflows/filing-summaries.yml` `supabase/migrations/117_filing_summaries.sql` `src/lib/sec/filing-summaries.ts` `src/lib/sec/filing-accession.ts` `src/app/filings/[accession]/` | ai-quality, data-integrity |
| Company facts (what a company does, who runs it, where it sits, its insiders' year; for the stock page) | `workers/company_facts/` `.github/workflows/company-facts.yml` `supabase/migrations/129_company_facts.sql` | ai-quality, data-integrity |
| Reference stock list (weekly Finnhub list for type-ahead, logos, company size) | `workers/reference_stocks/` `.github/workflows/reference-stocks.yml` `supabase/migrations/089_reference_stocks.sql` `src/app/api/reference/` `src/lib/use-universe-search.ts` | data-integrity |
| Scout worker (broad signal -> ideas board) | `workers/scout/` | scout-intel |
| Coverage rehearsal (hand-started: scores the S&P 500 and the ASX 200 through the added-names path, prints counts, stores nothing) | `workers/coverage_rehearsal/` `.github/workflows/coverage-rehearsal.yml` | data-integrity, signal-quality |
| Scout feed surface (what the scout saw + its proposal cards) | `src/app/api/scout/` `src/components/community/ScoutFeed.tsx` `src/components/community/ScoutProposals.tsx` | scout-intel |
| Auth, env, abuse, account | `src/lib/auth/` `src/lib/env.ts` `src/lib/ratelimit.ts` `src/lib/account.ts` `src/lib/device-owner.ts` `src/lib/own-from-account.ts` `src/lib/account-delete-prompt.ts` `src/lib/account-save.ts` `src/lib/goal-target-amount.ts` `src/lib/sentry-scrub.ts` `src/app/api/account/` `SECURITY.md` `PRIVACY.md` `docs/security/` | security-sweep |
| Findings + GenUI | `src/lib/findings/` `src/lib/next-best-actions.ts` `src/lib/next-rows.ts` `src/lib/goal.ts` `src/lib/goal-input.ts` `src/lib/goal-backwards.ts` `src/lib/goal-deposits.ts` `src/lib/goal-chart.ts` `src/lib/goal-now.ts` `src/lib/goal-road.ts` `src/lib/goal-road-read.ts` `src/lib/goal-saved.ts` `src/lib/goal-setup.ts` `src/app/goal/` `src/lib/below-peak.ts` `src/lib/fall-limit.ts` `src/lib/portfolio-actions.ts` `src/lib/orientation.ts` `src/app/findings/` `src/app/api/findings/` `src/lib/goal-range.ts` | logs-to-genui |
| Feedback intake, Your feedback + community board | `src/lib/feedback.ts` `src/lib/feedback/` `src/app/feedback/` `src/components/feedback/` `src/lib/community.ts` `src/lib/community-contract.ts` `src/lib/community-key.ts` `src/app/api/feedback/` `src/app/api/community/` `scripts/feedback-digest.mjs` `scripts/lib/feedback-digest.mjs` `.github/workflows/feedback-digest.yml` | feedback-loop |
| Release + health plumbing | `src/lib/version.ts` `src/lib/release-reader.ts` `src/app/whats-new/` `src/app/api/health/` `scripts/` `tests/` `src/lib/__tests__/` `.githooks/` `.github/` `CHANGELOG.md` | production-keeper |
| Harness self-maintenance | `.claude/commands/` `SKILL-CHAIN.md` `HARNESS.md` `CLAUDE.md` | production-keeper |
| iOS native shell | `ios/` `native/` `capacitor.config.ts` | production-keeper |
| Feature pages | `src/app/account/` `src/app/awards/` `src/app/story/` `src/app/briefing/` `src/app/calculators/` `src/app/calendar/` `src/app/charts/` `src/app/commodities/` `src/app/comparison/` `src/app/education/` `src/app/filings/` `src/app/flows/` `src/app/fundamentals/` `src/app/graph/` `src/app/holdings/` `src/app/intelligence/` `src/app/investors/` `src/app/ipos/` `src/app/market/` `src/app/paper/` `src/app/paper-bot/` `src/app/plan/` `src/app/portfolio/` `src/app/privacy/` `src/app/radar/` `src/app/saved/` `src/app/settings/` `src/app/simulation/` `src/app/small-caps/` `src/app/smart-money/` `src/app/strategy-lab/` `src/app/supply-chain/` `src/app/support/` `src/app/terms/` `src/app/themes/` `src/app/tickers/` `src/app/trades/` `src/app/trading/` `src/app/transparency/` `src/app/twin/` `src/app/usage/` `src/app/watchlist/` `src/app/wire/` `src/app/today/` `src/app/visual-library/` `src/app/disclaimer/` `src/app/data/` `src/lib/stored-tables.ts` `src/lib/stored-subject.ts` | ux-surface |
| Component estate + shared UI libs | `src/components/` `src/lib/action-state-facts.ts` `src/lib/brand.ts` `src/lib/price-as-of.ts` `src/lib/date-words.ts` `src/lib/looking-around.ts` `src/lib/looking-around-server.ts` `src/lib/price-range.ts` `src/lib/portfolio-map.ts` `src/lib/tree-map.ts` `src/lib/market-calendar.ts` `src/lib/tape.ts` `src/lib/pasted-number.ts` `src/lib/page-pattern.ts` `src/lib/sentry-browser.ts` `src/lib/counted-buttons.ts` `src/lib/use-device-currency.ts` `src/lib/use-one-name-limit.ts` `src/lib/use-watchlist-add.ts` `src/lib/chunk-reload.ts` `src/lib/calculators.ts` `src/lib/chart-pack.ts` `src/lib/command-layout.ts` `src/lib/home-account.ts` `src/lib/home-gradient.ts` `src/lib/home-words.ts` `src/lib/watch-lines.ts` `src/lib/watch-reasons.ts` `src/lib/education.ts` `src/lib/lessons.ts` `src/lib/glossary.ts` `src/lib/learn-progress.ts` `src/lib/practice.ts` `src/lib/trade-reflections.ts` `src/lib/flags.ts` `src/lib/focus-trap.ts` `src/lib/format.ts` `src/lib/money-named.ts` `src/lib/gradient.ts` `src/lib/nav-prefs.ts` `src/lib/nav-pages.ts` `src/lib/research-queue.ts` `src/lib/saved-price-since.ts` `src/lib/scan-freshness.ts` `src/lib/scan-health.ts` `src/lib/surfaces.ts` `src/lib/theme.ts` `src/lib/ticker-logos.ts` `src/lib/use-relative-time.ts` `src/lib/ui.ts` `src/lib/view-mode.ts` `src/lib/usage.ts` `src/lib/usage-store.ts` `src/lib/active-time.ts` `src/lib/native/` `public/` `src/lib/launcher-events.ts` `src/lib/solo-not-scored.ts` `src/lib/today.ts` `src/lib/nav-labels.ts` `src/lib/latest-run.ts` `src/lib/not-available.ts` `src/lib/figures/` `src/lib/tap.ts` `src/lib/scan-coverage.ts` `src/lib/sentences.ts` `src/lib/group-names.ts` `src/lib/how-it-works-links.ts` `src/lib/ticker-screen.ts` `src/lib/ticker-more.ts` `src/lib/ones-to-watch-example.ts` `src/lib/hand-over.ts` | ux-surface |
| Docs estate | `docs/` `README.md` `COSTS.md` | production-keeper |
| Emerging Winner Engine | `workers/emerging_winner/` `src/lib/emerging-winner/` `src/app/emerging-winners/` `src/app/api/emerging-winners/` | emerging-winner |
| Models catalogue surface | `src/lib/models/` `src/app/models/` | emerging-winner |
<!-- chain-coverage:end -->

Shared verticals worth knowing: **coaching** is `/signal-quality` (the follow-up numbers)
meeting `/notification-health` (the delivery); **onboarding** is `/onboarding-funnel`
(in-app journey) meeting `/onboarding-parity` (doc/companion surfaces).

## Adding or changing a section

1. New directory or lib module? Add it to the coverage map row of the chain that owns
   its vertical (or author a new chain if none fits) - `npm run check:chains` fails CI
   until you do.
2. New chain? Follow the contract above (stages, gates, execution, explainability), add
   it to the table of chains AND the coverage map, and list it in `CLAUDE.md`'s
   `.claude/commands/` bullet.
3. Retiring a chain? Reassign every row it owned first; the gate blocks orphaned
   sections and orphaned chain files alike.
