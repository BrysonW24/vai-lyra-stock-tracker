# LOOPS.md - every loop in the system, end to end

Lyra is not a pipeline, it is a set of **loops**: each one has a trigger, does work, writes a
ledger, and something downstream reads that ledger back - usually feeding the next turn of the
same loop. A pipeline that never reads its own output is just an expensive log. This file maps
every loop top to bottom so nothing runs unread and nothing is read that never runs.

Companions: [`ARCHITECTURE.md`](./ARCHITECTURE.md) (structure - what exists),
[`HARNESS.md`](./HARNESS.md) (enforcement - what keeps it honest),
[`DATA-ECONOMICS.md`](./DATA-ECONOMICS.md) (weight - what it costs and when history stops paying).

## The loop map

| # | Loop | Trigger | Ledger it writes | Who reads it back | Standing gate |
|---|---|---|---|---|---|
| 1 | Hourly scan | GHA cron `:17`/`:47`, around the clock (the market-hours guard exists but is OFF in production - the app's freshness badge is not market-aware yet; see the workflow header) | candles, signals, scores, indicators, alerts | dashboard, loop 2, loop 4 | CI worker tests, `check:schema-drift` |
| 2 | Outcome learning | nightly 22:05 UTC | `signal_outcomes` | track record, `/signal-quality` retune | outcome job run record |
| 3 | Digest + reviews | nightly / period-end | notification events (with `ENABLE_GOAL_STANDING` on, the weekly report and monthly review also state the reader's standing against their goal, recorded on `ai_runs` as `goal_standing`) | you, on your phone | worker tests |
| 3b | Daily read (AI) | `daily-read.yml` at 09:05 + 10:05 UTC Tue-Sat; sends once per completed US session, at or after 8pm Sydney | `stock_scanner_runs` rows with `job_name = daily_read` (session sent, bars, model, effort, tokens, cost, guard removals) | the operator's Telegram; the next firing (dedupe + budget pacing) | `test_daily_read.py`, `test_ai_read_guard.py`, `test_ai_switch.py`, `check:app-columns` (summary manifest), the workflow's failure pager |
| 3c | AI briefing (web research) | `ai-briefing.yml` at 09:20 + 10:20 UTC Tue-Sat; once per reader-local day, at or after 8pm Sydney | `stock_scanner_runs` rows with `job_name = ai_briefing` (the checked items with their sources, how many were removed and why, model, searches, pages opened, tokens, cost, who was reached); `briefing_subscribers` (the no-account audience from `/subscribe`: channel, topics, holdings, status, last date served) | the operator's Telegram; every account through the notification router (`ai_briefing` events); every active subscriber - their own reorder of the same items - on Telegram through the app's bot or by email (Resend); the `/briefing` page; the next firing (dedupe, resend of an undelivered briefing, budget pacing, the repeat check; a subscriber already served today is skipped) | `test_ai_briefing.py`, `test_briefing_subscribers.py`, `test_ai_switch.py`, `check:app-columns` (both manifests), the workflow's failure pager |
| 3d | Content record + review + reader feedback | every send writes its record; `content-review.yml` at 11:40 UTC Tue-Sat reviews; a reader's tap or reply lands at once | `ai_runs` rows for every message the workers send (`agent_name` daily_read / ai_briefing / morning_guide: the text as sent, the input, `prompt_version`, mode, tokens, cost) and for every review (`agent_name` content_judge: six pillar scores, reasons, advice flag, rubric version, owned by the operator); `content_feedback` (migration 060: one row per reader per message - 👍/👎, the reason pillar, a reply as a note) | the operator, reading the record, the reviews and the feedback side by side; the next night's review (anything unreviewed inside the lookback); a prompt change shows up as a new `prompt_version` next to the scores | `test_generation_record.py`, `test_content_judge.py`, the record tests in `test_daily_read.py` and `test_ai_briefing.py`, `src/lib/feedback/__tests__`, the webhook's `feedback.test.ts`, `check:app-columns` (both manifests), the workflow's failure pager |
| 3l | Free content review (open model, no database, OFF until `FREE_CONTENT_REVIEW_ENABLED`) | `free-content-review.yml` at 23:20 UTC Mon-Fri, after the free read publishes; or by hand with `mode: eval` | nothing stored: the run summary (six pillar scores, the advice flag, the model, seconds, tokens) and a results artifact kept 30 days (the reasons) | a person reading the summary; `eval` scores each free model against the written reference verdicts in `tests/fixtures/content-review/` (exact, within one, mean distance, advice flag, better-above-worse) before anyone trusts its scores | `test_open_content_judge.py` (the borrowed rubric, the chain, the reading, the agreement maths), the workflow's failure pager |
| 3e | Morning guide (engine only) | `morning-guide.yml` at 21:41, 22:41 and 23:13 UTC Mon-Fri; once per Sydney morning at or after 8:30am, only for a US session no guide has covered, after the scanner has scored its closing bar (the last firing sends regardless) | `stock_scanner_runs` rows with `job_name = morning_guide` (date sent, session, holdings, quotes, how many were closing quotes, earnings dates found) and an `ai_runs` record per guide (owned by the operator) | the operator's Telegram (with the feedback buttons); the next firing (dedupe by date and by session); the nightly review | `test_morning_guide.py`, `check:app-columns` (summary manifest), the workflow's failure pager |
| 3i | Reader guides and scheduled updates (engine only, OFF until `ENABLE_READER_GUIDE` or `ENABLE_SCHEDULED_UPDATES`) | `reader-guide.yml` hourly; per reader, at the morning and evening times and days saved in their preference profile (otherwise their digest time and 6pm, every day), quiet hours laid over, once per slot per Sydney date | `notification_events` (`reader_guide:<slot>:<reader>:<date>`), `ai_runs` (`reader_guide` / `reader_evening`, owned by the reader), `stock_scanner_runs` (`reader_guide`, counts only) | each holder's own channels; the next firing (dedupe); the nightly digest, which stands down for holders | `test_reader_guide.py`, the workflow's failure pager |
| 3j | Delivery canary (OFF until `ENABLE_DELIVERY_CANARY`) | `delivery-canary.yml` hourly; the test account's two slots, once each per Sydney date | `notification_events` + `notification_deliveries` (`delivery_canary:<slot>:<account>:<date>`), `ai_runs` (`delivery_canary`), `stock_scanner_runs` (`delivery_canary`, counts only) | the same run reads the records back (due, claimed once, sent, recorded) and fails if one is missing | `test_delivery_canary.py`, the workflow's failure pager |
| 3k | Send queue (OFF until `ENABLE_SEND_QUEUE`; migration 077) | each firing of `reader-guide.yml` and `delivery-canary.yml`; rows written a day ahead | `send_queue` (one row per person, kind, slot and date: due, claimed, sent, not_delivered, repeat, nothing or missed; kept 60 days) | the workers claim from it before sending; a closed window with nothing recorded is marked missed and counted in the run ledger, and the canary fails on its own | `test_send_queue.py` |
| 3f | Free market read (open model, no database) | `free-daily-read.yml` at 21:35, 22:35 and 23:35 UTC Mon-Fri, then 02:35 UTC Tue-Sat (early afternoon Sydney) and 09:05 and 15:05 UTC every day as retries; once per completed US session, whichever firing gets there first, and once more if the final volume changes the facts; a served session that missed its read is caught up (`?session=`, up to five weekdays back) | Redis (`lyra:updates:`): `facts:<session>` (the rows the app served, with their hash), `facts-final:<session>` and `refreshed:<session>` (the one rewrite from the final volume), `read:<session>` (the published read: figures, prose or the reason there is none, the writer), `latest-read`, `rehearsal:<session>` | the `/updates` page (`/api/updates/latest`); the next firing (`published` on the facts answer stops a second read); the writer's own log of counts and reasons | `test_app_client.py`, `test_free_daily_read.py`, `test_free_read_lazy_local.py`, `test_run_score_chain.py`, `test_free_read.py`, `src/lib/updates/__tests__` (incl. the facts contract fixture both sides read), `src/app/api/updates/*/__tests__`, the workflow's failure pager |
| 3h | Free evening briefing (open model, no database) | `free-briefing.yml` at 09:20 + 10:20 UTC Tue-Sat; once per Sydney day, whichever firing gets there first | Redis (`lyra:updates:`): `briefing:<date>` (the items that passed, each with its source link), `briefing-dates`, `latest-briefing`, `rehearsal:briefing:<date>` | `/briefing` and `/updates` (ordered by the reader's book); the next night's run (the last 7 days of sources and headlines, so nothing repeats); the next firing (`published` stops a second briefing) | `test_free_evening_briefing.py`, `test_free_briefing_lazy_local.py`, `test_run_score_chain.py`, `test_page_text.py`, `test_personalise_vector.py` + `personalise.test.ts` (one shared vector), `src/lib/updates/__tests__`, the briefing and publish route tests, the workflow's failure pager |
| 3g | The circle (Telegram, invite-only, no database) | a member's message lands on the webhook at once; `circle-reads.yml` at 21:45, 22:15, 22:45 + 23:15 UTC Mon-Fri (morning) and 08:15, 08:45, 09:15 + 09:45 UTC Mon-Fri (evening) - one send and one retry at about 8:45am and 7:15pm Sydney in each half of daylight saving; once per member per read | Redis (`lyra:circle:`): `member:<chat>` (name, topics, holdings, read settings), `members`, `owners`, `turns:<chat>` (the last 12 turns, 7 days), `feedback` (the last 500 notes), `rating:<read>:<chat>`, `last-read`, `once:<key>`; the shared world board (`lyra:world:v1:*`, 10-30 minutes) | the member's private chat (answers, reads with 👍/👎); the owner's chat (every feedback note and every join, as it happens); `/read` re-sends the last read; the next firing (the read id is claimed once) | `src/lib/circle/__tests__` (incl. the circle policy invariants), `src/lib/world/__tests__`, the webhook's `circle-route.test.ts`, the workflow's failure pager |
| 4 | Notification delivery | every event + nightly sweep | `notification_deliveries`, `notification_engagements` | sweep, relevance tuning | `/notification-health` chain |
| 4b | Messaging loop report | every send, rating, stop, pause and trade logged within a day; Friday evening's circle read call | Redis `lyra:msg:<day>` (counts by type and channel only, 120 days) | the circle's owners on Friday evening, only when `LOOP_REPORT_ENABLED=1` (`loop-report.ts` names the type doing worst); a person changes that message | `src/lib/messaging/__tests__` |
| 5 | Scout (notice-create-learn) | nightly 22:05 UTC | `scout_items`, `scout_runs`, ideas, source scores, stoplist | Scout-tab proposals, next night's clustering | zero-writes guards, saturation flags |
| 5b | Daily news (ahead of the 8am, 12pm and 6pm reads) | `daily-news.yml` at 19:40, 23:40 and 05:40 UTC, every day | `news_items`, `ticker_news_map`, `hype_scores`, `scout_items` (items only: no ledger row or idea cards), `scout_theme_days` (which feeds answered) | the Telegram reads and the news surfaces; the nightly scout's drumbeat window | a failed run pages ops; the nightly's `check:data-economics` watches the two tables |
| 6 | Macro + calendar | hourly snap + seasonal crons | `market_context_snapshots`, calendar events | dashboard strips, loop 3 baselines | RBA no-number degradation |
| 7 | Horizon-2 workers | nightly 22:05 UTC | events, IPOs, fundamentals, news, hype | calendar, radar, detail pages | worker-failures reporter |
| 8 | AI copilot | user chat | `chat_turns`, `ai_runs`, the pool's daily tally (Redis) | twin memory, gap-miner, `/ai-ops` (last 30 days of `ai_runs`, last 7 of the tally), the ops chat | budgets, injection fence, `model-door.test.ts`, eval sets, `/ai-quality` |
| 8b | AI usage (every worker call to an open model) | each call, as it happens | the run summary's "AI calls" table (component, provider, model, outcome, seconds, tokens - never text); with the Upstash pair as Actions secrets, the rollup shared with the app: `lyra:ai-usage:<Sydney day>:<component>:<provider>:<model>` (calls, ok, failed, rate_limited, timeout, latency_ms, tokens, one latency bucket a call, and the chain outcomes fell_next / fell_figures / guard_cut) plus `lyra:ai-usage:index:<day>`, both kept 30 days; and, with the Langfuse keys, one generation per call (`<component>.write`, metadata only) on one trace per workflow run, which `run_score.py` scores (zest, guard_pass) once a free writer's output is out | a person opening a run; Langfuse; `python -m workers.stock_scanner.ai_usage report` (the last 7 days); the app's owner page reads the same keys | `test_ai_usage.py`, `test_open_model.py`, `test_free_writers_trace_capture.py` |
| 9 | Paper bot | signals + user commands | intents, orders, positions, equity snapshots | cockpit, approval gate | signed-capability approval |
| 10 | Data economics | nightly 22:05 UTC | the gate report itself | founder (ratifies pruning) | `check:data-economics` tripwires |
| 11 | Release | every push | `release-notes/`, then `version.ts` RELEASES, CHANGELOG | `/whats-new`, deploy smoke, announce | version-guard + monotonicity + CI + smoke |
| 12 | Agent learning | every incident / verifier kill | `harness-incidents.jsonl`, `.claude/content-rules.jsonl` | next session, next draft workflow | `check:ledgers` |
| 12b | Reader feedback (GitHub issues; the digest is OFF until `ENABLE_FEEDBACK_DIGEST`) | a reader posts from the feedback box, or approves the post Ask draws from their own words; `feedback-digest.yml` at 21:23 UTC every day | GitHub issues labelled `beta`; one comment a day on the pinned "Feedback digest" issue, none on a day with nothing | `/feedback-loop`, which starts from the digest and closes each issue with the version that fixes it; the reader, on the issue itself | `feedback-digest.test.mjs`, the workflow's failure pager |
| 13 | Emerging Winner model lifecycle (shadow-live) | nightly 22:05 UTC (score + monitor); manual/periodic retrain | `emerging_winner_runs`, `emerging_winner_predictions`, `emerging_winner_outcomes`, frozen `emerging-winner-model.json` | `classify()` inference, `monitor.py` (drift-guard + live calibration), `assemble_training_rows` retrain, Emerging Winners surface | worker-failures reporter, append-only ledger trigger, drift guard (frozen == served), shadow gate, `check:data-economics` |
| 14 | Indicators (deterministic facts for 200 market charts and 60 funds, and a checked daily read) | `indicators.yml` at 21:10 UTC Mon-Fri | `indicator_days` (one row per chart per new bar, kept 35 days), `indicator_summaries` (the day's compiled summary and its read, kept 400 days), `indicator_connections` (how the charts connect, 49 rows replaced in place), `stock_scanner_runs` rows with `job_name = indicators` (current count, rows written, charts not current or not read) | the next run (each chart's last stored session, so a change is reported once); the read step (the summary, once a day); no screen or message reads `read_text` yet | `test_indicator_facts.py`, `test_indicator_registry.py`, `test_indicator_job.py`, `test_indicator_read.py`, `check:data-economics` (both budgets), the workflow's failure pager |

Loops 1-2-3-4 are one circle (scan -> label -> coach -> deliver -> engage). Loop 5 is its own
circle. Loops 10-11-12 are the meta-circle that keeps the first nine honest.

---

## 1. The hourly scan loop - the heartbeat

```text
GHA cron :17 + :47 (hourly-stock-scanner.yml)
  |
  v
market-hours gate (skip outside US session)      workers/stock_scanner/main.py
  |
  v
yfinance fetch ~99 symbols (1h bars)             market_data.py  (network, NOT the DB)
  |
  v
indicators: RSI / MACD / SMA / 60-period low     indicators.py, derived_features.py
  |
  v
deterministic score (component values kept)      scoring -> stock_signal_scores
  |
  v
lifecycle vs previous signal (delta, states)     supabase_repo.get_previous_signal
  |
  +--> persist: candles, signals, scores, indicators, scanner_run row
  |
  v
alert engine: setups, portfolio risk,            alert_engine.py
watchlist + price-move thresholds   (one ticker or account failing is counted, not fatal;
  |                                  alert routing fails CLOSED: an account-owned alert never
  |                                  falls back to the operator's chat)
  |   held or watched names outside the universe are scored here into the owner's overlay
  |   rows only - no shared table, no symbol in a log          added_names.py
  |   (off unless ADDED_NAMES_SCORING_ENABLED; what is already true at first score is not sent)
  v
cooldown dedupe (6h/12h/30d by type)             recently_alerted() on stock_alerts
  |
  v
HTTP POST -> /api/notifications/dispatch  ------------->  [loop 4 takes over]
  |
  v
zero-output gate: under half the universe scored, or any account/alert error -> run row
"failed", exit 1, the workflow pages

before scoring, each ticker (ticker_health.py): no data, no bar for over 5 weekdays, or a
listing name that is no longer ours -> not scored, nothing stored, listed in the run row's
`symbols_not_scored` and a workflow warning. Open half-loop: nothing retires it automatically
```

What closes it: the next hour's run reads `get_previous_signal` from this hour's write - score
deltas and lifecycle transitions only exist because the loop eats its own output. The scanner
never reads `stock_candles` back for scoring (it re-fetches live); the stored candles exist for
loops 2 and 3.

## 2. The outcome-learning loop - the engine grades itself

The core circle of the whole product. AI explains, the deterministic engine decides, and this
loop is how the engine finds out whether it was right.

```text
nightly 22:05 UTC (nightly-maintenance.yml)      workers/stock_scanner/outcome_job.py
  |
  v
load every setup in the 90d window + stored candles, page by page (the API stops at 1,000 rows
  |   and says nothing). Older history: outcome-backfill.yml, run by hand, sends no messages.
  |
  v
label forward returns: 1d / 5d / 20d / 60d  -->  signal_outcomes (upsert; resolved rows
  |                                              never change again - the distilled learning)
  |   a result is read at the setup's own hour on the Nth day its exchange trades (outcome_days.py),
  |   never by counting hourly prices: an early close has fewer. A figure saved the old way, before
  |   this code first ran, is written back as it is. Those read a day late are corrected by hand
  |   only (outcome-day-fix.yml), old figures kept in before_day_fix (migration 145)
  |   each with its yardsticks: the average scanned name and QQQ over the same hours
  |   (outcome_baseline.py) --> "Against the market" on /track-record, whose pass mark is in
  |   src/lib/score-test.ts and was written before any result was seen. Each stock counts once in
  |   each four-week stretch; that count came after, so the first one is always shown beside it
  v
coaching follow-ups (5-day "how did that         send_followups() -> loop 4
setup actually go" messages, 14d max age,
                                                 3 a night, one per symbol)
  |
  v
/signal-quality chain: a HUMAN (or agent with    .claude/commands/signal-quality.md
a human merge) reads the outcomes and retunes
thresholds/weights in code
  |
  v
the deterministic engine scans differently  -->  [back to loop 1]
```

Any prune of `stock_signals` runs after labelling, never before: an unlabelled setup that is
deleted is missing from the track record for good. `scripts/prune-old-rows.sql` is the next
step of the same night, runs only when labelling succeeded, and refuses to delete while any old
setup is unmeasured.

What closes it: retuning is evidence-gated ("no sample, no claim") and lands as a reviewed code
change - the engine itself stays static between ratified retunes. The rebuild is full-history
by design. Known gap: the API returns 1,000 rows whatever the rebuild asks for, so its
saturation ERROR cannot fire. The public
`/track-record` page reads `signal_outcomes` raw - the loop's honesty is a product surface.

## 3. The digest + review loops - cadence stack

```text
daily (Mon-Fri nightly)      weekly (Fri)           monthly / quarterly / yearly
      |                          |                          |
      v                          v                          v
digest_job: last 24h of     digest_job: last 7d     review_job: period baseline vs now
signals + alerts, plus      "the week that was"     - baseline close = first candle at/after
earnings/IPO T-1 notices    + AUD-terms line from     period start (up to 5 grace days late)
(event_radar over loop 7's  market_context          - benchmark ("you vs S&P 500") line from
tables) and the CGT         snapshots [loop 6]        market_context_snapshots [loop 6]
365/30-day radar (from
portfolio purchase dates)
      +----------+---------------+--------------------------+
                 v
       notification event (dedupe-keyed per user+day/period)  -->  [loop 4]
```

What closes it: nothing writes back - these are read-out loops. Their retention needs are what
bind loop 10's horizons (the yearly review baseline is WHY candles keep 380 days, not 180 -
audited in [`DATA-ECONOMICS.md`](./DATA-ECONOMICS.md) section 6).

### 3b. The daily read - the engine's figures, Claude's prose, one message per session

```text
daily-read.yml fires 09:05 and 10:05 UTC (Tue-Sat)   <- two crons because UTC ignores daylight saving
      |
      v
switch job: ai-components.json sets daily_read to paid?  --no--> the read job is skipped (ai_switch.py logs why)
      | yes
      v
daily_read.py: local time >= SUMMARY_SEND_AT (20:00 Sydney)?  --no--> exit 0
      | yes
      v
newest scored session == last session on the ledger?  --yes--> exit 0 (nothing sent)
      | no (and >=60% of scored names are on that session, scored through to its close)
      v
build_facts(): session move per name from the stored candles (prior close and first bar agreed
across the universe), breadth at the close / after the first hour / from there to the close,
leaders and laggards, group averages, status at the close vs the previous close, names invalidated
during the session and still out, biggest score moves, the operator's book (every active position,
"not scanned" when the scanner does not cover it), the macro snapshot IF
payload.us_session_date == the session date
      |
      v
build_sheet(): the facts as sentences, each figure registered to its owner (ticker / general)
      |                                   month-to-date spend from the ledger >= budget? -> figures only
      v                                   measured cost x weekdays left > budget left? -> effort - 1
Claude (SUMMARY_MODEL, SUMMARY_EFFORT, server-side refusal fallback) writes three short paragraphs
      |
      v
ai_read_guard: unknown figure / wrong owner / wrong direction / unknown ticker -> sentence out;
a true figure given the wrong meaning (read_meaning.py: a count on the wrong status, a group
ranked wrongly, a ticker in the wrong group or sent to a status it does not hold) -> sentence out;
a number written as a word is read as that number first;
advice -> read out; < 2 sentences left -> read out (figures still sent)
      |
      v
ledger row (status running, cost on it) -> Telegram HTML (bold sections, one emoji each; silent
inside SUMMARY_QUIET_HOURS) -> ledger row (success + session) | (failed, session NULL -> retried at
the next firing, job exits 1 -> pages)
```

What closes it: the ledger. `last_session_sent()` is read from `stock_scanner_runs` on every
firing, so a delivered session is never re-sent and an undelivered one always is; `month_spend()`
and `choose_effort()` read the same rows (the hourly read's rows from v0.132.2 included), so the
US$ ceiling (`SUMMARY_MONTHLY_BUDGET_USD`, default 10) holds without any other store. The guard's
removal count is on every row - a rising count is the signal that the prompt or the fact sheet has
drifted. This read goes to the operator's chat only. The message text is not stored
anywhere (the ledger table is globally readable; the text names the operator's holdings).

### 3c. The AI briefing - the web's facts, checked against the pages they came from, for everyone

```text
ai-briefing.yml fires 09:20 and 10:20 UTC (Tue-Sat)   <- a quarter hour after the read, same DST trick
      |
      v
switch job: ai-components.json sets evening_briefing to paid?  --no--> the briefing job is skipped
      | yes
      v
ai_briefing.py: local time >= BRIEFING_SEND_AT (20:00 Sydney)?  --no--> exit 0
      | yes
      v
today's date on the ledger (payload.date)?  --yes--> exit 0 (nothing sent)
      | no
      v
today's research stored but undelivered (payload.date NULL, items present)?  --yes--> resend it, no model call
      | no                                  month-to-date spend >= BRIEFING_MONTHLY_BUDGET_USD? -> note only
      v                                     measured cost x weekdays left > budget left? -> effort - 1
research(): Claude (BRIEFING_MODEL, BRIEFING_EFFORT) with web_search (max BRIEFING_MAX_SEARCHES)
and web_fetch (max BRIEFING_MAX_FETCHES, capped page size), briefed with the last US business day,
the last 7 days' items (do not repeat) and the scanned universe (symbol tags); the server-side tool
loop is resumed across pause_turn; the turn ends with the publish_briefing tool call
      |
      v
briefing_guard: every cited source must have been returned by a search or opened by a fetch; at
least one opened as text; every figure in the item must appear in the item's own sources; no
advice; listed = ticker, private = no ticker; a source cited in the last 7 days = a repeat -> item out
      |
      v
ledger row (status running, the kept items + cost on it) -> operator's Telegram (HTML, split at
item boundaries; silent inside SUMMARY_QUIET_HOURS) -> one `ai_briefing` event per account through
the notification router (push / chat where connected; gated by the digest preference)
-> every active `briefing_subscribers` row (the no-account audience): the same items reordered
   per person - holdings hits first, then their topics - as HTML to their chat through the app's
   bot, or as a branded email through Resend with a signed one-click unsubscribe; each row stamped
   with the date served, so a resend firing never serves anyone twice; a 403 from Telegram
   (bot blocked) retires the row instead of retrying it for ever
-> ledger row (success + date, who was reached) | (failed, date NULL -> resent next firing, exit 1)
      |
      v
/briefing reads the newest ledger rows: tonight in full, earlier evenings folded
```

The subscribe-by-link leg (v0.134.0) - how a person gets in and out with no account:

```text
/subscribe (public) -> POST /api/subscribe: three answers -> briefing_subscribers row, status pending
      |
      +-- Telegram: the page shows t.me/<bot>?start=s<token>; tapping it makes Telegram send
      |   `/start s<token>` FROM THAT CHAT to the webhook -> row gets the chat id, status active
      |   (ownership proven by delivery, nothing typed); the page polls GET /api/subscribe?token=
      |   until it flips. STOP (or /stop) from the chat -> status unsubscribed (reason stop).
      |
      +-- Email: a confirmation link signed HMAC(secret, "confirm:<id>") -> opened -> status active;
          every briefing email carries HMAC(secret, "unsubscribe:<id>") + List-Unsubscribe-Post ->
          status unsubscribed (reason link). The same secret signs both sides (app and worker).
```

What closes this leg: the row itself. Nothing is deleted - `unsubscribed` rows with their reason
(`stop`, `link`, `blocked`, `replaced`) are the audit trail, and the partial unique indexes keep one
live subscription per chat and per inbox. The worker reads only `status = active` and writes
`last_sent_date`, `sent_count` and `last_error` per row, so the question "did this person get
tonight's briefing?" has one answer. The same deep-link mechanism now connects ACCOUNTS too:
Settings > Notifications > Connect Telegram mints a `channel_pairing_codes` row (hash only, 10
minutes) and the bot's `/start p<code>` writes the chat into `notification_channels` as a verified
channel - the step that none of the four production accounts had completed by hand. The same
act writes `telegram_chat_proofs` (server only, private chats; STOP removes it), which is what the
account download and deletion trust for records held under a chat.

The spine (v0.136.0, the founder: "call out groups ... robotics, semiconductors, AI, minerals,
quantum ... new filings, IPOs, venture capital, small caps, government spending"): every item
carries a `theme` - one of the app's own theme slugs (`src/lib/generated/themes.json`, pinned
equal by a test, so a heading in the message is a `/themes` page in the app) - and a `desk`
(`news`, or one of the four standing desks `ipo`, `venture`, `government`, `small_cap`). The
message is a section per theme with items, then every desk every night: its items, or the model's
one-line note (`desk_notes`, blanked by the guard if it carries a figure or advice, since a note is
not source-checked). Subscribers choose from the same themes and desks; their themes lead and a
chosen desk is the only desk they get.

What closes it: the same ledger, with one more row type. `last_date_sent()` stops a second send,
`pending_items()` turns a delivery failure into a resend rather than a second research bill,
`covered_from_runs()` feeds both repeat checks (the model's list and the guard's URL set), and
`month_spend()` / `choose_effort()` are the daily read's, applied to this job's own rows and its own
ceiling (`BRIEFING_MONTHLY_BUDGET_USD`, default 40 - the research is twenty to forty times the cost
of a read because every search iteration re-reads the whole context). The ledger row carries the
items themselves, on purpose: the table is globally readable and the briefing is for everyone, so
the page reads what was sent. The count removed by the guard and its reason categories are on every
row - a rising "figure not in source" count means the model has started converting units again.

### 3d. The content record, the nightly review and the readers' buttons - what we sent, how good it was, and why

The founder's ask (2026-10-13): "proper reviewing over what content it is that we send out ... if
we do get feedback, we have ideas on why". The review that day could recover only three of the
first twelve generated texts - the rest had gone to Telegram and nowhere else.

```
  daily read / AI briefing / morning guide
        |  composed message (every part, as the operator gets it)
        v
  ai_runs row  -- generation_record.py, written BEFORE the send --------------------------+
   text, input (fact sheet / research brief), prompt_version, mode, tokens, cost            |
   owner: the operator for the read and the guide (they carry the book); none for the      |
   briefing (every account already sees it)                                                 |
        |                                                                                  |
        v                                                                                  |
  Telegram message + [👍 Useful] [👎 Not for me]   (callback_data fb:<row id>:u|d)          |
        |  tap / reply                                                                      |
        v                                                                                  |
  /api/webhooks/telegram -> content_feedback (one row per reader per message)               |
   rating, then the reason chip = a review pillar; a reply = a note                         |
                                                                                           |
  content-review.yml 11:40 UTC  -> content_judge.py  <------------------------------------+
   (only when ai-components.json sets content_review to paid; the switch job skips it otherwise)
   six pillars 0-5 with reasons, advice flag, measures (words, figures/100 words, themes,
   desks, holdings named) -> its own ai_runs row (content_judge), owned by the operator
```

A rehearsal (`LYRA_REHEARSAL=1` on either worker) is the same path with the sends cut: the model
call is real, so its cost is on the ledger and its text is on the record (`mode: rehearsal`), but no
session or day is claimed, a briefing rehearsal is never resent from the ledger, and its items never
count as already covered. A dry run outside this path is spend nobody can see - the review found a
US$2.24 one.

What closes it: the record answers "what did this reader get, and which prompt wrote it" for any
message; the review puts a radar on it the same night; the buttons put the reader's own verdict on
the same six pillars, and the reader outranks the judge (Claude scoring Claude). The rubric is
versioned (`RUBRIC_VERSION`) so a change in the rubric is never read as a change in the content. The
open half: nothing yet reads the reviews and the feedback back into a page - for now the operator
reads `ai_runs` and `content_feedback` directly, and the founder's review artifact is the template.

### 3e. The morning guide - the trader's daily guide, in the founder's own layout

The founder (2026-10-13), sending a morning note from another assistant: "something to this effect
in the morning would be amazing - copy this exact structure - this is like the traders daily
guide". The structure is kept line for line - greeting with the date, Your priorities, Today in the
market, Loose ends, a coverage line, then "US markets · <session day>, USD" with each holding's
price and whether it is a closing quote or still preliminary - and filled from what Lyra knows,
since it cannot see an inbox or a diary. One line sits under the greeting (2026-12-22): what the US
holdings did in the session in percent, beside the S&P 500, and the two that did most of it
(`portfolio_move`; a lot bought that day, a stale quote or a count from before a split is left out
and counted):

```
  portfolio_positions (+ the stops and take-profit levels set)   watchlist_items (+ target levels)
  the scanner's last session (build_facts: moves, setups, groups)  market_calendar_events (today)
  Yahoo: each holding's quote (closing vs preliminary) and next earnings date
  the run ledger: did last night's read and briefing run with the model?
        |
        v
  morning_guide.py (code only - no model, no cost; it still goes out on a night the AI cannot run)
        |  ai_runs record (owner: the operator) -> Telegram with the feedback buttons
        v
  stock_scanner_runs (job morning_guide: date sent, session covered)
```

Priorities are ranked: an earnings date within a week, a stop breached or within 3%, a take-profit
reached or a watchlist "Buy under" level reached from above, then a holding that fell or lost its
setup, then one that rose or turned up - in words, never score numbers, with the session's move taken
from the closing quote where there is one. From November to March the US close is 8:00am Sydney and
the scanner scores the closing bar about 50 minutes later, so a firing that finds the session's last
bar missing waits for the next; the last firing of the morning sends what it has and says so. "Today" lists Lyra's calendar for the date and the next US open
in the reader's time, naming an NYSE holiday or early close from the table in the module (nyse.com,
read 2026-10-13; extend it each year). What closes it: the ledger's date and session stop a second
guide that morning and a Monday guide with no new session; the nightly review scores it like any
other message.

### 3i. Reader guides - the same guide for every holder, and tonight's events for their names

```
  per account with US holdings: their positions, levels, watchlist, alert preferences
        |  reader_guide.py (code only), hourly, switched by ENABLE_READER_GUIDE
        |  morning: the guide, the day after a US session
        |  evening: events for their names on the next session - nothing scheduled, nothing sent
        |  skipped: summaries off or muted, quiet hours; the router counts it toward the two a day (#61)
        v
  ai_runs record -> notification router (daily_digest) -> their push / Telegram / WhatsApp / Slack
```

With the switch on, the nightly daily digest and the T-2 earnings notice stand down for holders, so
the morning stays one message and an earnings date is said once. With `ENABLE_SCHEDULED_UPDATES` on, accounts that only watch names get both slots too, a slot with
nothing else to say carries a short update, and each message ends on one fact from
`content/trading-facts.jsonl`. What closes it: the dedupe key is
read back and stops a second send, and the fact ids in past events pick the next fact. Open: no
page yet shows a reader their past guides, and the nightly content review does not score them.

The evening briefing changed shape with it (v0.138.0, the founder: "little bites ... with a
financial fun fact"): each item is now one paragraph led by a bold one-line takeaway (`lead`, checked
by the guard like every field), and the evening ends on one fact from Lyra's own facts library
(`content/finance-facts.jsonl`) - only entries that carry a source and an https link, each checked
against that page before it was added - one per date, in turn (`fun_facts.py`).

### 3f. The free market read - the app's facts, an open model's prose, the app's own check, no database

The founder (2026-11-06): Lyra's updates should keep coming, and "the whole thing should be free,
effectively". The database is parked (the free product has no accounts), the paid model is dark, and
the paid daily read (3b) depends on both. This loop is the same read without either: the app that
serves the screen also serves the facts, an open-weight model writes, and nothing it writes reaches
a reader without passing two guards.

```text
  the app: GET /api/updates/facts
    every listed name's last COMPLETED session from Yahoo's daily bars (buildLiveSession - never
    today's moving bar; the session most names are on; at least 60% of them), scored by the
    engine the screen uses -> rows in the exact shape the worker's build_facts reads, computed
    once per session, stored in Redis with their sha256, and served unchanged after that, except for
    one rewrite from the final volume (the first writer run at least 11h after the close, only if the
    hash changed: `refresh` on the facts answer; nothing is sent to anyone)
        |
        v
  GitHub runner (free-daily-read.yml, 21:35, 22:35 + 23:35 UTC Mon-Fri, 02:35 UTC Tue-Sat, 09:05 + 15:05 UTC daily)
    free_daily_read.py: fetch the facts (the newest session; when it has its read, the newest
    earlier weekday the app served without one, via ?session= from stored facts only) -> build_facts / build_sheet / figure_sections (the paid
    read's own code, in daily mode) -> narrate_open over OPEN_MODEL_CHAIN, in two passes: the
    hosted pass asks the hosted writers (Groq's gpt-oss-120b first when the variable is unset) and
    publishes when one wrote a read the guard passed; only when none did does it publish nothing and
    say `local_needed`, and only then is Lyra's own copy of Gemma 4 E4B started on the runner for
    the local pass -> guard_ai_read + read_meaning on every candidate; the first that passes writes
    it, none passing means figures only -> the published read is scored (run_score.py: sentences
    kept and cut, zest, writer) in the log and job summary, and its chain outcomes (fell_next,
    guard_cut, fell_figures) go to the daily usage rollup
        |  POST /api/updates/publish, signed: HMAC-SHA256 over "<timestamp>.<body>"
        v
  the app, four checks before anything is stored:
    the signature is the writer's (UPDATES_PUBLISH_SECRET, +-300 s) -> the read quotes the hash of
    the facts the app itself served -> guardProse on the prose against that very sheet (a figure
    outside it, advice, a forecast: the prose is DROPPED, never edited - the figures still
    publish and the read says why it has no commentary) -> one read per session unless `replace` or that one rewrite
        |
        v
  Redis lyra:updates: read:<session> + latest-read  ->  /updates (MarketReadView), /api/updates/latest
```

What closes it: the `published` flag on the facts answer stops a second read for the session, so the
retry firings are no-ops that start no model (but for that one rewrite); a US holiday has no new session. A session that
missed its read (a failed run, a held deployment) is caught up by a later firing, as long as the app
served its facts - it answers `?session=` from the facts it stored then and never computes a past
session (404 `not_served`), so nothing is written from facts the app did not serve. A `rehearsal` is checked exactly the same way and stored where no reader
looks. The contract between the two sides is pinned by two files both test suites read:
`contracts/updates/signature-vector.json` (one signed request) and `contracts/updates/facts-fixture.json`
(what the app serves for a known set of names, written by the app's test and parsed by the real
`build_facts` in the worker's). The store is the one place the cache is not optional
(`src/lib/updates/store.ts`): with no shared store the routes say updates are not switched on, rather
than "publishing" into one instance's memory. Workers log counts, labels and reasons only - the
repository's Actions logs are public. Open: the hosted writers wait on the founder's free keys
(Groq, Cloudflare); until then every read is written on the runner, at a few tokens a second.

### 3g. The circle - Lyra on Telegram for a few invited friends, no database, no paid key

The founder (2026-11-18): share Lyra with about five friends who follow markets - one Telegram
space with a great update on how markets are moving (tech sell-offs, overseas sessions, IPOs, small
caps), where each person can also ask Lyra privately and give feedback, answered by an open model
so nobody needs a key. Nothing here needs the parked database; everything lives in the Redis the
app already holds.

```text
  JOIN        t.me/<bot>?start=c<CIRCLE_INVITE_CODE>  ->  webhook  ->  member:<chat> (+ welcome, topic buttons)
              (?start=o<CIRCLE_OWNER_CODE> makes the owner, who hears every join and every feedback note)

  ASK         a member's private message  ->  webhook returns 200, then after():
                screen it (injection)  ->  ground it: the world board (src/lib/world: about forty
                instruments, Yahoo daily closes, the tech pulse), the latest US session read, their
                holdings priced now, Lyra's engine score for any US name they named, Finnhub headlines
                and IPOs  ->  the FREE POOL only, charged to tg:<chat>  ->  guardProse against exactly
                that context  ->  their chat; the turn joins turns:<chat>
                pool off / busy  ->  the figures for what they asked about, never a made-up answer

  READ        circle-reads.yml (signed with UPDATES_PUBLISH_SECRET), both halves of daylight saving
                ->  POST /api/circle/broadcast: before the read's Sydney time = too_early, done = stop
                ->  the board, one short note from the pool (no figures in it - a sentence with a
                number is dropped; advice drops the note)  ->  each member's copy (their regions
                first, "Your names"), claimed once:read:<id>:<chat> right before it is sent and given
                back if the send fails (the retry firing reaches exactly those)  ->  their chat, with
                👍/👎; a member who blocked the bot is paused; read-done:<id> once every copy went
                CIRCLE_GROUP_CHAT_ID gets a copy with nobody's names and no buttons

  FEEDBACK    the member's own words only: /feedback, a 👎 reason (one per read), or a reply to a
              read they rated  ->  feedback  ->  every owner's chat, at once
              👍/👎  ->  ratings:<read> (chat -> u/d)  ->  /feedbacks shows each recent read's counts
```

What closes it: the owners read every note as it arrives and see each recent read's 👍/👎 counts in
/feedbacks, and change the reads or the prompts; the retry firing closes a read that did not reach
everyone, and pages when the board still cannot be read. A member's STOP also ends their briefing
subscription and account pairing (the bot's other flows); /kick removes a member. What it deliberately does not do:
answer a question in a group (only /world and /read there - a private question asked in front of
everyone is the thing this was built to avoid), use the hosted or a caller's key (pinned by
`circle-policy.test.ts`), or say what to buy. Open: the hosted writers wait on the founder's free
Groq / Cloudflare keys - until then every answer is the figures-only fallback; the board's
instruments are a fixed list (`src/lib/world/instruments.ts`); no intraday watcher, so a sell-off
is described at the next read, not the minute it happens.

**The same reads for connected accounts** (`account-reads.yml`, `src/lib/circle/account-reads.ts`; off until
`ACCOUNT_READS_ENABLED=1` on the app). Every half hour the job rings the app, which sends to each confirmed
Telegram account whose message time is due, once per chat, slot and date. A chat in the circle is left to the
circle. What closes it: each send is kept in the person's message history and counted in the messaging
ledger (`market_read`); a failed send is given back to the next ring; the off button is on every read.

**The short reads for the circle and for connected accounts** (`src/lib/circle/short-reads.ts`; off until
`SHORT_READS_ENABLED=1` on the app). Switched on, the two senders above put the composer of the three Sydney
reads (`daily-read.ts`) in each person's message: the world pulse, what is new since their own last read,
their names, and the Full read button. Who gets a read, when, how it is claimed and the buttons under it stay
as they are. What closes it: a circle chat's kept message (`short:<chat>`, eight days) and an account's
history row (`payload.editionKeys`) say what each read showed, so the next one does not show it again and
counts "new since" from that read; the chat that already has the Sydney read for a slot gets no second copy;
a person whose short read cannot be made gets the older read; the line about the new look is said to a chat
once (`short-told`). While it is off, an owners' rehearsal can ask for it (the `short` tick on a manual run of
either job), which sends to the owners only and keeps nothing. Open: switching it on is the founder's call.

**The one goal message a day** (`goal-message.yml`, `src/lib/circle/goal-send.ts` -> `goal-read.ts` ->
`goal-ideas.ts` -> `goal-note.ts`; off until `GOAL_MESSAGE_ENABLED=1` on the app). At 10am Sydney the job rings the
app, which writes to each person who set a goal (`account_goals`) and confirmed a Telegram chat: where they stand
against their path, one company worth a look with its risk beside it, or plainly that there is none. A goal that is only
an amount (`operator_profiles.goal_target_amount`) is told as how much of it they have. Sales come from the SEC filings the
app already keeps, and nothing from Finnhub is used, so there is no results date. A holding the person added themselves is counted at the close in their own `portfolio_signal_overlay` rows (`goal-own-price.ts`), read by their id alone. A weekend's message is the goal alone. A monthly amount whose day has passed is said once (`account_deposits`, then a claim).
What closes it: each message is kept in the person's history (`goal_message`, `payload.editionKeys`), so a company is
not shown again for four weeks, and the later reads that day leave it out; a chat is claimed once a day, and a send
that cannot have arrived is given back to the next ring; the off button is on every message and its answer carries
the way back; sends are counted in the messaging ledger (`goal_message`). Open: turning it on is the founder's
decision, and until the rule against goal lines (`dispatch.ts`) is lifted it goes to the owner alone and no rehearsal
runs. `goal-checks.ts` has a second way to check who it is for and whether today's has gone; the app's own log says which
was used (`ownerBy`, `claimBy`), never an email or a chat, and `why` when no owner was due.

**The three Sydney reads for a briefings-only account** (the Vercel cron `/api/notifications/briefings`,
`src/lib/circle/send-edition.ts` -> `src/lib/circle/daily-read.ts`). The cron rings at 0 and 10 past 1, 2, 7,
8, 21 and 22 UTC, which covers both halves of daylight saving. The app sends at 8:00am (morning), at 12:00pm
on Monday to Friday (midday) and at 6:00pm (evening) Sydney, within the first 15 minutes of each hour.

```
  world board + scan (latest bar and the previous session's last bar) + the reader's holdings
  and watchlist + market_events + company_events + market_calendar_events + ipos + 8-K filings
  + news_tag_snapshot (stories with the companies they name) + news_items + RBA and ABS dates in code
  + pulse-live.ts: the companies that moved most (cap-movers.ts), the week's largest contracts
  (gov_awards, kind new_contract) and each theme's place a week ago (theme-ranks.ts); each drops out alone,
  and ranks from an older close than the board's US shares are left out (read-sources.ts freshRanks)
        |
        v
  composeRead (code only, no model): one message, at most 1,500 visible characters in the morning,
  600 at midday and 700 in the evening
    morning: world pulse -> new today -> small caps -> large caps -> government spending -> themes
             on the move -> your names
    midday:  what is trading now -> new since this morning
    evening: closed and trading now -> new since midday -> tonight
        |   a section with nothing to say is left out; what does not fit is behind the Full read button
        |   every section's first line comes before the folded list of the other exchanges
        |   when the world board could not be read, the first line says which parts are missing
        |   a move says which day it is from, unless the heading above it already gave that day
        |   a market the board's copy calls open counts as shut once its closing bell has rung
        v
  one notification_events row (the claim, keys shown) -> one Telegram message -> one delivery row
```

What closes it: the next read reads the delivery rows back. Only a read marked `sent` counts as shown, so what
a failed read held (a listing, a contract, a story) is still new to the reader. A story is new when it reached
Lyra after the read before: `news_items.created_at` when the news worker stored it late (and it was published
no more than two hours before that read), else when it was published. A headline that names a company which
moved is introduced as "In the news", never as the reason for the move.

The Full read button opens `/updates/read` (`src/lib/circle/full-read-data.ts` -> `full-read.ts`): the world
board and everything the message has no room for (every headline, big moves, how Australia compares, SEC
filings and 13F positions, new listings, coming up). It reads the same stored inputs through
`read-sources.ts`. The market part is the same for everyone and is kept for ten minutes; the reader's own
names, the day's setups and the names under US$5 are read for each signed-in visit and never cached.

What closes it: the event's `editionKeys` are read back for seven days, so a later read does not repeat an
article, filing, listing or event. The message history shows the read. A read that fails keeps its claim, so
nothing is sent twice, and the delivery row's `error_message` says why. Open: the company moves in small and
large caps, new government contracts and last week's theme places have a place in the message
(`src/lib/circle/pulse-inputs.ts`) and no source wired to it yet, so those lines are left out.

### 3h. The free evening briefing - the open feeds, pages the job opened itself, no database

The paid briefing (3c) needs a paid model and the database. This is the evening briefing without
either, on the same store and the same signed door as the free read (3f).

```text
  GitHub runner (free-briefing.yml)
    check: GET /api/updates/briefing?date=  ->  tonight's already published = stop, no model started
        |
        v
    free_evening_briefing.py: the feeds in content/scout-sources.jsonl -> ranked in code (themes,
    names, recency, nothing covered in the last 7 days) -> each chosen page OPENED by the job
    (page_text.py) -> one open-model call per page for one item -> the briefing guard: every figure
    in the text the model saw, no advice, no price call, the ticker printed on the page
    Two passes: the hosted pass asks the hosted writers (Groq first) page by page and sets aside a
    page none answered; when pages were set aside, the briefing is not full and Lyra's own model is
    in the chain, it keeps the evening in a file on the runner (FREE_BRIEFING_STATE, never logged),
    publishes nothing and says `local_needed`; only then is Lyra's own model started, for the
    set-aside pages alone, within what is left of the deadline. The evening is scored once it is out
    (run_score.py: items kept, removed, skipped, zest, writers) and its chain outcomes go to the
    daily usage rollup
        |  POST /api/updates/publish (kind: briefing), signed
        v
    the app checks every item again (briefing-check.ts) and drops what fails; with none left it
    stores nothing, so a later firing may try again
        |
        v
    Redis briefing:<date> -> /briefing and /updates, items touching the reader's book first
```

What closes it: tomorrow's run reads the last seven days of published sources and headlines and does
not repeat them. A paywalled or script-only page is dropped, never replaced by the feed's summary.
Open: it is shown in the app only - nobody is sent it yet (subscribers still depend on the paid
briefing, which is switched off).

The shadow (FREE_BRIEFING_SHADOW=1, or the `shadow` input by hand) runs the same evening with no publish
secret and no publish call, and writes the guard's pass rate and each source and wording check to the
run summary as counts. A week of those summaries is the evidence before FREE_BRIEFING_ENABLED is set.
The chain asks free providers only (the runner's own copy, Groq, Cloudflare); any other provider
named in OPEN_MODEL_CHAIN is left out.

## 4. The notification loop - deliver, hold, sweep, learn

```text
event arrives (loops 1/2/3/5/6/7/9)              src/lib/notifications/dispatch.ts
  |
  v
dedupe probe (user_id + dedupe_key;              notification_events (unique index backstop)
day-scoped keys for digests, LIFETIME keys
for portfolio/watchlist thresholds)
  |
  v
route: prefs, relevance, quiet hours             routeNotification (explicit timezone)
  |
  +--> deliver now: push / telegram / slack /    every internal link tagged ?nid=&ch=
  |    whatsapp (each attempt -> deliveries)
  |
  +--> HOLD (quiet hours / instant off) -> notification_deliveries status=held
  |
  v
held release runs at the top of EVERY dispatch   releaseHeldEvents - held rows live
for that user; the nightly sweep (22:05) exists  until released, never age out; sweep
for users with no new events + retries failed    retry window for failed chat sends
chat sends once (24h window)                     is 24h
  |
  v
user taps a tagged link -> beacon POST           NotificationEngagementBeacon ->
/api/notifications/engaged -> first              /api/notifications/engaged
(event, channel) wins
  |
  v
notification_engagements - the behavioral        [future: relevance tuning reads which
ledger: which alerts actually got acted on       alert types earn taps -> better routing]

...and the loop runs BOTH ways: replies in the   src/app/api/webhooks/telegram/route.ts
same chat are commands - a closed set (status,   (+ whatsapp) -> InboundCommand, a closed
portfolio, watchlist, today, mute, unmute,       enum in src/lib/notifications/types.ts
paper, approve, reject, killswitch). mute/
unmute write routing prefs [back into this
loop]; approve/reject drive loop 9's gate
```

What closes it: today, engagement accumulates and routing does not yet read it - that is the
open half of this loop, by design (ship the ledger first, tune from evidence later). The
`/notification-health` chain audits the delivery side; loop 10 audited this table as
keep-forever (lifetime dedupe keys + findings projections).

## 5. The scout loop - notice, create, learn

Three sub-loops sharing one nightly run (`workers/scout/main.py`):

```text
NOTICE (every night)
  fetch 37 free sources (36 open RSS; 1 API on a free   workers/scout/sources.py,
  Finnhub key)                                          providers.py
  |
  v
  dedupe -> deterministic attach to vertical themes     attach.py (theme_phrases.py +
  (attach-exception ledger enforced - a corrected        company names; exceptions from
  mis-attach can never recur)                            scout_attach_exceptions)
  |
  v
  stamp_outcomes BEFORE clustering: human verdicts      workers/scout/outcomes.py
  on scout cards                                        (verdicts shape the SAME night's
  -> accepted: credit scout_source_scores               clustering, not next week's)
  -> declined: debit + entity -> scout_stoplist
  |
  v
  persist scout_items (90d retention, nightly prune)
  |
  +-> scout_theme_days: stories per feed per day, by      theme_days.py (4 feeds; every
  |   theme, kept for good. Numbers only. No row = the    run marks who answered, the
  |   feed was not read, never a quiet day                nightly counts the last 7 days
  |                                                       and older missed days it can
  |                                                       prove were read, up to 90)
  |
  +-> scout_company_days: stories that name a company,    company_days.py (the same 4 feeds
  |   per feed per day, kept for good. Numbers only.      and the same days; the nightly
  |   Read by "News this week" on a stock's page          counts the last 7 days and adds
  |                                                       any older day the themes have)
  |
  v
  14-day unmapped window (5,000 cap, saturation-loud)
  -> cluster: >=3 items from >=2 sources, stoplist-aware  cluster.py
  -> scout proposal cards (community_ideas origin='scout', dedupe_key upsert,
     shown on the Scout tab - never the Ideas tab) + drumbeats
     ("2/3 items - needs one more source")
  -> scout_runs ledger row (feeds the Scout tab)
  |
  v
  gap-miner: recurring unmapped copilot topics           gapminer.py (counts only,
  (>=3 turns, >=2 users, 30d) -> content-gap cards        never quotes or identities)

CREATE (on founder acceptance)
  card status -> planned  =  the queue                   npm run scout:queue
  |
  v
  /draft-vertical chain: evidence -> author +            .claude/commands/draft-vertical.md
  adversarial-verify workflow (seeded with               (reads .claude/content-rules.jsonl)
  content-rules) -> integrate -> PR. Agents draft,
  HUMANS merge - always.
  |
  v
  merged vertical -> attach() has a new theme -> tomorrow's NOTICE maps more of the world

LEARN (every night, before clustering)
  accepted/declined verdicts -> source scores + stoplist -> the same night's NOTICE clusters better
```

What closes it: all three arrows point back into the nightly run. A declined idea is never
re-filed (stoplist), a wrong attach is never repeated (exceptions), a source that keeps
producing accepted ideas earns rank, and every merged vertical widens what the scout can see.

## 6. The macro + calendar loops

```text
each in-session scan:    market_context_snapshots (regime + payload)  workers/stock_scanner/main.py
                           -> dashboard macro strip (latest row)      (after the market-hours gate,
                           -> review + weekly baselines [loop 3]       so US-session hours only)
                              (earliest row at/after period start)

seasonal weekday crons:  RBA decision alert (rba-decision-alert.yml; gated on Sydney wall-clock
                           time by rba_schedule.py, so the cron need not track daylight saving)
                           -> statement fetched + parsed by regex; if no number parses, the
                              alert DEGRADES to "decision out, read it here" - never invents

nightly (in digest_job): market_calendar_events seeded + maintained   macro_calendar.py
                           (FOMC + RBA dates are hand-kept from the published calendars; a test
                            goes red when either has under 60 days of dates left)
                           -> calendar board; loop 3 sends the earnings/IPO T-1 notices
                              and the CGT radar built on these + portfolio dates

four weekday crons:      world_sessions (each market's completed daily close)  world-sessions.yml
                           -> world board + circle reads take these first, live when the market
                              has moved on                                  src/lib/world/stored.ts
                           size: 243 instruments x ~260 sessions = ~63,000 rows a year, about
                           19 MB with the key; nothing prunes it yet
                           then, if MARKET_EVENTS_ENABLED=1: index and chip moves -> market_events
                              (no reader yet)                               workers/market_events

Vercel cron 13:00 UTC:   /api/ingestion/gov-awards - daily federal-award pull (6h-cached,
                           live/mixed/sample provenance) -> ingestion proof surfaces
```

daily 01:50 UTC:           economy-figures.yml -> POST /api/ingestion/economy -> every ABS series
                           -> shared store (Redis, 120 days from the last good read, no table)
                           -> /economy and the Chart Pack read it first; with no ABS copy, six figures
                           come from the RBA's tables, marked so (src/lib/economy/stand-ins.ts)

hand-kept release dates:  the "Next figures" line on /economy tiles (src/lib/economy/release-dates.ts)
                           RBA board decision days + ABS CPI / labour force / WPI / national accounts
                           days, typed from the published calendars (no feed); a tile shows nothing
                           before the day the calendar was read or after the last month read.
                           QUARTERLY RE-CHECK: re-read abs.gov.au/release-calendar/future-releases
                           (six months ahead) and the RBA board schedule, extend ABS_RELEASE_DAYS and
                           ABS_HELD_FROM/TO; release-dates.test.ts goes red 21 days before either runs out

What closes it: the yearly review (loop 3) reads the January snapshot a year later - the
longest-memory read in the system, and the reason `market_context_snapshots` keeps 372 days.

## 7. The horizon-2 worker loop - the world outside the tickers

```text
nightly 22:05, before the digest so tonight's digest sees today's world:
  events_worker        -> company_events, ipos, event_risks     (earnings/IPO radar T-1)
  fundamentals_worker  -> NOTHING: the live Finnhub mapping is not built, and it says so
  intelligence_worker  -> news_items + hype_scores              (needs migration 049 applied)
each: || echo >> worker-failures  ->  "Report worker failures" step fails the run at the END
                                      (best-effort must never mean invisible)
```

What closes it: calendar + radar + detail surfaces read these tables next morning; failures
page via Telegram/Slack. `FINNHUB_API_KEY` unset = the three skip with a notice and the step
passes (free key, so setting it is upside). With a key, a refused call is an error, never an
empty result. No live run with a key has happened yet: check the first one by hand.
Weekdays, `investor-filings.yml` reads each tracked manager's newest 13F-HR from SEC EDGAR into `investor_filings` (the Investor Radar page); with no new filing it reads only the submission lists. Tickers come from OpenFIGI by CUSIP; a name with none is shown by name.

Nightly, `filing-summaries.yml` reads the newest SEC filings of the companies the scanner covers (the forms /filings lists) and writes a short summary of each new one into `filing_summaries`: at most 12 a night, none older than 7 days, no backfill. Open models only. Each line carries the verbatim passage it came from; a line is kept only when that passage is in the filing, its numbers are in the passage, it is not advice, and a second model (a different one whenever the chain has two; the row says when it was not) supports it. Fewer than two lines left means no row, and the filing keeps its EDGAR link. A filing the checks refuse on two nights is left alone after that: each night's run record (`stock_scanner_runs`, job `filing_summaries`) hands those counts to the next, and the log says how many were skipped.
Weekly (Sunday evening UTC), `reference-stocks.yml` profiles a batch of Finnhub names into `reference_stocks` (the type-ahead list, with market cap and website domain); the type-ahead reads it through `/api/reference/stocks`. If Finnhub refuses an exchange's list the run names it, carries on with the others and takes the ASX from the ASX's own listed-companies file (name and code only); it fails only when no exchange answered.
Open half-loop: `fundamental_snapshots` / `valuation_metrics` have no live writer and no reader.
/fundamentals does not use them: the web server reads each scanned name's latest annual figures from
SEC EDGAR company facts (no key, no table), at most once a day per name, kept in the shared cache
(`src/lib/sec/`). It is a read on demand, not a job: a view starts it and finishes it after
answering.
A small company's page asks SEC for that one company's filing list when it is opened (`src/lib/sec/company-filings.ts`),
held in the shared cache for twelve hours, with no table and nothing read ahead.

## 8. The AI copilot loop - grounded, budgeted, remembered

```text
user asks -> grounding assembled server-side       src/app/api/ai/chat/route.ts
(dashboard signals, market context, knowledge      src/lib/knowledge/ (deterministic
retrieval, injection-fenced live news)              lexical + doc-identity rerank)
  |
  v
one door for every model call: a versioned     src/lib/ai/model.ts askModel() + src/lib/ai/prompts/
prompt, its inputs labelled by whose words,       (circle chat and reads still call the pool directly)
and its own output check; one usage row a try
  |
  v
who answers (src/lib/ai/credentials.ts -> src/lib/ai/answer.ts):
  1. the user's own key (they pay, any model)
  2. a hosted key, for a signed-in reader who is     budget-tracker.ts (2k/run, 250k tokens/day);
     entitled to it (model pinned, budget-metered)   when the house cannot answer, step 3 does
  3. the FREE POOL of open models, for everyone      src/lib/ai/free-pool.ts: Cloudflare Workers AI,
     else, no sign-in (v0.140.0) - capped per        then Groq, in order, ONE short attempt each and
     caller (6/min, 40/day; IPv6 by /64) and for     35 s overall; a provider that answers 429 is
     the pool (2,000/day) in Redis, charged BEFORE   left alone for its Retry-After (Redis key
     the call. Chat uses it; the brief and signal    pool:cool:<provider>:<model>). Own queue and
     explanations only when a reader TAPS for them   circuit breaker (pool:<provider>)
  |
  +--> pool out or stumbling -> the engine's own    src/lib/ai/figures-answer.ts (code only, never
  |    figures, without commentary                    sample data as today's)
  v
answer (research only, never advice, never         guardProse + policy.ts; advice wording from
an invented number, no forecasts)                   contracts/guardrails/advice.json - the same file
                                                    the workers' guard reads
  |
  +--> ai_runs (durable audit trail, AI-SEC-05)    -> /ai-ops metrics + token cost
  +--> chat_turns (twin-consented users only)      -> newest-8 seed the NEXT session's
  |                                                   prompt (a returning user is not a
  |                                                   cold start)
  +--> unmapped recurring topics -> gap-miner [loop 5] -> content-gap cards
```

What closes it: memory (chat_turns) and demand signal (gap-miner) both feed forward; `/ai-quality`
chain audits groundedness; the scout brief on idea cards runs the same budgeted path with
server-side evidence grounding and a template fallback that stands when anything fails.

Facts a reader asks Lyra to remember live in `person_facts` (migration 083, `/api/memory`): only
the reader's own act adds one, at most 40 live for each reader and each stops being read after a year
(the database holds both, migration 109), and "forget everything" also removes the
saved turns. **Open half-loop:** no answer reads these facts yet.

The free pool reports itself (`src/lib/ai/pool-tally.ts`): a count a day in Redis of requests
answered, not answered and refused by the daily ceiling, kept 35 days. `/ai-ops` shows the last
seven, and the first failure of a day is sent once to the operator's ops chat when the app's host has
`OPS_TELEGRAM_BOT_TOKEN` and `OPS_TELEGRAM_CHAT_ID`.

What a free model is shown: the question, the conversation, the scan, and a one-line tone
instruction derived from the experience and risk comfort the reader entered. A no-account reader's
own book (holdings, watchlist, cash and goal settings, all held in the browser) is sent only while
they have "Include my book" ticked in the chat (`src/lib/ai/share-book.ts`); otherwise the request
says `withheld` and the model is told it cannot see the book, and the brief card's "plain English"
button sends the market lines of the brief only. Unticking it starts a new chat, because earlier
turns travel with every question. The UI decides whether to show the free-model disclosure with
`whoAnswers()` (`src/lib/ai/who-answers.ts`), pinned case for case to the server's resolver. A row
the no-account screen kept from the authored sample because its live recompute failed
(`SignalRow.sample`) reaches neither the model, the brief, nor the figures-only answer.

Timing: the routes allow 60 seconds, and chat budgets 52 of them from its first line - the model
step gets what is left after the data is loaded (`deadlineMs`), 45 at most. Inside that, a house key
with the pool behind it gets one attempt of up to 15 seconds, and the pool gets the rest, never more
than 35: each provider the smaller of 20 seconds and what is left, time in its queue included, and
the request itself is cancelled when the time is up. With too little left the pool tries nobody and
chat answers with the figures. A handover from the house key is logged as `lyra.ai_house_handover`
with the reason, so a wrong model id or a revoked house key cannot fail quietly behind free
answers; a call that timed out waiting in the queue is not counted against a provider's circuit.

Wording: the advice and forecast rules (`contracts/guardrails/advice.json`) carry no exemptions.
"Add NVDA to your watchlist? Tap confirm" is stopped like any other instruction on a named stock,
because every rule that tried to let it through could be talked around. When a reader asked for
that action in so many words, chat shows the offer in the app's own words instead
(`src/lib/ai/action-offer.ts`).

## 9. The paper-bot loop - practice trades, gated hands

```text
signals [loop 1] -> bot proposes intents -> APPROVAL GATE (signed capability per intent -
user approves in cockpit; date-less dedupe key holds for the intent's life) -> paper orders
-> positions -> equity snapshots -> cockpit performance view -> user adjusts strategy ->
next proposals
```

What closes it: the human approval IS the loop's hinge - the bot never trades unapproved, and
the flag feed is per-user. (Active development lane - see CHANGELOG for current state.)

## 10. The data-economics loop - the database watches its own weight

```text
nightly 22:05 (schema-drift job)                   scripts/check-data-economics.mjs
  |
  v
measure: DB MB vs 250/300 MB tripwires; every
monitored table vs its budget; sunk rows past
each AUDITED benefit horizon; 7d write rates
  |
  +--> green: report only (weight next to worth - every table names what it feeds)
  +--> red: nightly fails, Telegram/Slack page fires
  |
  v
scripts/prune-old-rows.sql (nightly, after the     under PRUNE_OLD_ROWS, on since 10 Dec 2026
outcome job) deletes past the section 6            ('dry-run' or 'on'); a check never deletes
horizons -> tables plateau -> free tier holds (~130 MB bounded
plateau + ~60 MB/yr learning tables)
```

What closes it: the gate's sunk-row report is the standing evidence for the next retention
decision - act on measurement, not memory. Horizons came from a 12-agent adversarially-verified
read-path audit (2026-07-18).

## 11. The release loop - every change announces itself

```text
edit code -> write one release note                 release-notes/<branch>.json
  -> git push
       |- pre-push: version-guard (note or bump required for src/supabase/workers/public;
       |  a stamped version must move up)
       |- CI: version-guard, type-check, lint, vitest, build, pytest,
       |      check:chains, check:ledgers, check:onboarding(+contract),
       |      check:migrations, migrations-from-zero
  -> merge; main holds the note, the version has not moved yet
  -> npm run release:stamp  -> pull request: RELEASES, package.json, CHANGELOG (one entry per note)
       |- Production build refuses while a note is still waiting
       |- Deploy Smoke: live site serves >= the stamped version, surfaces respond
       |      and four pages open in a browser with no error page or boundary
  -> npm run announce -- --since <old version> -> Slack/Telegram/WhatsApp
  -> /whats-new in-app changelog renders the same RELEASES array
```

What closes it: the version badge users see and the announce message you receive are generated
from the same array the gate enforced - the loop cannot claim a ship that did not happen. Two
sessions share this tree daily; numbers are given out once, on main, so they cannot collide.

## 12. The agent-learning loops - the harness learns too

```text
something breaks in a new way
  -> incident + root cause + the gate it earned    harness-incidents.jsonl (repo root)
  -> next session greps the ledger BEFORE          (12+ seeded incidents: version races,
     debugging a familiar failure                   silent skips, tz tests, demo forks...)

a verifier kills a claim in a draft workflow
  -> rule appended                                 .claude/content-rules.jsonl
  -> /draft-vertical seeds BOTH author and
     verifier prompts with every rule -> the
     next vertical starts where the last ended

both ledgers: npm run check:ledgers in CI - a ledger that stops parsing stops teaching.

standing maintenance loops (skill chains - every code section has an owning chain,
enforced by check:chains):
  /production-keeper    keep the deployed thing alive
  /feedback-loop        user feedback -> triaged change
  /signal-quality       loop 2's human half
  /notification-health  loop 4's audit
  /data-integrity       schema/fixture/live coherence
  /scout-intel          loop 5's audit
  /onboarding-parity    human/html/agent surfaces stay in sync
  /security-sweep       the fences hold
  /ai-quality           loop 8's groundedness
  /onboarding-funnel    the path from landing to activated
  /ux-surface, /logs-to-genui, /setup, /draft-vertical
```

What closes it: the ledgers are versioned WITH the code (they survive database resets and
travel in every clone), and the chains are the documented owners a fresh agent inherits -
[`SKILL-CHAIN.md`](./SKILL-CHAIN.md) is the registry, [`HARNESS.md`](./HARNESS.md) the
enforcement map.

---

## 13. The emerging-winner model loop - train, deploy, monitor, mature, retrain

The Emerging Winner Engine is not just a scorer; it is a full model lifecycle that earns its
surfacing slowly and honestly. All in `workers/emerging_winner/` (stdlib, CI-portable).

```
  dataset.py            train.py                 classifier.py           engine.py -> repo.py
  ----------            --------                 -------------           ----------------------
  bootstrap  --train--> logistic + walk-forward  --freeze--> champion    classify() serves the
  OR real PIT           precision@k / lift /      emerging-winner-        champion (reference
  (ledger join)         calibration               model.json  --deploy--> fallback if absent)
       ^                                                                          |
       |                                                                          v  score -> ledger (056)
       |                              monitor.py (nightly)                 emerging_winner_predictions
       |                              -----------                          (immutable, features@T)
       |                              drift guard (frozen == served)              |
       |                              + live calibration / precision@k           | 12mo
       +---- outcomes mature (first-touch +100%/12mo) <---- emerging_winner_outcomes <--+
             assemble_training_rows -> retrain -> new champion
```

- **Trigger:** the engine scores nightly (`worker:emerging-winner`, loop 13 row); the monitor runs
  right after (`worker:emerging-winner-monitor`); retraining is manual/periodic today
  (`worker:emerging-winner-train`) and becomes automatic once real outcomes mature.
- **What it writes:** the immutable `emerging_winner_predictions` ledger stores features@T (point-in-time,
  no look-ahead); `emerging_winner_outcomes` stores the matured first-touch barrier (600 companies a night in turn, the place
  kept in `stock_scanner_runs`); the frozen champion
  `src/lib/generated/emerging-winner-model.json` is the deployed model artifact + its drift fixtures.
- **Who reads it back:** `classify()` reads the champion for inference; `monitor.py` reads the ledger for
  drift-guard + live calibration/precision/lift; `dataset.assemble_training_rows` reads predictions x
  outcomes to build the next training set.
- **What closes it:** the drift guard proves the frozen artifact and the served model never diverge
  (<1e-6); the shadow gate keeps predictions unsurfaced until walk-forward passes AND live calibration
  holds; when outcomes mature the loop retrains on real point-in-time rows and refreshes the champion.
- **Known open half-loop (on purpose):** the real point-in-time FEATURE pipelines (SEC EDGAR fundamentals
  / Form 4 / 13F, USAspending) are not built yet, so training runs on the reproducible bootstrap dataset
  and `emerging_winner_outcomes` has no matured rows yet - the loop is complete in shape and upgrades
  itself (bootstrap -> real ledger rows) the moment those pipelines and 12 months of outcomes exist. This
  is the same honesty as the recovery-model refit half-loop (loop 1).

## 14. The indicator loop - what the charts show, in facts only

```text
21:10 UTC Mon-Fri:   indicators.yml -> workers/indicators/main.py
                       lyra-harness/indicators.json (200 charts, 60 funds)   registry.py refuses a
                                                                           registry that does not hold
                       fetch, in memory only (no candle stored):          sources.py
                         Yahoo chart endpoint, 10 years daily, 0.4 s apart (~285 calls: the charts,
                           both sides of each ratio, the funds no chart covers, the 99-name US scan list)
                         US Treasury par and real yield curve CSVs (11 years each)
                         RBA tables F1, F2, F11.1
                         ECB reference rates and yield curves, Japan's Ministry of Finance, Bank of Canada,
                           Norges Bank, US Office of Financial Research: one or two files each, up to 3 tries
                       compile (pure)                                       compile.py + facts.py
                         per chart: trend by day/week/month, against the 50 and 200 day, from the high,
                         new extremes, momentum turning, 20 session change, divergence from its pair,
                         changes on its newest bar with their record (strict rule: 30+ cases and a
                         two standard error gap, else "no better than usual")
                         -> current or not (behind, not updating, not read, too short); an exchange
                            none of whose charts traded the session (a two-day close) is held to the
                            last session it did trade, up to 3 weekdays back, and named in the summary;
                            past that the summary names its charts "exchange_closed_or_feed_stopped"
                            and their rows say "behind"
                         -> settle check: yesterday's stored closes against today's fetch, counted
                         -> one summary: counts per class, highs and lows, this week's turns, biggest
                            moves, diverging pairs, quotable changes, what is not current
                         -> market mood (mood.py), 0 to 100 for US shares, in the same summary: trend, calm,
                            how many sectors are above their 50 day, shares against bonds, risky bonds
                            against government bonds; each scored against its own last 756 sessions, equal
                            weights. One part missing: "from 4 of 5". Under four: no reading. A mood gauge,
                            not a signal to buy or sell
                         -> two pictures for the app (turning.py), in the same summary: how many scanned
                            names closed above their 50-day average, over a year; and each theme
                            against the S&P 500 over a month and a week, from its US-listed companies'
                            plain average (the ones not on the scan list are fetched beside it, three months
                            only). Too few companies: no figure
                       store: new bars only -> indicator_days; the summary -> indicator_summaries
                       prune: indicator_days older than 35 days, indicator_summaries older than 400
                       one publisher nothing could be read from (sources_down): its charts are set aside,
                         9 in 10 of the rest must be current, and the read names it; only one a day,
                         never Yahoo, and never under 90 charts
                       under 9 in 10 current charts: stored anyway, then the run fails -> failure pager
                       connections (connections.py, lyra-harness/connections.json): fixed links and routes,
                         rank strength by day, week and month, times out of times against the usual rate,
                         Holm's correction over every step -> indicator_connections, replaced in place;
                         a fault here is reported and never costs the day's facts
                     -> workers/indicators/indicator_read.py (same job, next step, runs even then;
                        OFF until ENABLE_INDICATOR_READ is 'true': the coverage standard comes first)
                       the day's summary -> numbered facts, written by code    read_guard.py
                       open models only (INDICATOR_READ_CHAIN / OPEN_MODEL_CHAIN), each sentence citing facts
                       guard: a name, number or direction not in its cited facts, a forecast, advice, a
                         target or a market label -> sentence dropped; under 2 left -> next model
                       read = kept sentences + a last line written by code -> indicator_summaries.read_*
                       under 9 in 10 current, or no model passes: "No read today", in code's words
```

- **Who reads it back:** the next run reads each chart's last stored session and its close, so a bar is
  written once and its changes are reported once (a US holiday or a late Treasury file does not repeat
  them). The count of stored closes that differ from today's fetch goes in the run's output and the
  ledger payload, not in the summary the read is handed.
- **Who reads the summary:** the read step, once a day, and only that day's summary (one left unread by a
  failed run is not read a day late). It writes only the `read_*` columns.
- **Who reads the market mood:** the Market mood page (`/world/mood`), its row in Home's Markets card and the arc
  on World markets, all through `src/lib/market-mood/read.ts`. The read is not told it (`facts_from_summary` picks
  its facts by name), and the run warns when a part is missing.
- **Known open half-loop:** no screen or message reads `read_text` or `indicator_days` yet. The screen
  (mockup first, with Lyra-ux-ui) and a section of the morning read (Lyra-messaging) are the next steps.

---

## The register - every table and scheduled job

`npm run check:loops` (and CI, through its self-test) fails when this list and the repository disagree.
A new table or workflow needs a row here: the loop it belongs to, or `none` and why. "Never read"
means no code reads it back. A pull request opened before this check is covered only once it takes in
`main`.

### Scheduled jobs

<!-- loops-jobs:start -->
| Job | Loop | Note |
| --- | --- | --- |
| `free-briefing.yml` | 3h | scheduled runs are off until the variable FREE_BRIEFING_ENABLED is 1; with FREE_BRIEFING_SHADOW at 1 the 09:20 UTC firing runs a shadow instead (nothing published or sent, the guard's counts in the run summary) |
| `hourly-stock-scanner.yml` | 1 |  |
| `nightly-maintenance.yml` | 2, 3, 5, 7, 10, 13 | also names a scanned stock with no price on its fifth trading day without one, and every fifth after, in the failure message (`price_watch.py`); reads only, changes nothing |
| `daily-news.yml` | 5b | every day; free feeds and Finnhub's free tier only, no model call |
| `outcome-backfill.yml` | 2 | hand-started; labels setups older than the nightly window, sends nothing |
| `outcome-day-fix.yml` | 2 | hand-started by the owner, one-off; reports, then corrects, saved results read a trading day late; shares' prices from stored ones, the index from the nightly job's one request; sends nothing |
| `score-record.yml` | 2 | nightly 22:40 UTC; writes one line for the day ten days earlier, which no scan can still write to (count and hash of the score's calls) to the branch `score-record`, never to main, then recomputes the last 125 recorded days and pages the operator if a recorded band or score changed; a change within the ten days is not caught; reads only, a missed night is written as a gap |
| `ai-briefing.yml` | 3c | runs only when src/lib/ai/ai-components.json sets evening_briefing to paid (its `switch` job logs why it skipped otherwise; `ai_switch.py`); the workflow is also disabled in GitHub today |
| `circle-reads.yml` | 3g |  |
| `account-reads.yml` | 3g | off until `ACCOUNT_READS_ENABLED=1` on the app |
| `goal-message.yml` | 3g | off until `GOAL_MESSAGE_ENABLED=1` on the app |
| `content-review.yml` | 3d | runs only when src/lib/ai/ai-components.json sets content_review to paid (its `switch` job logs why it skipped otherwise; `ai_switch.py`); the workflow is also disabled in GitHub today |
| `daily-read.yml` | 3b | runs only when src/lib/ai/ai-components.json sets daily_read to paid (its `switch` job logs why it skipped otherwise; `ai_switch.py`); the workflow is also disabled in GitHub today |
| `free-daily-read.yml` | 3f |  |
| `model-bakeoff.yml` | 3f, 8 | hand-started; its scorecards are read by a person. Its free-evals suite scores the free chain (guard pass rate, figures right, sentences cut, zest, seconds and tokens per model, `free_evals.py`) |
| `model-bakeoff-ts.yml` | 3f, 8 | weekly (Sunday 8:19am Sydney) and hand-started; the app half of the bake-off (chat, Smart Money, the other app prompts), free Groq key only. A second free model judges each answer a reader would see; the first run of a month also calibrates the judge against hand labels, and the second judge (which grades the first judge's own answers) against the same labels when the request cap leaves room. Started by hand with `scope: ask` it asks the 37 Ask Lyra cases instead (lyra-evals/ask/). Its results file and run summary are read by a person; nothing changes the pool by itself |
| `morning-guide.yml` | 3e |  |
| `reader-guide.yml` | 3i | skipped until the repository variable ENABLE_READER_GUIDE or ENABLE_SCHEDULED_UPDATES is true |
| `delivery-canary.yml` | 3j | skipped until the repository variable ENABLE_DELIVERY_CANARY is true |
| `delivery-watch.yml` | none | skipped until the repository variable DELIVERY_RECOVERY is on (a manual start runs only the read-only rehearsal, which prints counts); twice an hour it asks the app to retry what Telegram refused, and once an hour it then reads `notification_deliveries` back and fails, paging the operator's alert chat, when a message of the hour before was never delivered. It stores nothing of its own: the delivery log is the record, and the nightly schedule watch reads the same rows per briefing slot (lyra-architecture/2026-12-24-delivery-recovery.md) |
| `price-cross-check.yml` | none | skipped until the repository variable PRICE_CROSS_CHECK is counts or on; counts how often Finnhub agrees with Yahoo on a US closing price and prints the counts to its own log, never a gap between two prices. Set to counts it records the counts in the run's summary and pages nobody about a disagreement. Set to on, when the two disagree on any name, or nothing could be compared, the run fails and the operator is paged with counts and tickers, never a price. It stores nothing and nothing reads it back yet: a person reads a week of counts to set the limits (lyra-architecture/2026-12-24-price-cross-check.md) |
| `feedback-digest.yml` | 12b | skipped until the repository variable ENABLE_FEEDBACK_DIGEST is true; a manual run rehearses unless told not to |
| `rba-decision-alert.yml` | 6 |  |
| `company-facts-measure.yml` | none | hand-started measure: prints counts of what SEC's free feeds say about each scanned company and stores nothing, so there is no loop to close |
| `investor-filings.yml` | 7 | weekdays; reads only when a manager has filed a new 13F; does nothing until migration 091 is applied |
| `filing-summaries.yml` | 7 | nightly; summarises at most 12 new SEC filings from the scanned companies on open models, each line checked against its passage; does nothing until migration 117 is applied |
| `company-facts.yml` | 7 | daily, at most 20 scanned US names, each about once a week; reads what a company does, who runs it, where it sits and its insiders' year from SEC, Wikidata and Wikimedia into `company_facts`; a sentence is written again only for a new annual report or a new version of the rules, and one refused in two reads is left alone (the run's counts say how many were kept and how many skipped); SEC's first refusal ends the run until the next day; does nothing until migration 129 is applied |
| `reference-stocks.yml` | 7 | weekly; does nothing until migration 089 is applied |
| `indicators.yml` | 14 | weekdays 21:10 UTC; compiles, then (only when the variable ENABLE_INDICATOR_READ is 'true', held off until every domain meets the coverage standard) writes the day's checked read with open models only; prints a notice and writes nothing until migration 120 is applied |
| `economy-figures.yml` | 6 | every day 01:50 UTC; the app reads each ABS series and keeps it in the shared store for 120 days, so /economy opens with stored figures; a failed read changes nothing; see docs/runbooks/economy-figures.md |
| `world-sessions.yml` | 6 | records each world market's completed session; then market moves, when switched on |
| `vercel:/api/notifications/briefings` | 3g | The briefings-only account's Telegram reads: morning 8:00am, midday 12:00pm Monday to Friday, evening 6:00pm Sydney, one message each, with one retry before a slot is claimed. Each start also checks that a scan has finished in the last three hours on a US trading day, and tells the owner's ops chat once when not and once when scans are back (`src/lib/notifications/scan-late.ts`; needs `OPS_TELEGRAM_BOT_TOKEN` and `OPS_TELEGRAM_CHAT_ID` on the app's host). With the same pair it also tells the owner, once for each ticker, when two scans running have held a company back because the price source gives it another name (`src/lib/notifications/names-to-check.ts`). |
| `vercel:/api/ingestion/gov-awards` | 6 |  |
| `ci.yml` | 11 |  |
| `broker-samples.yml` | 11 | nightly 20:40 UTC; loads the made-up broker files in `tests/fixtures/broker-samples` and checks the holdings, sold shares, splits and return read from them, then runs the import's own tests in `src/lib/portfolio-import`; pages the operator on a red; no secret, no database |
| `tests-ahead.yml` | 11 | nightly 17:20 UTC; the unit and worker tests with the clock a day and a week ahead, so a test that fails on a coming date is found before it turns every pull request red; gates nothing; pages the operator on a red; no secret, no database |
| `no-dead-ends.yml` | 11 | nightly 16:10 UTC, on the code that is live; follows every link and presses every button as a Look around visitor and as a made-up signed-in reader, phone and laptop, and names each dead end with the path to it; gates nothing; pages the operator on a red; the walk itself has no secret and no database |
| `deploy-smoke.yml` | 11 |  |
| `e2e-smoke.yml` | 11 | browser smoke tests of the built app; pages the operator when it is red on main |
| `signed-in-pictures.yml` | 11 | pictures of signed-in screens with made-up accounts, for a person to look at; main, batch branches and pull requests with the label `pictures`; not a gate, pages nobody |
| `worker-tests-arm.yml` | 11 | the worker tests on the ARM machines the scan runs on; pull requests that change the scan's workflow, its Python setup or `requirements.txt` |
| `restore-drill.yml` | 11 | runs when a migration or a backup script changes, and by hand; backs up a database of made-up rows, restores it into an empty one and compares the two. It has no address for the real database, stores nothing and uploads nothing |
| `sync-solo-branch.yml` | 11 |  |
| `model-eval-cadence.yml` | 13 | monthly; results are run artifacts |
| `time-limit-alert.yml` | 11 | starts after a scheduled workflow that alerts the owner has ended; when a job in it was stopped at its time limit, sends the owner one message; reads GitHub only, and a run stopped by hand or replaced by a newer one sends nothing |
| `ops-alert-test.yml` | none | hand-started test of the failure pager |
| `coverage-rehearsal.yml` | none | hand-started rehearsal: scores the S&P 500 and the ASX 200 through the added-names path and prints counts to its own run page; it is given no database, so there is no loop to close |
| `langfuse-smoke.yml` | none | hand-started proof that Langfuse tracing works: creates missing score configs, sends one synthetic metadata-only trace and fails unless it reads it back; nothing else reads it |
| `free-content-review.yml` | 3l | scheduled runs are off until the variable FREE_CONTENT_REVIEW_ENABLED is 1; `mode: eval` checks the free judges against reference verdicts |
| `fetch-logos.yml` | none | hand-started (a manual run starts it); fetches each ticker's logo from the provider, then opens the logos pull request (images and manifest); it closes when that pull request is merged, and nothing reads it back after that |
<!-- loops-jobs:end -->

### Tables

<!-- loops-tables:start -->
| Table | Loop | Note |
| --- | --- | --- |
| `portfolio_positions` | 1, 3e | reader state the scanner and guide read |
| `portfolio_signal_overlay` | 1 |  |
| `preference_profiles` | none | reader state: setup and the schedule screen write it, the app reads it; nothing sends on it yet |
| `stock_alerts` | 1, 4 | cooldown dedupe reads it back |
| `stock_candles` | 1 |  |
| `stock_indicators` | 1 | written, never read |
| `stock_scanner_runs` | 1, 3b, 3c, 3e | run ledger |
| `stock_signals` | 1 |  |
| `stock_tickers` | 1 |  |
| `watchlist_items` | 1, 3e | reader state the scanner and guide read |
| `watchlist_signal_overlay` | 1 |  |
| `component_efficacy` | 2 | no longer written (row 285); the table waits to be dropped |
| `signal_outcomes` | 2 |  |
| `call_records` | 2 | owner only: the home screen keeps each exit, trim or wait call it showed the founder, the nightly outcome job fills the 5, 20 and 60 day price move, and `/ai-ops` reads it back |
| `stock_signal_scores` | 2 | written with every signal |
| `ai_runs` | 3d, 8 |  |
| `send_queue` | 3k | written and read by the scheduled workers |
| `briefing_subscribers` | 3c |  |
| `people` | none | one record per person; written when a chat, address or account is proven, and not yet read by any send |
| `identities` | none | the proven ways of reaching a person; read only to join records |
| `circle_members` | none | copy of the circle's member records; read by the circle only when CIRCLE_STORE is postgres |
| `content_feedback` | 3d | written, never read |
| `channel_pairing_codes` | 4 |  |
| `notification_channels` | 4 |  |
| `telegram_chat_proofs` | 4 | written by the connect link, read by the account download and deletion |
| `notification_deliveries` | 4 |  |
| `notification_engagements` | 4 | written, never read |
| `notification_events` | 4 |  |
| `message_log` | 4 | open half-loop: written at each send, no screen reads it yet (`readMessageLog` is ready) |
| `message_events` | 4 | `delivered` at each send; `rated`, `stopped` and `muted` from the Telegram webhook (a thumb, STOP, or a mute button: a name, the daily summary or the weekly report). A mute set on the web settings page is tied to no message and is not logged |
| `published_reads` | 3f | written by the publish route after each market read is stored; read back by the Updates page and `/api/updates/latest` only when the shared store does not answer, so the page shows the last saved read with its date (`src/lib/updates/saved-read.ts`). The read as everyone sees it: nothing personal |
| `published_read_facts` | 3f | the facts a market read is written from, saved once per session by the facts route when it first computes them and again by the publish route with the read; read back by the facts route, the publish check and the Updates page only when the shared store does not answer or holds nothing for the session, so a read can still be published and shown with its figures (`src/lib/updates/saved-facts.ts`). Rows older than 30 days are deleted at each save. Public market data: nothing personal |
| `read_claims` | 4 | written before each copy of a friends read or an account read is sent; read back by the next firing of the same slot, so a cache that lost its claim keys cannot send a second copy (`src/lib/circle/read-claims.ts`). Also one row per read when the shared store did not answer, read back by the later firings of that read so the outage pages once (`src/lib/circle/store-away.ts`). And two lasting rows for the message that scans stopped: whether the owner has been told, written only after the message has gone, and a short hold while one is being sent. Both are read back at each start of the briefings job (`src/lib/notifications/scan-late.ts`); a clean-up by age has to leave the first. And one lasting row for each ticker the owner has been told to check, with its own short hold (`src/lib/notifications/names-to-check.ts`); a clean-up by age has to leave those too, or the message is sent again. A hash and a state: no chat, no account, no text |
| `outbound_messages` | 4 | audit rows from the app; nothing reads them |
| `push_subscriptions` | 4 |  |
| `ticker_alert_preferences` | 4 | read by the worker, nothing writes it |
| `user_alert_preferences` | 4 |  |
| `community_idea_votes` | 5 | votes on idea cards |
| `community_ideas` | 5 |  |
| `scout_attach_exceptions` | 5 |  |
| `scout_items` | 5 |  |
| `scout_runs` | 5 |  |
| `scout_source_scores` | 5 |  |
| `scout_company_days` | 5 | stories that name a company, per feed per day; read by News this week on a stock's page (migration 150, hand-applied) |
| `scout_stoplist` | 5 |  |
| `scout_story_companies` | 5 | which companies a stored story names, read by the week's list of stories; goes with the story at 90 days (migration 150, hand-applied) |
| `scout_story_feeds` | 5, 5b | which counted feeds listed a story, read by the nightly count (migration 140, hand-applied) |
| `scout_theme_days` | 5, 5b | open half: nothing reads it back yet. It waits for the founder's yes to the theme page (migration 140, hand-applied) |
| `market_calendar_events` | 6 |  |
| `market_context_snapshots` | 6 |  |
| `holding_plans` | none | a person's own notes on their holdings, shown back to them on the portfolio page; no job reads them |
| `world_sessions` | 6 | the world board and circle reads take these first |
| `market_events` | 6 | open half-loop: written when switched on, no message job reads it yet. Kinds: index and chip moves, a scanned name's one-day move (8%) or first close 15% under its 20-session high, and the day before a rate decision, earnings or ex-dividend (migration 097 widens the kind check; only the shared scanned universe, never a name a reader added) |
| `gov_awards` | 7 | the daily 13:00 UTC cron `/api/ingestion/gov-awards` keeps the live USAspending awards it read, each with its award-record link; the same run keeps the largest NEW contracts of the last 7 days (kind `new_contract`, all departments; `readNewContracts` for the Telegram reads, which is the half still open); the Government page still reads the live fetch, not this table; nightly `workers/small_contracts` adds the contracts small listed companies won (kind `small_contract`, from the 2,000 largest of the week just gone and of the one that ended 90 days ago; about 25 rows a week, 1.5 MB a year), read by no screen, no message and not the Rising names queue until the first night is checked by hand; then one change turns on `SMALL_CONTRACTS_CHECKED` for the stock pages and Small companies, and the queue |
| `investor_filings` | 7 | `investor-filings.yml` reads each tracked manager's newest SEC 13F-HR (share lines apart from options, real filing date); the Investor Radar page reads it, keeping the hand-typed list, labelled, for a manager with no stored filing |
| `filing_summaries` | 7 | `filing-summaries.yml` writes a short summary of each new SEC filing from the scanned companies (open models; each line carries the verbatim passage it came from, kept only if the passage is in the filing and a judge supports it); the opened filing on /filings reads it, and a filing with no row links to EDGAR |
| `company_facts` | 7 | `company-facts.yml` keeps at most four rows a company, replaced in place (insider trades as monthly totals by role, never a person); open half-loop: the stock page does not read it yet |
| `reference_stocks` | 7 | weekly: `reference-stocks.yml` profiles a batch of Finnhub names (oldest first), rows are rewritten in place; read by `/api/reference/stocks` for the type-ahead (bundled seed until migration 089 is applied); logos and size sorting read it next |
| `insider_buys` | 7 | nightly: `workers/insider_buys` keeps one row for each open-market purchase an insider of a scanned US company files with SEC, and after a stop reads the filings it missed, at most 90 days back; `workers/crossover` reads it back as its insider family; open half-loop: nothing yet tests whether clusters of buying helped |
| `company_values` | 7 | nightly: `workers/company_value` reads each scanned US company's SEC company-facts file (one a second at most, longest waiting first) and keeps one row a company: its last year of profit and its share counts, each with its dates, or the reason there is none; a failed read keeps the last good row; `src/lib/sec/company-value.ts` puts today's price on it for the scan list; open half-loop: no screen draws it yet |
| `daily_scores` | 1 | nightly, only while the variable ENABLE_DAILY_SCORES is 'true': `workers/daily_scores` scores each listed company outside the half-hourly scan once, after the close, and writes over its one row; read by Small companies and by the page of a stock outside the scan (`src/lib/daily-scores.ts`). Never in the market test, the alerts or the messages (migration 154, hand-applied) |
| `crossover_signals` | 7 | nightly: `workers/crossover` finds names (and themes) that two or more independent families (awards, insider purchases, market moves, news, the scan) are unusually active on, each against the name's own history, and rewrites one row per crossover with its sources and links; open half-loop: no screen ranks by it yet and no back-test reads it against `signal_outcomes` |
| `dividends` | 7 | nightly: `workers/dividends` reads each tracked name's dividend history (no key) into one row per ex-date with source name, URL and time read; open half-loop: no screen reads it yet (portfolio dividends panel is the intended reader) |
| `company_events` | 7 |  |
| `event_risks` | 7 | shown on /data (row 543) |
| `fundamental_snapshots` | 7 |  |
| `hype_scores` | 7 | One row a scanned company: stories naming it in the 7 days read, 0 when it was read and none did. A stock page dates its "no story" line by it. |
| `ipos` | 7 |  |
| `news_items` | 7 |  |
| `ticker_news_map` | 7 | Every scanned company a stored story names (`company_names.py`). The Telegram reads take only stories naming the 15 in `contracts/message-news-names.json`. |
| `news_tag_snapshot` | 7 | Singleton latest 120 articles and ticker tags, published atomically by the opt-in intelligence worker. |
| `valuation_metrics` | 7 | shown on /data (row 543) |
| `chat_turns` | 8 |  |
| `person_facts` | 8 | written and shown to the reader; no answer reads it yet |
| `interaction_events` | 8, 5 | read by the twin reflection; recently opened and searched tickers via `recentTickers` (no screen or answer calls it yet), pruned to 100 and 90 days by migration 111 |
| `paper_accounts` | 9 |  |
| `paper_equity_snapshots` | 9 |  |
| `paper_orders` | 9 | written, never read |
| `paper_positions` | 9 |  |
| `paper_trades` | 9 |  |
| `emerging_winner_outcomes` | 13 |  |
| `emerging_winner_predictions` | 13 |  |
| `emerging_winner_runs` | 13 |  |
| `activation_events` | none | written, never read |
| `ai_citations` | none | in the schema; no code reads or writes it |
| `alert_mutes` | none | in the schema; no code reads or writes it |
| `api_usage_logs` | none | in the schema; no code reads or writes it |
| `backtest_results` | none | in the schema; no code reads or writes it |
| `backtest_runs` | none | in the schema; no code reads or writes it |
| `backtest_trades` | none | in the schema; no code reads or writes it |
| `company_fundamentals` | none | in the schema; no code reads or writes it |
| `education_modules` | none | in the schema; no code reads or writes it |
| `entity_links` | none | in the schema; no code reads or writes it |
| `entity_registry` | none | in the schema; no code reads or writes it |
| `execution_audit_logs` | none | in the schema; no code reads or writes it |
| `findings` | none | in the schema; no code reads or writes it |
| `fundamental_events` | none | in the schema; no code reads or writes it |
| `inbound_messages` | none | in the schema; no code reads or writes it |
| `onboarding_progress` | none | reader state: the app writes and reads it |
| `operator_profiles` | none | reader state: the app writes and reads it |
| `order_approvals` | none | in the schema; no code reads or writes it |
| `order_intents` | none | in the schema; no code reads or writes it |
| `paper_bot_research_candidates` | none | in the schema; no code reads or writes it |
| `paper_portfolio_snapshots` | none | in the schema; no code reads or writes it |
| `paper_trade_journal` | none | in the schema; no code reads or writes it |
| `profiles` | none | reader state: the app writes and reads it |
| `research_dossiers` | none | in the schema; no code reads or writes it |
| `research_tasks` | none | in the schema; no code reads or writes it |
| `sentiment_scores` | none | in the schema; no code reads or writes it |
| `simulation_runs` | none | in the schema; no code reads or writes it |
| `small_cap_research_scores` | none | in the schema; no code reads or writes it |
| `small_cap_source_events` | none | in the schema; no code reads or writes it |
| `source_chunks` | none | in the schema; no code reads or writes it |
| `source_documents` | none | in the schema; no code reads or writes it |
| `stock_universe_members` | none | in the schema; no code reads or writes it |
| `stock_universes` | none | in the schema; no code reads or writes it |
| `strategy_definitions` | none | in the schema; no code reads or writes it |
| `trade_day_snapshots` | none | in the schema; no code reads or writes it |
| `trade_journal_entries` | none | in the schema; no code reads or writes it |
| `trading_settings` | none | in the schema; no code reads or writes it |
| `user_education_progress` | none | in the schema; no code reads or writes it |
| `user_research_notes` | none | in the schema; no code reads or writes it |
| `user_settings` | none | reader state: the app writes and reads it |
| `user_strategies` | none | in the schema; no code reads or writes it |
| `user_trade_logs` | none | reader state: the app writes and reads it |
| `trade_reasons` | none | the person's own note on a trade: written and read back by the Trade Log |
| `confirmed_changes` | none | reader state: a watchlist or portfolio add the reader confirmed on an Ask card, written by /api/watchlist and /api/portfolio and read back by Changes Lyra made (/account/changes), which undoes it; trades confirmed in Ask are read from user_trade_logs instead (migration 118, hand-applied; kept with no time limit, and every row goes with the account) |
| `feedback_issues` | none | reader state: which public GitHub issues an account raised, written by /api/feedback after GitHub opens one and read back by /api/feedback/mine for Your feedback, where a reader can also remove a row of their own (the post stays on GitHub); open or closed is read from GitHub, never stored (migration 123, hand-applied; kept with no time limit, and every row goes with the account) |
| `sold_lots` | none | reader state: what an account has sold, one row for each piece of a purchase a sale used, for the return on Portfolio; no code writes or reads it yet (migration 128, hand-applied; kept with no time limit, and every row goes with the account) |
| `account_goals` | none | reader state: a reader's goal as a plan (a figure or a yearly rate, the date if there is one, the starting amount and day, the monthly addition), written and read back by /api/account/goal; a dollar figure is also written to operator_profiles.goal_target_amount, which Home and the goal_standing line still read; no job reads this table and nothing is sent from it (migration 132, hand-applied; one row an account, and it goes with the account) |
| `account_deposits` | none | reader state: one row a month Lyra asked a reader about their own monthly amount, with the amount and day agreed and their answer, written and read back by /api/account/goal/deposits, where they can also delete it all; no job reads this table and nothing is sent from it (migration 133, hand-applied; at most twelve rows a person a year, and every row goes with the account) |
| `account_fall_limits` | none | reader state: how far a reader said their holdings could fall before it was more than they would sit through, one whole percent an account, written, read back and deleted by /api/account/fall-limit; Portfolio and the stock page draw it; no job reads this table and nothing is sent from it (migration 143, hand-applied; one row an account, and it goes with the account) |
| `paper_trade_ideas` | none | reader state: why a pretend buy was made (where the idea came from, the reader's own reason, stop and target), saved with the trade by `save_paper_fill`; the server fills the price, score and index at the buy, and the nightly outcome job fills the 5, 20 and 60 day price moves of the share and the index, and the day a stop or target was reached, up to the sale; the reader's own Track Record card shows them; nothing is sent from it (migration 134, hand-applied; one row a pretend buy, and it goes with the trade or the account) |
| `indicator_days` | 14 | one row per chart per new bar (200 charts, 44 funds); the job keeps 35 days (migration 120, hand-applied) |
| `indicator_summaries` | 14 | the day's compiled summary and its checked read; the job keeps 400 days (migration 120, hand-applied) |
| `indicator_connections` | 14 | how the charts connect and what tended to follow: 49 rows, replaced in place each weekday (migration 141, hand-applied) |
<!-- loops-tables:end -->

---

## Reading this file when something is wrong

- A ledger nobody reads back is the smell to hunt: this file exists so every write column has a
  named reader. If you add a table, add its loop here - and its budget/horizon to
  [`scripts/check-data-economics.mjs`](./scripts/check-data-economics.mjs).
- The known open half-loops: engagement -> routing (loop 4, ledger first, tuning later);
  `content_feedback` -> a page or the nightly review (loop 3d); `stock_indicators` (written, never
  read); ML recovery-model refit on
  real bars (loop 1, trains on synthetic reference data today); and the dormant Python trading
  modules (`workers/stock_scanner/paper_trading.py`, `backtest_engine.py`,
  `trade_snapshot_engine.py` - test-covered but no production caller; the live paper bot is the
  TypeScript implementation in loop 9). Verdicts with evidence, dated:
  [`lyra-operations/2026-12-07-loops-verdict.md`](./lyra-operations/2026-12-07-loops-verdict.md).
- Cadence quick-check: in-session hourly = scan + macro snapshot; nightly 22:05 UTC Mon-Fri =
  everything else; daily 13:00 UTC = gov-awards (Vercel cron); seasonal = RBA; per-push =
  release loop; per-incident = agent learning.
