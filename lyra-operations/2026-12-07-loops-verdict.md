# Every loop in LOOPS.md, with a verdict - 7 December 2026

**CLOSED** - something reads the data back and acts on it. **OPEN** - written and never read, or the
reader has nothing to read. **OFF** - the scheduled job has not been running, or a key is missing.

Evidence is code read on this branch and `gh workflow list` / `gh run list` on 7 December. I did not
query production, read Vercel's environment or start any workflow.

## The loops

| # | Loop | Verdict | Evidence | What would change it, and whose |
|---|---|---|---|---|
| 1 | Hourly scan | CLOSED | Runs passing on 7 December; the next run reads the previous signal, the dashboard reads the rest | Open piece: recovery model still trains on synthetic data (principal) |
| 2 | Outcome learning | OFF | Nightly Maintenance has not run since 26 October (database paused). It shows active now; lane A's report lists it as off | Founder: apply the migrations in lane A's report, confirm the workflow is on |
| 3 | Digest + reviews | OFF | Same job | Same |
| 3b | Daily read | OFF | Workflow disabled; last run 24 October | Founder (up to US$10 a month) |
| 3c | AI briefing | OFF | Workflow disabled; last run 24 October | Founder (up to US$40 a month). Lane F's free briefing is the free route |
| 3d | Content record + review + feedback | OFF, and OPEN | Content Review disabled. `content_feedback` is written by the webhook and read by no code | Lane F: have `content_judge.py` read the ratings for each message it reviews, and store them beside its scores |
| 3e | Morning guide | OFF | Active, but no run since 26 October (failed) | Founder: nothing to add; confirm the next scheduled run |
| 3f | Free market read | CLOSED | Two hand-started runs passed on 7 December; `/updates` reads what is published. Scheduled runs on 4 and 5 December failed | Lane F: watch the next scheduled run |
| 3g | The circle | OFF | `CIRCLE_INVITE_CODE` and `CIRCLE_OWNER_CODE` are listed as owed (lane A), so nobody can join | Founder |
| 4 | Notification delivery | CLOSED for delivery, OPEN for learning | The sweep and dedupe read the delivery rows. `notification_engagements` is written and read by nothing (the data-economics gate says it feeds personalisation; it does not yet) | Lane F: routing reads taps per alert type, or the gate's wording changes (lane A) |
| 5 | Scout | OFF | Runs inside Nightly Maintenance | As loop 2 |
| 6 | Macro + calendar | CLOSED for the snapshot; OFF for the calendar and RBA | Snapshots come from the hourly scan. Calendar seeding is in the nightly. RBA alert last ran 27 October; next decision 8 December. Gov-awards cron warms a cache the awards page reads (code only) | Founder: RBA alert before 8 December |
| 7 | Horizon-2 workers | OFF | In the nightly, and `FINNHUB_API_KEY` is not set. Lane A found only July's demo rows in these tables | Founder: key, then lane A's delete commands |
| 8 | AI copilot | CLOSED on this branch stack | `chat_turns` seeds the next chat; `/ai-ops` reads 30 days of `ai_runs` (PR 16, not merged: on `main` it still reads one server's memory); the free pool now reports itself (below) | Merge PRs 11, 13, 16, 18 and this one |
| 9 | Paper bot | CLOSED | Positions, trades and equity snapshots are read by the cockpit | `paper_orders` is written and never read; `order_intents` / `order_approvals` are unused (lane C) |
| 10 | Data economics | OFF | Runs in the nightly. Database 402 of 500 MB (lane A) | Founder: lane A's prune commands |
| 11 | Release | CLOSED | CI and deploy smoke run on push; `/whats-new` reads the same list | - |
| 12 | Agent learning | CLOSED, by habit not by code | `check:ledgers` proves the ledgers parse; `/draft-vertical` reads the content rules | - |
| 13 | Emerging Winner | OFF, and OPEN | In the nightly, and its tables (056, 057) are not in production. `emerging_winner_outcomes` has a reader (retraining) and no matured rows | Founder: migrations. Real feature pipelines are not built |

## The items the audit named

| Item | Verdict | Finding |
|---|---|---|
| "Hourly digest" toggle | OPEN | `/api/onboarding` writes `hourly_digest_enabled`; nothing reads it. Lane C owns onboarding, lane F the sends: either remove the toggle or have the digest job honour it. I recommend removing it |
| `news_items` with no reader | No longer true | `src/lib/intelligence-live.ts` reads it for `/wire`, `/intelligence`, ticker pages and the home page. Its writer is OFF (loop 7) |
| Free-pool exhaustion tripwire | CLOSED here | `src/lib/ai/pool-tally.ts`: daily counts, shown on `/ai-ops`, one ops message on the first failure of a day. The message needs `OPS_TELEGRAM_BOT_TOKEN` and `OPS_TELEGRAM_CHAT_ID` on Vercel |
| `/ai-ops` reading memory | CLOSED in PR 16 | Not on `main` until it merges |
| Outcome labelling | OFF | Loop 2 |
| `event_risks`, `valuation_metrics`, `stock_indicators` | OPEN | Written, never read. Lane A: show them or stop writing them. `stock_indicators` is also in the prune list |
| `stock_signal_scores` | Read | `efficacy_job.py` reads it - but what it produces is not read (next row) |
| `component_efficacy` | OPEN | Rebuilt nightly, read by no code; the `/signal-quality` chain does not name it either. Lane A or principal: add the query to that chain, or show it on the track record |
| `emerging_winner_outcomes` | Reader exists, no data | Loop 13 |

Also write-only: `activation_events` (lane C: a funnel view, or stop writing). 36 tables are in the
schema with no code at all; they are listed in the `LOOPS.md` register as such.

## The new check

`scripts/check-loops.mjs` (`npm run check:loops`) holds the `LOOPS.md` register to the repository,
both ways. Its self-test plants each defect and expects red; CI runs it with the other gate tests.

**Pull requests that will need register rows when they meet it:** `free-briefing.yml` (PR 14),
`e2e-smoke.yml` (PR 19), and migration 062's tables (lane F).
