# CLAUDE.md - Lyra Stock Oversold-Recovery Radar

## What is this?

Lyra is a research-first tech stock oversold-recovery scanner. It looks for beaten-down names showing an early turn - the score rewards an RSI in the 35-50 reset band, a still-negative-but-improving MACD histogram, and price sitting within ~10% of its 60-period low. It tracks hourly OHLCV data, calculates RSI, MACD, moving averages, volume ratios, deterministic score components, signal lifecycle states, portfolio overlays, watchlist overlays, and alert payloads before presenting them in a dense dashboard. Note: it is a dip/early-turn (mean-reversion) strategy, not a buy-strength momentum strategy - a high score means "beaten-down name turning up," not "stock breaking out to new highs."

It runs in three modes: **demo** (no keys, built-in sample data), **live** (Supabase + a market-data source), and **AI** (bring your own key + model for plain-English explanations). Run `npm run doctor` to see which mode you're in.

> ## ⚠️ Versioning is crucial - never skip it
>
> **Every session that changes shippable code (`src` / `supabase` / `workers` / `public`) MUST bump the version and keep the changelog current before it ends.** This is not optional and not a "nice to have" - the version badge and the in-app `/whats-new` changelog are how the founder (and users) know what actually shipped. A code change without a matching `RELEASES` entry is treated as a bug.
>
> The one move: prepend an entry to `RELEASES` in [`src/lib/version.ts`](src/lib/version.ts), run `npm run release`, then commit + push. A pre-push hook blocks any push that breaks this rule. Full details in [Releasing](#releasing-every-shipped-change-bumps-the-version---enforced) below.

## Shared context with Codex and the other lanes - read it first

Every agent on Lyra (Claude lanes, Lyra-comms and Codex) shares ONE context file:

`/Users/brysonwalter/Developer/vai-lyra-stock-tracker/AGENTS-SHARED.md`

- Read it at the start of every session, and again before you pick up a row, push a PR, take a version number or take over another agent's PR.
- Write to it when you start or finish work, take a version, take over a PR, find something another agent needs, or are blocked: one line in its Log, with Sydney time and your name. Never edit or delete another agent's entry.
- Always use that absolute path, even from a worktree. The file is gitignored and lives only in the main checkout: never copy it, never commit it, and keep secrets and personal data out of it.
- A founder decision is a quote with a date. If you cannot quote the founder, it is not a founder rule.
- Codex reads the same rule in [`AGENTS.md`](AGENTS.md).

## Tech Stack

- Frontend: Next.js 15, React 19, TypeScript, Tailwind CSS.
- Data access: Supabase anon key for read-only dashboard queries.
- Worker: Python with pandas, yfinance, ta, Supabase Python client, requests, pytest.
- AI: provider/model-agnostic gateway (`src/lib/ai/gateway.ts`) - Anthropic, OpenAI, OpenRouter, Gemini. Bring your own key + model.
- Scheduler: GitHub Actions - `.github/workflows/hourly-stock-scanner.yml` (hourly scan, failure alert + cron keepalive), `.github/workflows/daily-read.yml` (the AI-written, engine-grounded read of the last US session to the operator's Telegram at 8pm Sydney - `workers/stock_scanner/daily_read.py`, guarded by `ai_read_guard.py`, budgeted from the run ledger), `.github/workflows/ai-briefing.yml` (the web-researched AI briefing for every account at 8pm Sydney - `workers/stock_scanner/ai_briefing.py`, Claude with web search + web fetch, every item checked against the page it came from by `briefing_guard.py`, fanned out through the notification router and read back by `/briefing`), `.github/workflows/morning-guide.yml` (the trader's morning guide at 8:30am Sydney, Tuesday to Saturday, in the founder's own layout - `workers/stock_scanner/morning_guide.py`, code only: the operator's priorities from their book, today in the market, loose ends, closing quotes for their holdings), `.github/workflows/content-review.yml` (the nightly six-pillar review of every message the workers sent - `workers/stock_scanner/content_judge.py`; each message is on the record in `ai_runs` via `generation_record.py`, and readers rate it with the 👍/👎 buttons the webhook records in `content_feedback`) and `.github/workflows/nightly-maintenance.yml` (post-close: horizon-2 workers, outcome labeling + coaching follow-ups, daily digest / Friday weekly report, notification delivery sweep). `.github/workflows/ci.yml` gates every push/PR (version-guard, type-check, lint, vitest, build, pytest).
- Notifications: multi-channel dispatch (`src/lib/notifications/`) - Web Push, Telegram Bot API, Slack incoming webhooks (per-user, SSRF-fenced to hooks.slack.com), WhatsApp Cloud API (template-gated). Worker credentials stay server-side; the Slack webhook is the user's own secret. Telegram connects by deep link (`t.me/<bot>?start=...` -> the webhook learns the chat id; `src/lib/notifications/telegram-pairing.ts`), never by a typed chat ID.
- The subscribe-by-link audience (`/subscribe`, no account): three questions -> a `briefing_subscribers` row (migration 059, service-role only) -> the evening AI briefing on Telegram (the app's bot) or by email (Resend, `src/lib/email/`), each copy reordered per person by `workers/stock_scanner/briefing_subscribers.py` (holdings first, then topics - never a per-person model call). Links are HMAC-signed (`src/lib/subscribe-server.ts`), STOP or the unsubscribe link ends it.

## Project Structure

- `src/app/` - Next.js App Router pages for overview, radar, ticker detail, alerts, and settings. `/api/health` is the public liveness + version probe used by hosting healthchecks.
- `src/components/` - dashboard layout and analytics display components.
- `src/lib/` - Supabase fetch helpers, demo fallback data, env validation, formatting helpers, the AI gateway (`src/lib/ai/`), and the Pine strategy export (`src/lib/pine/` - drift-guarded mirror of the Python score).
- `workers/stock_scanner/` - Python scanner package for universe loading, market data, indicators, derived features, scoring, overlays, alerts, Supabase persistence, Telegram, and scheduler guard.
- `contracts/notifications/` - JSON contracts for the AI notification layer (schema, templates, test register).
- `sql/` - Supabase schema and seed SQL.
- `tests/` - focused Python worker tests.
- `docs/walkthroughs/` - the clone-to-live replication path (6 walkthroughs + index). These are share-the-repo-link collateral: keep them true when commands, env vars, or schema change.
- `docs/runbooks/coolify-deploy.md` - self-hosting runbook for the root `Dockerfile` (Coolify/Docker; Vercel ignores it). `NEXT_PUBLIC_*` are BUILD-time args - see the runbook before touching the Dockerfile.
- `ios/` + `capacitor.config.ts` + `native/shell/` - the Capacitor 8 iOS remote shell (TestFlight beta). The WKWebView loads production (`https://lyra.vivacityai.com.au`), so every web deploy updates the native app with no resubmission; `native/shell/` holds only the offline fallback page. Shell/icon/plugin changes need a new native build - web changes never do. Lane prompts + coordination protocol: `backlog/README.md` (prompt files 1-3).
- `backlog/` - agent prompt packs and parked work items (not a live ticket system).
- `.claude/commands/` - agent playbooks (skill chains). **Every code section has an owning chain - the registry + coverage map is [`SKILL-CHAIN.md`](SKILL-CHAIN.md), enforced by `npm run check:chains` in CI; the enforcement layers around them are [`HARNESS.md`](HARNESS.md).** The chains: `/setup`, `/production-keeper`, `/feedback-loop`, `/signal-quality`, `/ai-quality`, `/notification-health`, `/onboarding-funnel`, `/onboarding-parity` (+ per-surface skills `/sync-human-onboarding`, `/sync-companion-onboarding`, `/sync-agent-onboarding`), `/data-integrity`, `/security-sweep`, `/ux-surface`, `/logs-to-genui`, `/scout-intel`, `/draft-vertical`, `/emerging-winner`. Update them when the steps they encode change.
- `COSTS.md` - fully-itemised stack costs (list prices). Update when a new paid service enters the stack.
- `DATA-ECONOMICS.md` - measured usage + free-tier runway (DB growth, call volumes, audited retention benefit horizons, tripwires). The nightly `check:data-economics` gate enforces its budgets. Re-measure via its Refresh section when a new writer joins the nightly or roughly quarterly.
- `LOOPS.md` - the motion map: every loop in the system end to end (scan, outcome learning, digest/review, notifications, scout, macro, horizon-2 workers, AI copilot, paper bot, data economics, release, agent learning) with ASCII diagrams, what closes each loop, and the known open half-loops. **If you add a table or a scheduled job, add its loop here** - a ledger nobody reads back is the smell this file exists to catch. ARCHITECTURE.md = structure, HARNESS.md = enforcement, LOOPS.md = motion.
- `ONBOARDING.md` - the ledger of every onboarding asset/spec/experience (Setup Companion, `/setup`, walkthroughs, landing goal/stack sections). Update it whenever an onboarding surface changes. `AGENT-ONBOARDING.md` is the agent-facing front door for fresh clones. Parity across the human/html/agent surfaces is gated by `npm run check:onboarding` (CI) and restored by the `/onboarding-parity` skill chain - run it after any change to the stack, costs, routes, env vars, walkthroughs, or version.

### Operating domains (`lyra-*`) and technical folders

Founder-facing operating work has a permanent **home** per domain, using the `lyra-<domain>` convention (generalised from Podium's proven `podium-<domain>` system and the `vd-mobile-apps/_template` scaffold). The authoritative map + per-folder purpose is [`lyra-folder-convention.md`](lyra-folder-convention.md). Read it before creating any new top-level folder - new founder-facing domains MUST use `lyra-*`, and each domain is a home to fill, not a mandate.

- **Operating domains:** `lyra-ai`, `lyra-architecture`, `lyra-audits` (seeded: readiness audits + `AUDIT-LOG.md`), `lyra-back-office`, `lyra-bugs`, `lyra-competitors`, `lyra-content`, `lyra-cyber`, `lyra-design`, `lyra-evals`, `lyra-forecasting`, `lyra-marketing`, `lyra-metrics`, `lyra-modelling` (Lyra-specific scoring research), `lyra-operations`, `lyra-reporting`, `lyra-research`, `lyra-strategy`, `lyra-testing`.
- **Stable technical folders (do NOT rename):** `assets`, `backlog`, `content`, `contracts`, `docs`, `growth`, `ios`, `native`, `public`, `scripts`, `sql`, `src`, `status` (operating-state yaml), `store-assets`, `supabase`, `testflight`, `tests`, `workers`.
- **Known deviation:** `testflight/` currently fills the `lyra-testflight` role; rename is deferred to a dedicated migration (a co-worker lane has pending changes there) - see the convention doc.

## Key Commands

- `npm run dev` - run the dashboard locally.
- `npm run build` - build the Next.js frontend.
- `npm run type-check` - run TypeScript checks.
- `npm run test` - run frontend unit tests (Vitest).
- `npm run test:slot` - the ONLY way to run a local suite or other heavy command on the shared Mac (`-- <vitest args>`, or `-- --cmd <command>` for tsc/pytest/build): one machine-wide slot, others queue, vitest capped at 2 workers, a dead run cannot hold it. CI on the pull request is the evidence for the full suite.
- `npm run doctor` - report which mode you're in and what's configured.
- `npm run lint` - run ESLint (CI fails on lint errors, so run it before pushing).
- `npm run worker:scan` - run the scanner worker locally.
- `npm run worker:outcomes` - label signal outcomes + send coaching follow-ups (nightly job, runnable locally).
- `npm run worker:digest` - compose + send the daily digest (weekly report on Fridays).
- `npm run worker:test` - run worker tests.
- `npm run check:chains` - skill-chain coverage gate: every code section must have an owning chain in `SKILL-CHAIN.md` (runs in CI).
- `npm run check:onboarding` - onboarding-surface parity gate (runs in CI).
- `npm run check:onboarding-contract` - onboarding CONTRACT gate (runs in CI): proves every value onboarding captures is persisted, read back, and reaches the AI prompt, and that the profile read can never 400 the whole profile on an unapplied migration. Fails loudly if the capture -> persist -> AI pipeline drifts.

## Conventions

- Never expose `SUPABASE_SERVICE_ROLE_KEY` to the frontend.
- Backend/middleware owns RSI, MACD, score, action state, lifecycle state, portfolio risk state, watchlist trigger state, and alert payload truth.
- Frontend may format, sort, and color values, but must not recalculate core trading logic.
- The dashboard must gracefully fall back to demo data when Supabase env vars are not configured.
- The worker should be provider-abstracted so yfinance can be replaced later.
- AI explains; the deterministic engine decides. The AI never invents a number and never gives advice - research only.
- Use a plain hyphen `-` in copy, never an em dash.
- **Tests must not depend on the machine's timezone.** Any test exercising timezone-aware logic (`routeNotification` evaluates quiet hours in `prefs.timezone`, default `Australia/Sydney`) must pass an EXPLICIT zone AND an absolute UTC instant (`new Date('2026-06-11T13:30:00Z')`) - never a bare local clock (`new Date(2026, 5, 11, 23, 30)`). A local clock is only safe where the code under test also reads local hours with no zone (construct and read cancel out). Getting this wrong inverts the window on the UTC CI runner: it made CI red for ~9 hours of every day while passing locally in Sydney, and left the safety-critical bypass tests passing for the wrong reason (fixed 2026-07-17). Verify with `TZ=UTC npm test`.
- **Bump the version and keep `CHANGELOG.md` current on every shippable change** - see [Releasing](#releasing-every-shipped-change-bumps-the-version---enforced). Do not end a session with unshipped code and a stale changelog.
- Caching (`src/lib/cache.ts`) is an optimisation, never a requirement: Upstash REST when the env pair is set, in-process TTL map otherwise, and every backend error degrades to a miss. Never cache secrets or unscoped per-user data; only cache valid results (a transient failure must not get pinned).
- The knowledge layer is deterministic: `scripts/build-knowledge.mjs` compiles the reference docs into `src/lib/generated/knowledge.json` (runs with the content pipeline on every dev/build/type-check), and `src/lib/knowledge/retrieve.ts` does lexical retrieval - no embeddings, no network. When docs move or get renamed, update `SOURCES` in the builder or the build fails loudly.

## Releasing (every shipped change records a release note - enforced)

The app version is the single source of truth in `src/lib/version.ts`: `APP_VERSION` derives from
`RELEASES[0]`, which also drives the landing-page badge and the in-app changelog (`/whats-new`).
Version numbers are given out on main at merge time, never on a branch, so open PRs never fight
over a number.

To ship a user-visible change:

1. On your branch, add `release-notes/<branch>.json`: `{"title": "...", "highlights": ["..."]}`
   (optional `"bump"`). Do not edit `src/lib/version.ts`, the version in `package.json`,
   `CHANGELOG.md` or the README build history on a branch.
2. Commit + push. The pull request merges with the note still waiting.
3. Before a deploy, on a clean checkout of main (never a working checkout with changes):
   `npm run release:stamp` numbers every waiting note into `RELEASES`, syncs `package.json`,
   `CHANGELOG.md` and the generated files, and opens a pull request with that one commit (main
   only takes changes through a pull request). Merge it when green, fetch main, then deploy. If
   another note merged meanwhile, stamp again first. `--help` prints the options and does nothing.
4. After the deploy, `npm run announce -- --since <previous version>` posts every release since
   then to the configured chat channels: Slack (`SLACK_UPDATES_WEBHOOK_URL`, falls back to the
   feedback webhook), Telegram (`TELEGRAM_UPDATES_CHAT_ID`, falls back to `TELEGRAM_CHAT_ID`),
   WhatsApp (`WHATSAPP_UPDATES_TO`, template-gated by Meta). Always announce AFTER the deploy;
   `--dry-run` to preview.

This is **enforced**: the `pre-push` git hook (`.githooks/pre-push` -> `scripts/check-version-bump.mjs`)
and the CI `version-guard` check block a change to shippable code (`src` / `supabase` / `workers` /
`public`) that has neither a release note nor a stamped version, and fail if `package.json` and
`version.ts` have drifted. A Production build refuses to run while a note is waiting, so the live
version can never lag the code. The hook is wired by `npm install` (the `prepare` script sets
`core.hooksPath .githooks`).

A branch that bumped the version the old way converts with `npm run release:to-note` (run it
before merging main; for a stacked branch pass `--base origin/<parent-branch>`).

## Environment Variables

See `.env.example`. Frontend variables are `NEXT_PUBLIC_*`; worker-only secrets are unprefixed and must stay backend-only.
