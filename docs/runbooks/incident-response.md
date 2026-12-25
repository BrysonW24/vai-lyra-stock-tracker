# Something is wrong with Lyra - what to do first

> **Purpose:** One page to follow at 2am: what you see, which part broke, the first safe step, and what to check after. | **Audience:** The owner, or whoever is standing in. | **Status:** Active | **Owner:** Bryson Walter | **Last updated:** 2026-12-26

Lyra cannot place a real order, so nothing here can lose anyone's money in a market. Take the minute to look first.

**A key or password got out?** Stop here and use the [security playbook](../security/incident-response.md).

## 1. Look before you touch anything

Write down the time and what you saw, and take a screenshot. Then ask the app how it is:

```bash
curl -s https://lyra.vivacityai.com.au/api/health
```

| The answer | What broke | Go to |
|---|---|---|
| Nothing comes back, or an error page | The app or its host | [App down](#app-down) |
| `"mode":"demo"` | The app was built without its database settings | [App down](#app-down) |
| `scan` says `failed` and its `completedAt` is `null` | The app cannot read the database | [Database](#database-near-its-limit-or-not-answering) |
| `scan` says `delayed` | Usually nothing: a scan is due or running. Look again in an hour | - |
| `scan` says anything else but `current` | Usually the scanner | [Scans stopped](#scans-stopped) |
| `cache` is not `upstash` | The shared store. Pages still open, but scheduled reads may not go out until it answers | [Messages](#messages-not-sent-or-sent-twice) |
| All of it looks right | One part only: messages, a price, AI or sign-in | The part's own section below |

Then see what ran at GitHub (type every `gh` command here from inside the Lyra folder), and whether the fault is somebody else's: [GitHub](https://www.githubstatus.com), [Vercel](https://www.vercel-status.com) (the app), [Supabase](https://status.supabase.com) (database and sign-in). If one of them is down, wait for it: changing Lyra will not help.

```bash
gh run list --limit 20
```

Four rules for tired hands:

- **Change one thing, then look again.** Write down what you changed.
- **Every "off" step here can be undone.** Deleting rows cannot, so never delete any during an incident.
- **A setting changed in Vercel does nothing until the app is redeployed.**
- **Roll back no further than a build from 14 December 2026.** GitHub's jobs always run today's code from `main`, and an app from before that day cannot send connected accounts their morning and evening reads. One from before 25 December also refuses the daily goal message, so that job goes red until the fix is out.

## App down

- **You see:** pages do not open, or every page shows an error or made-up sample data.
- **Which part:** did it start just after a deploy? Vercel's Deployments list has the time of each one. If yes, it is the new build. If no, and Vercel is well, read the function logs in Vercel.
- **First safe step:** if a deploy caused it, go back to the last good build: [deploy.md](deploy.md), section 8, no further back than 14 December. If `mode` is `demo`, put the two `NEXT_PUBLIC_SUPABASE_*` settings back in Vercel and redeploy.
- **Check after:** the health answer shows the version you meant and `"mode":"live"`. Open Home, a stock page and Ask on a phone. After a rollback the Deploy Smoke job can go red on the next merge, because `main` is ahead of the live site: that is expected until the fix is out.

## Scans stopped

- **You see:** old prices, a stale mark on the scan, or a "failed" message in the operator's alert chat.
- **Which part:** the scan starts at 17 and 47 minutes past every hour, day and night. GitHub often starts one late, so one missing run is not a fault.

```bash
gh run list --workflow hourly-stock-scanner.yml --limit 6
```

  No runs at all: the job is switched off, or GitHub is down. Red runs: open the newest with `gh run view <run id> --log-failed`. Green runs but old prices: the price source gave nothing new. When the market is shut, the last bar is an old one and that is right. If `scan` says `failed` but the last runs are green, it is the [database](#database-near-its-limit-or-not-answering).
- **First safe step:** if it is off and nobody meant it to be, `gh workflow enable hourly-stock-scanner.yml`. Then start one scan by hand and wait for it:

```bash
gh workflow run hourly-stock-scanner.yml
```

- **Check after:** `scan` in the health answer says `current` or `delayed`. The Stored data page (`/data`) shows the same check in words.

## Messages not sent, or sent twice

- **You see:** no morning message, or the same one two times.
- **Which part:** find the message's own job, then its last runs with `gh run list --workflow <file> --limit 5`.

| Message | Sent by |
|---|---|
| Alerts about a stock | `hourly-stock-scanner.yml` |
| Morning and evening read, for an account | `account-reads.yml` |
| Morning and evening read, for the circle | `circle-reads.yml` |
| The operator's morning guide | `morning-guide.yml` |
| The daily goal message | `goal-message.yml` |
| Reader guides and scheduled updates, when switched on | `reader-guide.yml` |
| Daily digest, and Friday's weekly report | `nightly-maintenance.yml` |
| Reserve Bank decision | `rba-decision-alert.yml` |
| A second try at a message that was refused | `nightly-maintenance.yml`, and `delivery-watch.yml` when switched on |
| The briefings-only account's reads | The app itself, on Vercel's timer (`vercel.json`) |

- **Not sent, first safe step:** read the job's last run. The two reads and the morning guide run more than once, and a later run tries again for anyone missed. The digest has one run a weekday. `off`, `too_early` and `already_sent` in a log are normal answers. `store_unreachable` is not: look at the shared store's own dashboard (Upstash). Some copies may have gone, and a later run tries again without sending those twice. One person only: check their channel is on in Settings and still connected. **Do not start a job with `force` ticked:** it can send to people who already have theirs.
- **Sent twice, first safe step:** switch off that one job. If the second copy came at a different time from the first, look at the second-try row too. A job switched off by hand stays off until you switch it on.

```bash
gh workflow disable <file>
```

  That does not stop a run already going: `gh run cancel <run id>` does. If you cannot tell which job it is, or the app is the sender, stop the app's Telegram messages: [kill-switch.md](kill-switch.md), section 1. Before you switch off `nightly-maintenance.yml` or `hourly-stock-scanner.yml`, remember they do other work too.
- **Check after:** the message history of an account that got two. Once it is fixed, `gh workflow enable <file>`, and watch the next run send one.

## Wrong price shown

- **You see:** a price that does not match the exchange or a broker.
- **Which part:** first read the day and the source beside the price. A close from the last session is not wrong because the market has moved since. Then ask how wide it is:
  - One company: often a share split, a code that changed, or a bad figure from the source.
  - Many companies: the price source or the scanner.
  - Right on the Stored data page and wrong on another: the app is showing it badly. If that began with a deploy, roll back.
- **First safe step:** one company, change nothing: write down the code, the price, its day and the page. Many companies, stop the scan so no more are saved and no stock alert goes out on them. The app will then say the scan is old, which is true:

```bash
gh workflow disable hourly-stock-scanner.yml
```

  If a scan is running now, stop it too with `gh run cancel <run id>`.
- **Check after:** the fix belongs in the scanner or the source, never in the words on the screen. Switch the scan back on, check three companies against the exchange, and tell anyone who was sent a wrong price.

## AI answers gone

- **You see:** Ask replies with "Figures only - no model wrote this reply", or says the free answers are busy or used up.
- **Which part:** Lyra's answers come from free open models with a daily allowance. It resets at 11am Sydney (10am in winter). If the words are about the allowance, nothing is broken. If it has lasted past the reset, a provider is down or its key has stopped working: read the function logs in Vercel.
- **First safe step:** leave it. Every page and figure works without AI. If answers are wrong and not just missing, switch them off: [kill-switch.md](kill-switch.md), section 2. Do not switch on a paid model to fill the gap.
- **Check after:** ask one question and get a written answer. If an answer was wrong, add it to the [AI tests](../testing/ai-evals.md).

## Sign-in or the PIN email failing

- **You see:** people cannot sign in, or the "Forgot your PIN" email does not arrive.
- **Which part:**
  - Nobody can sign in, even with the right PIN: Supabase. Check its status page, then Authentication, Logs in its dashboard.
  - Sign-in works and no email comes: the mail service named in Supabase under Project Settings, Authentication, SMTP Settings. Look at that service's own log and its limit for the day.
  - "Too many tries, so wait a minute and try again": working as built.
  - In the iPhone app: it sends no PIN email by design. The person does it in Safari.
- **First safe step:** ask the person to look in junk, wait a minute and ask once more. Someone who knows their PIN does not need the email. Change no sign-in setting, and never ask anyone for their PIN.
- **Check after:** ask for a PIN email to your own address, open the link, and sign in.

## Database near its limit, or not answering

- **You see:** the message "Lyra database is past its 250 MB warning line", a red Nightly Maintenance run, or pages that say Lyra could not load something.
- **Which part:** open the newest nightly run and find the line that starts `RUNWAY:`. It gives the size and the days left.

```bash
gh run list --workflow nightly-maintenance.yml --limit 3
```

  The 250 MB and 300 MB lines are Lyra's own early warnings, set below the old free plan's 500 MB. The database is on the paid Pro plan now, so passing one is a job for this week, not tonight. The real limit is on the usage page in the Supabase dashboard.
- **First safe step:** near the limit, change nothing tonight. If it does not answer, check in the Supabase dashboard that the project is running, not paused or restricted. If it is refusing new rows, switch off the scan (it writes the most) and raise the limit there: that can cost money, so it is the owner's choice.
- **Check after:** `scan` in the health answer says `current` or `delayed`, and the next nightly run is green. What may be cleaned up, and when, is in [DATA-ECONOMICS.md](../../DATA-ECONOMICS.md).

## When it is over

- [ ] Everything you switched off is back on, or a note says why not. `gh workflow list --all` shows what is off. Three paid AI jobs were already off on 26 December 2026, so leave them: AI Briefing, Content Review and Daily Read.
- [ ] Three lines written down: what people saw, what broke, what fixed it.
- [ ] A test that would have caught it, in the same pull request as the fix.
- [ ] The fix is live, not only merged: a merge deploys nothing ([deploy.md](deploy.md)).
- [ ] Anyone who was sent something wrong has been told.
