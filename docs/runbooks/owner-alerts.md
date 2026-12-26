# Owner alerts - what each message means and what to do first

> **Purpose:** Every message Lyra can send its owner, by its first words: what it means, how urgent it is, the first thing to do, and the switch or setting it needs. | **Audience:** The owner, with a phone in hand and a message just in.

Read from the code on 26 December 2026. When a message is added or its words change, change its row here in the same pull request.

## How to use this page

1. Find the message by its first words. On Slack a job alert starts with a red light picture, then the same words.
2. Do the first thing in its row.
3. If something is broken for readers, go to [incident-response.md](incident-response.md). To switch a part of Lyra off, go to [kill-switch.md](kill-switch.md).

**How urgent**

| Word | Meaning |
|---|---|
| Now | Readers may be seeing an error, or getting nothing |
| Today | Something needs a person, and it can wait until you are at a desk |
| This week | It is early warning, or a list that fills in slowly |
| Wait | A later run tries again by itself. Act only if the message comes back |

## The alert channel

Every job alert below goes out through one shared step, `.github/actions/notify-failure/action.yml`. The message is the first words, then sometimes a line of detail, then a link to the run.

It needs one of these in the repository's secrets: `OPS_TELEGRAM_BOT_TOKEN` with `OPS_TELEGRAM_CHAT_ID`, or `OPS_SLACK_WEBHOOK_URL`. With all three set it goes to both places.

The tables call this **the alert channel**. "Nothing more" means the alert channel is all it needs. A job with its own switch sends its alert on a timed run only while that switch is on. `ENABLE_MORNING_GUIDE`, `ENABLE_DAILY_READ`, `ENABLE_AI_BRIEFING`, `ENABLE_CONTENT_JUDGE` and `ENABLE_TELEGRAM_ALERTS` count as on when they are not set.

**To open a run:** tap the link in the message, open the job with the red cross, then the step with the red cross. The last lines of that step say what stopped it.

## The site and the code

| It starts | What it means | How urgent | First thing to do | Needs | File |
|---|---|---|---|---|---|
| `Lyra DEPLOY SMOKE FAILED - the live site did not verify after push` | After new code reached main, the live site was down, was still on the older version after 45 minutes, or drew an error page. | Now | Open the live site on your phone. If it is broken, go to incident-response.md. If it is fine, open the run: it says whether a deploy is still owed. | The alert channel, and `APP_BASE_URL` | `.github/workflows/deploy-smoke.yml` |
| `Lyra CI is RED on main` | The checks failed on code already in main. The live site does not change until the next deploy. | Today | Read the detail line, which gives a result for each check. Hold the next deploy, then open the check that says failure. | Nothing more | `.github/workflows/ci.yml` |
| `Lyra E2E smoke is RED on main` | The tests that use the app in a real browser failed on code already in main. | Today | Hold the next deploy, then open the run and read the name of the test that failed. | Nothing more | `.github/workflows/e2e-smoke.yml` |
| `Lyra's nightly walk for dead ends is RED` | The night walk through the live version met a page that errors, a button that does nothing, or a page with no way back. Or the walk itself stopped. | Today | Open the run's page. It names each dead end and the path to it. Follow that path on the live site. | Nothing more | `.github/workflows/no-dead-ends.yml` |
| `Lyra tests: some will fail within a week (nothing is broken today)` | A test holds a fixed date that is about to pass. | This week | Read the failed job's name for one day or seven, then have that test fixed before then. | Nothing more | `.github/workflows/tests-ahead.yml` |
| `Lyra broker samples FAILED` | A sample broker file no longer loads, or gives different holdings. A reader's own file may do the same. | Today | Open the run. The failing test names the broker and the file. | Nothing more | `.github/workflows/broker-samples.yml` |
| `Lyra solo branch could not be fast-forwarded to main` | The no-account copy of Lyra has a commit of its own, so it stopped following main. | This week | Open the run and find the commit on `solo` that main does not have. Do not merge `solo` into main. | Nothing more | `.github/workflows/sync-solo-branch.yml` |
| `Lyra scheduled job STOPPED before it finished` | A scheduled job was still running at its time limit, so GitHub stopped it. The detail line names the job and its limit. A job you stop by hand, or one replaced by a newer run, sends nothing. When another job in the same run failed, that workflow's own FAILED message comes instead. | As urgent as that job's own FAILED message on this page | Open the last link in the detail line, not the one under it: it goes to the job that was stopped. See which step was running, then follow that job's own row. | Nothing more | `.github/workflows/time-limit-alert.yml` |
| `Lyra alert channel TEST - nothing is wrong.` | Somebody started the alert test by hand, and it worked. | None | Nothing. | The alert channel. Started by hand only | `.github/workflows/ops-alert-test.yml` |

