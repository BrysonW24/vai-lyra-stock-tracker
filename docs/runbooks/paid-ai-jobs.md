# Paid AI jobs: switch on, caps, switch off

Three scheduled jobs spend Anthropic credit. Founder ruling, 10 Dec 2026: they are to be ON (today they are disabled at GitHub; see below). Each one carries its own monthly cap that the worker enforces from the run ledger (`ai_runs`) before it makes a paid call.

| Job | Workflow | Variable (secondary) | Monthly cap (default) | Cap variable |
|---|---|---|---|---|
| AI Briefing (8pm Sydney, Tue-Sat) | `ai-briefing.yml` | `ENABLE_AI_BRIEFING` | US$40 | `BRIEFING_MONTHLY_BUDGET_USD` |
| Daily Read (8pm Sydney, Tue-Sat) | `daily-read.yml` | `ENABLE_DAILY_READ` | US$10 | `SUMMARY_MONTHLY_BUDGET_USD` |
| Content Review (after the close, Tue-Sat) | `content-review.yml` | `ENABLE_CONTENT_JUDGE` | US$5 | `JUDGE_MONTHLY_BUDGET_USD` |

Together the caps are US$55 a month at most. A job whose month is used up makes no paid call and says so in its log: the briefing and the content review skip that night, and the daily read still sends its figures without the AI wording. Each job stops starting new paid calls once the month's spend reaches its cap; a single run can finish a little over.

## What is true today (checked 10 Dec 2026)

- The three workflows are **disabled at GitHub** (`gh workflow list --all` shows `disabled_manually` for AI Briefing, Daily Read and Content Review). Their last runs were on 24 Oct 2026, all green. Since then no scheduled run has happened, so no paid call is being made.
- The `ENABLE_*` variables are not set. That is not what stops the jobs: the workflows read `vars.ENABLE_* || 'true'`, so an unset variable means ON. A disabled workflow ignores the variable entirely.
- `ANTHROPIC_API_KEY` is already a repository secret (set 6 Oct 2026), so enabling the workflows is enough.
- Free replacements (`Free Briefing`, `Free Daily Read`) and the Morning Guide are active and spend nothing.

## Switch on (the one line)

```bash
for w in ai-briefing.yml daily-read.yml content-review.yml; do gh workflow enable "$w" --repo BrysonW24/vai-lyra-stock-tracker; done
```

The switch is the workflow's enabled state at GitHub, not a repository variable. Setting `ENABLE_*` to `true` changes nothing while a workflow is disabled, and leaving it unset already means on. Each job then runs on its normal schedule and carries its own monthly cap (above).

## Check before the first real send

Run each job once as a rehearsal. It runs for real, so it is paid for and recorded on `ai_runs`, but it sends nothing and claims nothing:

```bash
gh workflow run ai-briefing.yml --repo BrysonW24/vai-lyra-stock-tracker -f rehearsal=true
gh workflow run daily-read.yml --repo BrysonW24/vai-lyra-stock-tracker -f rehearsal=true
```

Read the run log; each job prints its month-to-date spend against its cap.

## Raise or lower a cap

```bash
gh variable set BRIEFING_MONTHLY_BUDGET_USD --body 25 --repo BrysonW24/vai-lyra-stock-tracker
```

## Switch off

```bash
for w in ai-briefing.yml daily-read.yml content-review.yml; do gh workflow disable "$w" --repo BrysonW24/vai-lyra-stock-tracker; done
```

That is the state they are in today. Setting `ENABLE_AI_BRIEFING`, `ENABLE_DAILY_READ` or `ENABLE_CONTENT_JUDGE` to `false` also makes a run exit without a paid call, and removing the `ANTHROPIC_API_KEY` secret spends nothing and fails nothing, but it is not a quiet switch: with no key the briefing still sends the owner a "No briefing tonight" note each night, the daily read sends its figures without the AI wording, and the content review logs and skips. Use `gh workflow disable` to stop them. The free-model chat and the deterministic reads are not affected.

## What stays free

Chat on the free pool, the morning guide, the hourly scan and the daily digest spend nothing and are not touched by these switches.
