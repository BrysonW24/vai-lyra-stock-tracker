# Paid AI jobs: switch on, caps, switch off

Three scheduled jobs spend Anthropic credit. Founder ruling, 10 Dec 2026: they are to be ON. Each one carries its own monthly cap that the worker enforces from the run ledger (`ai_runs`) before it makes a paid call.

| Job | Workflow | Switch | Monthly cap (default) | Cap variable |
|---|---|---|---|---|
| AI Briefing (8pm Sydney, Tue-Sat) | `ai-briefing.yml` | `ENABLE_AI_BRIEFING` | US$40 | `BRIEFING_MONTHLY_BUDGET_USD` |
| Daily Read (8pm Sydney, Tue-Sat) | `daily-read.yml` | `ENABLE_DAILY_READ` | US$10 | `SUMMARY_MONTHLY_BUDGET_USD` |
| Content Review (after the close, Tue-Sat) | `content-review.yml` | `ENABLE_CONTENT_JUDGE` | US$5 | `JUDGE_MONTHLY_BUDGET_USD` |

Together the caps are US$55 a month at most. A job whose month is used up makes no paid call and says so in its log: the briefing and the content review skip that night, and the daily read still sends its figures without the AI wording. None goes over its cap.

## Switch on (the one line)

```bash
for v in ENABLE_AI_BRIEFING ENABLE_DAILY_READ ENABLE_CONTENT_JUDGE; do gh variable set "$v" --body true --repo BrysonW24/vai-lyra-stock-tracker; done
```

This sets three GitHub repository variables. The workflows read them as `vars.ENABLE_*` and default to `true` when a variable is missing, so deleting a variable also turns the job on.

It needs one thing in place first: the repository secret `ANTHROPIC_API_KEY` (Settings, Secrets and variables, Actions). Check it is there with `gh secret list --repo BrysonW24/vai-lyra-stock-tracker`. Without it a job fails red and the failure pager says so; nothing is spent.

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
for v in ENABLE_AI_BRIEFING ENABLE_DAILY_READ ENABLE_CONTENT_JUDGE; do gh variable set "$v" --body false --repo BrysonW24/vai-lyra-stock-tracker; done
```

Removing `ANTHROPIC_API_KEY` from the repository secrets stops all three as well. The free-model chat and the deterministic reads are not affected by either.

## What stays free

Chat on the free pool, the morning guide, the hourly scan and the daily digest spend nothing and are not touched by these switches.