## The nightly run and the database

One message a night, however many parts failed. The first words say which part.

| It starts | What it means | How urgent | First thing to do | Needs | File |
|---|---|---|---|---|---|
| `Lyra nightly FAILED:` | One or more of the three nightly parts failed. They are named after the colon. | Today | Read the detail line, then use the table below. | Nothing more | `.github/workflows/nightly-maintenance.yml` |
| `Lyra nightly: schema-drift ONLY` | Only the database checks failed. The night's work and the daily digest went through. | Today | Read the detail line, then use the table below. | The alert channel, and `SUPABASE_POOLER_URL` | `.github/workflows/nightly-maintenance.yml` |
| `Lyra database is past its 250 MB warning line` | The database passed a line Lyra drew early, well below what the Supabase plan allows. The detail line gives the size, and the days left to Lyra's own next lines at the present growth. | This week | Read the days left, then [DATA-ECONOMICS.md](../../DATA-ECONOMICS.md) for what can be trimmed. | The alert channel, and `SUPABASE_POOLER_URL`. Tuesday mornings only | `.github/workflows/nightly-maintenance.yml` |

**What the nightly detail line says**

| Words in the detail | What it means | First thing to do |
|---|---|---|
| `database unreachable` | The run could not sign in to the database. | Now. Check that the project is running in Supabase. If it is, the secret `SUPABASE_POOLER_URL` is out of date. |
| `schema drift items:` and a number above 0 | The live database and the files in `supabase/migrations` differ. | Open the run's step "Live schema vs migrations". It names each table or column. Often a migration has not been applied yet. |
| `budget breaches:` and a number above 0 | The database, or one table, is past its size limit. | Open the step "Data economics vs budgets". It names the table. |
| `schedule_watch` | A timed job Lyra expects has not run, or a scheduled read was not recorded or not delivered. | Now. Open the step "Check the scheduled jobs ran". It names the job and when it last ran. |
| `price_watch` | The check for old prices could not run. | Open the step "Check every scanned name has a recent price". |
| `no-price-for-` | A company Lyra scans has had no new price for that many trading days. The ticker follows. | Look the ticker up. It may have stopped trading or changed its name. |
| `events`, `fundamentals`, `intelligence`, `dividends`, `scout`, `insider_buys` or `crossover` | That job did not finish. | Open its step in the run. If only one failed, wait one night: it runs again. |
| `emerging_winner`, `emerging_winner_outcomes` or `emerging_winner_monitor` | A step of the emerging winner record did not finish. | Open its step in the part named emerging-winner. |

## Prices, scans and market data

| It starts | What it means | How urgent | First thing to do | Needs | File |
|---|---|---|---|---|---|
| `Lyra hourly scanner FAILED` | A scan did not finish, so scores and price alerts may be late. | Wait once. Now, if two come in a row | Look at the time on the Radar. If it is more than an hour old in US market hours, open the run. | Nothing more | `.github/workflows/hourly-stock-scanner.yml` |
| `Lyra: no scan has finished since` and a time | No scan has finished for more than three hours, on a day when the US market trades. Prices and scores in the app may be old. | Now | Go to [Scans stopped](incident-response.md#scans-stopped) and see whether the scan job is on and when it last ran. | `OPS_TELEGRAM_BOT_TOKEN` and `OPS_TELEGRAM_CHAT_ID` on the app's host | `src/lib/notifications/scan-late.ts` |
| `Lyra: scans are back.` | Scans are finishing again after the message above. It gives the time of the newest one. | None | Open the Radar and check that its time is new. | `OPS_TELEGRAM_BOT_TOKEN` and `OPS_TELEGRAM_CHAT_ID` on the app's host | `src/lib/notifications/scan-late.ts` |
| `Lyra: a company name needs checking.`, or `Lyra:` and a number, then `company names need checking.` | The price source gives a ticker another company's name, or a fund's, and two scans running agree. Lyra gives it no new score until the saved name is right. Each ticker is sent once, and nothing is renamed. | This week | Look the ticker up on its exchange's own site. If the company only changed its name, the saved name needs changing. If the ticker now belongs to another company or a fund, it should no longer be scanned under the old name. | `OPS_TELEGRAM_BOT_TOKEN` and `OPS_TELEGRAM_CHAT_ID` on the app's host | `src/lib/notifications/names-to-check.ts` |
| `Lyra price cross-check FAILED` | Two price sources disagree, or the second could not be read. The detail line gives the counts and tickers. | Today | Open one of the named companies in Lyra and compare its last close with the exchange's own page. | The alert channel, `PRICE_CROSS_CHECK` and `FINNHUB_API_KEY` | `.github/workflows/price-cross-check.yml` |
| `Lyra score record FAILED` | A past day's scores no longer match the copy kept that night, the record file was changed, or tonight's line was not written. | Today | Open the run. The log names the days. Change nothing on the `score-record` branch. | Nothing more | `.github/workflows/score-record.yml` |
| `Lyra indicators FAILED` | Too few of the market charts were up to date, one publisher has been shut for three days, or a read or save failed. | Wait once. Today, if it comes two days running | Open the run. It names the charts or the publisher. | Nothing more | `.github/workflows/indicators.yml` |
| `Lyra world sessions FAILED` | More than a quarter of the world market list was unread, or a save failed. | Wait. The next run reads the whole list again | If it comes three times in a day, open the run. | Nothing more | `.github/workflows/world-sessions.yml` |
| `Lyra economy figures - the daily read failed` | Today's Australian economy figures were not read. The last copies stay on the page. | Wait once | If it comes two days running, follow [economy-figures.md](economy-figures.md). | The alert channel, `APP_BASE_URL` and `NOTIFICATION_DISPATCH_SECRET` | `.github/workflows/economy-figures.yml` |
| `Lyra daily news FAILED` | Company news or the open feeds were not collected before a read. | Wait. It runs three times a day | If it comes twice in a day, open the run. The red step says which of the two failed. | Nothing more | `.github/workflows/daily-news.yml` |
| `Lyra company facts FAILED` | The US regulator's site refused or stopped answering, or the job stopped. The last good facts stay. | Wait. It asks again the next day | If it comes three days running, open the run. | Nothing more | `.github/workflows/company-facts.yml` |
| `Lyra filing summaries FAILED` | More than half the companies' filings could not be read, or the job stopped. | Wait one night | If it comes two nights running, open the run. | Nothing more | `.github/workflows/filing-summaries.yml` |
| `Lyra investor filings FAILED` | More than half the tracked fund managers' filings could not be read. | Wait one weekday | If it comes two weekdays running, open the run. | Nothing more | `.github/workflows/investor-filings.yml` |
| `Lyra reference stocks FAILED` | The weekly list of companies was not refreshed. | This week | Open the run. If it says the key was refused, check `FINNHUB_API_KEY`. | The alert channel, and `FINNHUB_API_KEY` | `.github/workflows/reference-stocks.yml` |
| `Lyra monthly model eval FAILED` | The monthly test of the emerging winner models did not finish. Nothing readers see changes. | This week | Open the run and see which step stopped. | Nothing more | `.github/workflows/model-eval-cadence.yml` |

## Reads and messages to people

| It starts | What it means | How urgent | First thing to do | Needs | File |
|---|---|---|---|---|---|
| `Lyra delivery watch - a message was not delivered` | In the hour before, a message was refused, may not have arrived, or a read was never sent. Or the check itself stopped. | Now | Read the detail line, then use the table below. | The alert channel, and `DELIVERY_RECOVERY` | `.github/workflows/delivery-watch.yml` |
| `Lyra delivery canary FAILED` | The test account's message did not go out and get recorded the way a reader's should. | Now | Check whether your own last read arrived. Then open the run, which names the stage that failed. | The alert channel, `ENABLE_DELIVERY_CANARY` and `CANARY_USER_ID` | `.github/workflows/delivery-canary.yml` |
| `Lyra account reads FAILED` | Some morning or evening reads for people who connected Telegram did not go, or the app did not answer. | Now, if the run says the shared store did not answer: that alert comes once a day and does not repeat. If it says some sends failed, wait for the next half hour | Open the run. One line gives the counts of sent, failed and held, or says that the store did not answer. For the store, go to incident-response.md. | The alert channel, `UPDATES_PUBLISH_SECRET`, and `ACCOUNT_READS_ENABLED` on the app | `.github/workflows/account-reads.yml` |
| `Lyra circle read FAILED` | The circle's morning or evening read did not reach everyone. | Now, if the run says the shared store did not answer: that alert comes once for each read and does not repeat. If some sends failed, the second try is half an hour after the first: wait for it, and act if it alerts too | Open the run. It says whether the store did not answer, the market board could not be read or some sends failed. For the store, go to incident-response.md. | The alert channel, `UPDATES_PUBLISH_SECRET`, and `CIRCLE_INVITE_CODE` on the app | `.github/workflows/circle-reads.yml` |
| `Lyra goal message FAILED` | The daily goal message failed for someone, or went out without a company in it. | Today | Open the run. The last line says which of the two it was. | The alert channel, `UPDATES_PUBLISH_SECRET`, and `GOAL_MESSAGE_ENABLED` on the app | `.github/workflows/goal-message.yml` |
| `Lyra morning guide FAILED` | Your own morning guide was not delivered, or could not be built. | Wait. A later run the same morning tries again | If no guide has come by 10:30am Sydney, open the run. | The alert channel, `ENABLE_MORNING_GUIDE` and `DEFAULT_USER_ID` | `.github/workflows/morning-guide.yml` |
| `Lyra reader guide FAILED` | One or more readers' guides failed. The others were still sent. | Wait once: it runs every hour | If two come in a row, open the run. | The alert channel, and `ENABLE_READER_GUIDE` or `ENABLE_SCHEDULED_UPDATES` | `.github/workflows/reader-guide.yml` |
| `Lyra RBA decision alert FAILED` | The interest rate message reached nobody, or failed for someone, on a decision day. | Now | Read the decision at rba.gov.au, then open the run to see who was missed. | The alert channel, `APP_BASE_URL` and `NOTIFICATION_DISPATCH_SECRET` | `.github/workflows/rba-decision-alert.yml` |

**What the delivery watch's detail line says**

| Words in the detail | What it means | First thing to do |
|---|---|---|
| `refused_retry=` and a number above 0 | The service said "not now", or could not be reached, and the message has not gone yet. | Do not wait for another try: the job makes its one retry before it sends this alert. Open the run to see how many, then tell the person what they missed if it matters. |
| `refused_final=` and a number above 0 | The service said no for good: the person blocked the bot, the chat is gone, or the message was too long. | If it is one person, ask them if you know them. If it is several at once, open the run. |
| `unknown=` and a number above 0 | No clear answer came back, so it may have arrived. Lyra does not send it twice. | Ask one person whether it came. |
| `no_claim=` | A read was due and was never started. | Now. Open the live site, then go to incident-response.md. |
| `two_readers=` | Two accounts are on the scheduled reads, so Lyra sent to neither. | Leave one account on scheduled reads. |
| `the retry pass or the check itself failed` | The check stopped, so it cannot say. | Open the run and read the red step. |

## Lyra's own writing

| It starts | What it means | How urgent | First thing to do | Needs | File |
|---|---|---|---|---|---|
| `Lyra: the free model pool could not answer a request at` | The free AI models could not answer someone. The message says whether the day's limit is used up or no model answered. Readers still see the figures, with no commentary. Sent once a day at most. | Today | Open `/ai-ops` and read today's counts. If the limit is used up, it starts again at 11am Sydney in summer and 10am in winter. | `OPS_TELEGRAM_BOT_TOKEN` and `OPS_TELEGRAM_CHAT_ID` on the app's host. The daily limit is `LYRA_FREE_GLOBAL_PER_DAY` | `src/lib/ai/pool-tally.ts` |
| `Lyra free daily read FAILED` | The market read on the Updates page was not published, or was saved in only one of its two places. | Wait. Later runs try again | If no new read is on the Updates page by early afternoon Sydney, open the run. | The alert channel, and `UPDATES_PUBLISH_SECRET` | `.github/workflows/free-daily-read.yml` |
| `Lyra free briefing FAILED` | Tonight's briefing was not published. | Wait for the second run, an hour later. Today after that | Open the run. It says whether no page was worth using, no item passed its checks, or the app refused it. | The alert channel, and `FREE_BRIEFING_ENABLED` or `FREE_BRIEFING_SHADOW` | `.github/workflows/free-briefing.yml` |
| `Lyra free content review FAILED` | The free review of the newest market read did not run. Readers see no change. | This week | Open the run if it comes two days running. | The alert channel, and `FREE_CONTENT_REVIEW_ENABLED` | `.github/workflows/free-content-review.yml` |
| `Lyra daily read FAILED` | The paid evening read was not delivered. | Wait for the second run, an hour later. Today after that | Open the run and read the last line. Then see [paid-ai-jobs.md](paid-ai-jobs.md). | The alert channel, `ENABLE_DAILY_READ`, and `daily_read` in `src/lib/ai/ai-components.json` | `.github/workflows/daily-read.yml` |
| `Lyra AI briefing FAILED` | The paid evening briefing was not delivered. | Wait for the second run, an hour later. Today after that | Open the run and read the last line. Then see [paid-ai-jobs.md](paid-ai-jobs.md). | The alert channel, `ENABLE_AI_BRIEFING`, and `evening_briefing` in `src/lib/ai/ai-components.json` | `.github/workflows/ai-briefing.yml` |
| `Lyra content review FAILED` | The paid nightly review of what Lyra sent hit an error. Readers see no change. | This week | Open the run. A later night picks up what was missed. | The alert channel, `ENABLE_CONTENT_JUDGE`, and `content_review` in `src/lib/ai/ai-components.json` | `.github/workflows/content-review.yml` |
| `Lyra feedback digest FAILED` | The daily count of readers' feedback was not posted. The feedback itself is safe. | This week | Open the repository's issues and read the new ones there. | The alert channel, and `ENABLE_FEEDBACK_DIGEST` | `.github/workflows/feedback-digest.yml` |

## Messages that are not alarms

These also come to the owner's chats. None means that something is broken, unless its row says so.

| It starts | What it is | First thing to do | Needs | File |
|---|---|---|---|---|
| `Morning, ` and your name | Your morning guide. Its "Loose ends" part names holdings with no quote, scores that are not current, and AI jobs that did not run. | Read "Loose ends". "Nothing outstanding." means all is well. | `ENABLE_MORNING_GUIDE`, `DEFAULT_USER_ID`, and `SUMMARY_TELEGRAM_BOT_TOKEN` with `SUMMARY_TELEGRAM_CHAT_ID`, or the alert channel's Telegram pair | `workers/stock_scanner/morning_guide.py` |
| `Lyra daily read` | The paid evening read. | Read it. | `ENABLE_DAILY_READ`, and the same Telegram settings as the morning guide | `workers/stock_scanner/daily_read.py` |
| `Lyra AI briefing` | The paid evening briefing. When it says `No briefing tonight`, the reason follows. | If the reason is the month's budget, see [paid-ai-jobs.md](paid-ai-jobs.md). | `ENABLE_AI_BRIEFING`, and the same Telegram settings as the morning guide | `workers/stock_scanner/ai_briefing.py` |
| `Tech Momentum Signal`, `Watchlist Setup` or `Signal Invalidated` | A company's score changed. It is research, not advice. | Nothing has to be done. | `ENABLE_TELEGRAM_ALERTS`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` | `workers/stock_scanner/telegram.py` |
| Another alert's name on a line of its own, then the reason and `Not financial advice.` | An alert on something you hold or watch, sent straight to your chat. | Nothing has to be done. | The same as the row above | `workers/stock_scanner/main.py` |
| `Lyra Paper Bot` | A note from the pretend trading bot. No real money moves. | Open the paper bot page if it asks for a yes. | `TELEGRAM_BOT_TOKEN` and `TELEGRAM_PAPER_CHAT_ID`, on a copy of Lyra with no accounts | `src/lib/trading/notify-delivery.ts` |
| `Bug`, `Feedback` or `Idea`, then `via in-app feedback` | A reader wrote to you. It can carry their email address, so do not forward it. | Read it. Answer a bug the same day if you can. | `SLACK_FEEDBACK_WEBHOOK_URL`, or `SLACK_FEEDBACK_BOT_TOKEN` with `SLACK_FEEDBACK_CHANNEL` | `src/lib/feedback.ts` |
| `Messaging loop, last ` and the number of days | Friday evening's count of how people took each kind of message: how many stopped, rated it up or replied. | Read the line that starts "Doing worst". | `LOOP_REPORT_ENABLED` on the app, and `UPDATES_PUBLISH_SECRET`. It goes to the circle's owners | `src/lib/messaging/loop-report.ts` |
| `💬`, then `Feedback from ` and a name | Someone in the circle rated a read, or wrote back about one. | Read it. Answer them yourself if they asked for something. | `CIRCLE_INVITE_CODE` and `TELEGRAM_BOT_TOKEN` on the app. It goes to the circle's owners | `src/lib/circle/ui.ts` |
| `🔑`, a name, then `is now an owner of the circle.` | Someone used the owner link. Owners can read the circle's feedback and remove people. | Check at once that you know them and meant it. If not, send `/kick` now with their name, or their number from `/members`. Then change `CIRCLE_OWNER_CODE` and `CIRCLE_INVITE_CODE` on the app and redeploy. Then send `/members`, and `/kick` again if they are back. | `CIRCLE_OWNER_CODE`, `CIRCLE_INVITE_CODE` and `TELEGRAM_BOT_TOKEN` on the app. It goes to the circle's owners | `src/lib/circle/handle.ts` |
| `👋`, a name, then `joined the circle.` | Someone used the invite link. | Nothing, if you know the name. If not, change `CIRCLE_INVITE_CODE` on the app and redeploy first, then send `/kick` with it, or with their number from `/members`. | `CIRCLE_INVITE_CODE` and `TELEGRAM_BOT_TOKEN` on the app. It goes to the circle's owners | `src/lib/circle/handle.ts` |
| A name, then `left the circle.`, `was removed from the circle by ` or `is no longer an owner` | The circle changed. The last two name the owner who did it. | Nothing, unless you did not expect it. | `CIRCLE_INVITE_CODE` and `TELEGRAM_BOT_TOKEN` on the app. It goes to the circle's owners | `src/lib/circle/handle.ts` |
| `🧪` and `Rehearsal`, then `only owners see this.` | A practice copy of a read, started by hand. Nobody else got it. | Read it as a check of the wording. | The same as the read it copies | `src/lib/circle/broadcast.ts` |
| `Lyra v` and a number, then `shipped` | The notes for a new version. Sent by hand, after a deploy. | Nothing. | `SLACK_UPDATES_WEBHOOK_URL`, or `TELEGRAM_BOT_TOKEN` with `TELEGRAM_UPDATES_CHAT_ID`, or `WHATSAPP_UPDATES_TO` with the WhatsApp settings | `scripts/announce-release.mjs` |

A message meant for every reader, such as the interest rate message or the daily digest, also reaches your own account. It is the same message everyone gets, so it is not listed here.

Sending STOP in one of these chats ends the reads that chat signed up for. It does not turn off the messages on this page. The reply says so (`src/app/api/webhooks/telegram/route.ts`).

## Wording to look at

Found while writing this page. No wording was changed.

**Messages that overlap**

| Messages | What they share |
|---|---|
| `Lyra CI is RED on main` and `Lyra E2E smoke is RED on main` | One bad change can send both, a few minutes apart. `Lyra DEPLOY SMOKE FAILED` can follow for the same change. |
| `Lyra broker samples FAILED` and `Lyra CI is RED on main` | Both run the broker file tests. |
| `Lyra database is past its 250 MB warning line` and the nightly alert | Past Lyra's 300 MB act-now line, both arrive on a Tuesday morning about the same thing. |
| `Lyra delivery watch` and the nightly `schedule_watch` | The same missed read can be reported by both, hours apart. |
| `Lyra: no scan has finished since` and the nightly `schedule_watch` | The same stop in scans can be reported by both, hours apart. |
| `Lyra daily read FAILED` and `Lyra free daily read FAILED`; `Lyra AI briefing FAILED` and `Lyra free briefing FAILED`; `Lyra content review FAILED` and `Lyra free content review FAILED` | Each pair is a paid job and a free one. The paid one does not say it is paid. |

**Messages that give no useful first step**

| Message | Why |
|---|---|
| These send only their first words and a link: account reads, AI briefing, circle read, content review, daily news, daily read, delivery canary, deploy smoke, E2E smoke, feedback digest, free briefing, free content review, free daily read, goal message, hourly scanner, monthly model eval, morning guide, RBA decision alert, reader guide, solo branch | They do not say what failed or whether a later run will try again. |
| `Lyra nightly: schema-drift ONLY` | It is also sent when the only trouble is the database's size, or a database that could not be reached. The first words point at the wrong thing. |
| `Lyra nightly FAILED:` with `failed workers: none` | It says this when the step that failed was the results marking, the daily digest, the trimming of old rows or the delivery sweep. |
| `Lyra nightly FAILED:` with `schedule_watch` | It does not name the job that did not run. The run does. |
| `Lyra delivery watch - a message was not delivered` | It says this even when the check itself stopped and no message is known to be missing. |
