# Kill-switch runbook - how to disable each layer TODAY

> **Purpose:** Concrete, verified steps to switch off every Lyra layer right now (notifications, AI, paper trading, Telegram webhook, WhatsApp), plus the honest status of the 11 contracted future kill switches in `ALL_KILL_SWITCHES`. | **Audience:** The operator containing an incident or deliberately powering a layer down. | **Status:** Active | **Owner:** Bryson Walter | **Last updated:** 2026-12-25

## Ground truth

Two facts shape everything below:

1. **The most dangerous layer, live trading, is already off.** `DEFAULT_TRADING_SETTINGS.tradingMode` is `'disabled'` (`src/lib/trading/types.ts`), live modes are refused by the `no_live_execution` check (`src/lib/trading/risk-engine.ts`), and the only broker adapter is `NullBrokerAdapter`, which refuses every call. There is no live trading to kill.
2. **Every off switch below fails closed or falls back to demo.** Unsetting a secret never opens a hole; it closes one (webhooks 401, sends become `demo_logged`).

## 1. Notifications - on for each person who chose a channel

This layer is on today: it sends to every account that switched a channel on. The repository also schedules messages of its own, including the morning guide (morning-guide.yml, after each US weekday session), the daily digest (nightly-maintenance.yml, weeknights UTC), the circle's reads (circle-reads.yml, each weekday; its row is in section 2) and the Reserve Bank decision alert (rba-decision-alert.yml, on decision days). A new account starts with every channel off (`DEFAULT_NOTIFICATION_PREFERENCES` in `src/lib/notifications/types.ts`: `pushEnabled`, `telegramEnabled`, `whatsappEnabled` and `slackEnabled` are all `false`). The router (`src/lib/notifications/router.ts`) drops an event with `no channels` when all four are off.

| Lever | How | Effect |
|---|---|---|
| Per-user preference | Settings. An account's choice is saved to `user_alert_preferences` through `/api/notifications`; a visitor's is kept on the device under `lyra.notificationPrefs.v1` (`src/lib/notifications/preferences.ts`), and clearing that only resets the device | Router returns `deliver: false` for that user |
| Web-layer Telegram sends | Unset `TELEGRAM_BOT_TOKEN` in Vercel, redeploy | `sendTelegramMessage` (`src/lib/notifications/telegram.ts`) returns `demo_logged` no-ops |
| Worker Telegram messages on the app's bot | Remove the `TELEGRAM_BOT_TOKEN` secret in GitHub Actions | `workers/stock_scanner/telegram.py` returns `skipped`, so the scanner's own messages to the operator's chat stop. This does NOT stop anything the app sends, which includes account alerts, the daily digest and the weekly report (use the Vercel row above), nor the morning guide or the job-failure alerts, which use a second bot (next row). Do not rely on `ENABLE_TELEGRAM_ALERTS=false`: the worker reads it, but nothing acts on it |
| The second bot (ops) | Remove the `OPS_TELEGRAM_BOT_TOKEN` secret in GitHub Actions. `SUMMARY_TELEGRAM_BOT_TOKEN` is used first where it is set; the workflows fall back to the ops token | The morning guide has no bot to send with, and job-failure alerts stop on Telegram; they still go to Slack while `OPS_SLACK_WEBHOOK_URL` is set. Use the morning guide's own row below unless the token itself leaked |
| WhatsApp sends | Unset `WHATSAPP_ACCESS_TOKEN` (or `WHATSAPP_PHONE_NUMBER_ID`) in Vercel | `sendWhatsAppMessage` (`src/lib/notifications/whatsapp.ts`) resolves `demo_logged` |
| The morning guide | Set the repository variable `ENABLE_MORNING_GUIDE` to `false` (it does not exist today, so the guide is on), or `gh workflow disable morning-guide.yml` | `workers/stock_scanner/morning_guide.py` logs that it is off and sends nothing |
| Account reads, the goal message and the short circle reads | These are switched on the app, not at GitHub: `ACCOUNT_READS_ENABLED`, `GOAL_MESSAGE_ENABLED` and `SHORT_READS_ENABLED` in Vercel, each on only while it is `1`. Unset one and redeploy. `gh workflow disable` account-reads.yml or goal-message.yml also stops that one. The goal message has a second stop in the code: it is not sent while `GOAL_RULE_STANDS` (`src/lib/preferences/goal-message.ts`) is true, whatever Vercel says. It is true today, so no goal message goes out | The app answers `off` to every scheduled call and sends nothing. This runbook cannot see Vercel, so check there which are set |

Verify: trigger any alert path and confirm the `DeliveryRecord.status` is `demo_logged` or the router drop reason is logged. Nothing throws - the senders never throw by contract.

## 2. AI - on, on open models

Every AI component is set to `open` in `src/lib/ai/ai-components.json`, the one switch for who answers. In the app that means the free pool of open models (`src/lib/ai/free-pool.ts`); a reader who saved their own key is answered with it instead, on the components that take one. While a component is `open`, no key Lyra pays for answers it, even if that key is set.

| Lever | How | Effect |
|---|---|---|
| All free answers in the app | Set `LYRA_FREE_POOL=off` in Vercel (any value with no `provider:model` in it empties the pool), or unset `GROQ_API_KEY`, `CLOUDFLARE_AI_TOKEN` and `OPENROUTER_API_KEY` there. Redeploy | The pool has nobody to ask. Ask answers with Lyra's own figures and no prose; the brief and the signal explanation keep the text written by code; the research summary says it needs a model. Circle chat on Telegram uses the same pool |
| One model or provider | Set `LYRA_FREE_POOL` to the list without it, or unset that provider's key. Redeploy | The next model in the list answers |
| One app component | Set its `mode` to `byok` in `ai-components.json`, where its `allows` lists `byok`, and ship it | Only a reader's own key answers that component |
| Keys Lyra pays for, in the app | Nothing to do today. If a component is ever set to `paid`: set it back to `open` and ship it, or unset `OPENAI_API_KEY` and `GOOGLE_AI_KEY` in Vercel and redeploy | Unsetting these keys today changes nobody's answers. Only `chat`, `explain_signal` and `daily_brief` can be set to `paid` in the app |
| User BYOK | Delete the key in Settings, or clear `lyra.account.ai` from localStorage | That user's requests stop using their own key and go to the open models. There is no server switch for readers' own keys |
| The circle (Telegram group and chats) | Unset `CIRCLE_INVITE_CODE` in Vercel, redeploy | Nobody joins, no member is answered and no read goes out |
| Free scheduled writers | `gh workflow disable` free-daily-read.yml, filing-summaries.yml or company-facts.yml: none of the three has a variable to switch it. The free briefing: unset the repository variable `FREE_BRIEFING_ENABLED` (it exists today, and a scheduled run happens only while it is `1`), or disable free-briefing.yml. The free content review: unset `FREE_CONTENT_REVIEW_ENABLED` (it exists today, and a scheduled run happens only while it is `1`). The indicator read is off today: `ENABLE_INDICATOR_READ` does not exist, and the read is written only while it is `true` | That writer stops at its next run. The last piece it published stays up |
| Paid AI jobs (briefing, daily read, content review) | Nothing to do today: they are stopped twice over. The switch file sets `evening_briefing`, `daily_read` and `content_review` to `open`, so each workflow skips its paid run; and the three workflows are disabled at GitHub. If one is ever on, `gh workflow disable` ai-briefing.yml, daily-read.yml or content-review.yml is the quickest stop | No paid call is made. A paid run needs both: the workflow enabled and its component set to `paid`. The caps are in [paid-ai-jobs.md](paid-ai-jobs.md) |

`ENABLE_AI_EXPLANATIONS` is not a switch any more: only `npm run doctor` reads it, and no worker does.

The app's failure posture is total: when no model can answer, or an answer fails its checks, the route says so and the client keeps the text written by code, or shows a plain message where there is none. Killing AI can never blank a page.

## 3. Trading - live trading off, paper bot on

No real order can be placed. The paper bot (`/paper-bot`) is live and simulates fills only.

| Lever | How | Effect |
|---|---|---|
| Trading mode | Nothing to do: `tradingMode: 'disabled'` is the shipped default, and no code takes the mode from the `trading_settings` table. `/trading` runs the risk engine with `DEFAULT_TRADING_SETTINGS` | `runPreTradeChecks` fails the `trading_mode` check for every intent there |
| Defence in depth | Also default: `maxOrderNotional: 0`, `maxDailyLoss: 0` (an unconfigured loss limit FAILS the `max_daily_loss` check by design), `allowedStrategies: []` | Even if the mode were flipped, three more blocking checks refuse |
| Broker | Nothing to do: `NullBrokerAdapter` is the only adapter (`src/lib/trading/broker-adapter.interface.ts`) | `submitOrder` and `cancelOrder` return `accepted: false` always |
| Paper bot | No switch today; stopping it takes a code change. It uses its own settings, `PAPER_SETTINGS` in `src/lib/trading/paper-bot.ts` (`approval_required`), and a person approves each order | Fills are simulated and saved to the reader's own paper account. No broker is called |

`/paper` redirects to `/paper-bot`.

## 4. Telegram webhook - on

The webhook is a live path today: it pairs an account with its chat, records the ratings under a message and answers circle members. Switching it off stops all three; messages Lyra sends are not affected.

Two independent moves; do both for a suspected secret leak:

```bash
# 1. Unregister the webhook at Telegram (stops all deliveries at the source)
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/deleteWebhook?drop_pending_updates=true"

# 2. Rotate the secret and update the deployment
openssl rand -hex 32      # new TELEGRAM_WEBHOOK_SECRET -> set in Vercel, redeploy
```

Facts that make this safe:

- Unsetting `TELEGRAM_WEBHOOK_SECRET` entirely is also a valid kill: the route (`src/app/api/webhooks/telegram/route.ts`) rejects ALL inbound with 401 when the secret is unset - fail closed, never open.
- There are two bots: the app's (`TELEGRAM_BOT_TOKEN`, which this webhook belongs to) and the ops bot (`OPS_TELEGRAM_BOT_TOKEN`, section 1). If a BOT TOKEN itself leaked, rotate that bot's token via BotFather (`/revoke`) - the token can post to any chat the bot is in (`SECURITY.md`).
- Re-enable later by re-running `setWebhook` with the new secret (`docs/integrations/telegram.md` section 6).

Verify: `curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo"` shows an empty `url`; a POST to the route without the header returns 401.

## 5. WhatsApp

WhatsApp sends only while `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` are both set in Vercel; without either, every send is `demo_logged`. This runbook cannot see Vercel, so check there whether it is on.

| Lever | How | Effect |
|---|---|---|
| Revoke the token | Meta Business settings -> System User -> revoke/regenerate the access token | All Graph sends fail (error 190); Lyra's sender returns a `failed` DeliveryRecord, never throws |
| Unset `WHATSAPP_ACCESS_TOKEN` | Vercel env, redeploy | Sends resolve `demo_logged` - "WhatsApp not configured" |
| Unset `WHATSAPP_APP_SECRET` | Vercel env, redeploy | Every inbound POST returns 401 (signature verification fails closed, `src/lib/notifications/whatsapp-signature.ts`) |
| Unsubscribe the webhook | Meta App Dashboard -> WhatsApp -> Configuration -> remove the `messages` subscription | Meta stops delivering entirely |

Note `appsecret_proof` defence: even a leaked access token cannot call the API alone while "Require app secret" is enabled in the Meta app (`docs/integrations/whatsapp.md`).

## 6. Scanner (bonus layer)

Not in the original ask but you will want it mid-incident:

- GitHub (public repo) -> Actions -> `Hourly Stock Scanner` -> "Disable workflow". One click, reversible.
- Or remove the Actions secrets - the worker no-ops safely without them.

## 7. Repository variables, as they stand

Checked on 25 December 2026 with `gh variable list` (names only; no value was read, and none was changed). A variable that exists can hold any value, so read it before relying on it. Secrets and Vercel settings are not in this list.

**Exist today**

| Variable | Read by |
|---|---|
| `FREE_BRIEFING_ENABLED` | free-briefing.yml: a scheduled run happens only while it is `1` |
| `FREE_CONTENT_REVIEW_ENABLED` | free-content-review.yml: a scheduled run happens only while it is `1` |
| `ENABLE_SEND_QUEUE` | nightly-maintenance.yml, reader-guide.yml and delivery-canary.yml. The send-once queue (`workers/stock_scanner/send_queue.py`) is used only while it is true. It is not an off switch for messages |
| `ENABLE_MARKET_HOURS_GUARD`, `ADDED_NAMES_SCORING_ENABLED` | hourly-stock-scanner.yml. Neither stops the scanner |
| `MARKET_EVENTS_ENABLED` | world-sessions.yml: its market events step runs only while it is `1` |
| `EW_REAL_UNIVERSE` | nightly-maintenance.yml |
| `PRUNE_OLD_ROWS`, `PRUNE_SCORES_NEWS`, `THIN_OLD_SIGNALS` | nightly-maintenance.yml: the clean-up step changes rows only where one is `on` |
| `APP_BASE_URL`, `LYRA_APP_URL`, `LANGFUSE_BASE_URL`, `SEC_USER_AGENT`, `USASPENDING_USER_AGENT` | Addresses and contact settings. They switch nothing off, by design |

**Do not exist today, so each is at its default**

| Variable | Default when missing |
|---|---|
| `ENABLE_INDICATOR_READ` | Off: indicators.yml writes the read only while it is `true` |
| `ENABLE_DAILY_SCORES` | Off: nightly-maintenance.yml scores the companies in `daily_scores` only while it is `true`. Scores already read leave the screens after 6 days; `enabled = false` on a row takes that company off at once |
| `ENABLE_FEEDBACK_DIGEST` | Off: feedback-digest.yml runs on schedule only while it is `true` |
| `PRICE_CROSS_CHECK` | Off: price-cross-check.yml runs only while it is `on` or `counts` |
| `DELIVERY_RECOVERY` | Off: the workflows pass `off`, and delivery-watch.yml's recovery job runs only while it is `on` |
| `ENABLE_READER_GUIDE`, `ENABLE_SCHEDULED_UPDATES`, `ENABLE_DELIVERY_CANARY`, `ENABLE_GOAL_STANDING` | Off: the workflows pass `false` |
| `ENABLE_NEWS_TAG_SNAPSHOT` | Off: daily-news.yml and nightly-maintenance.yml pass it through, and `workers/intelligence_worker/main.py` keeps the snapshot only while it is `true`. Keep it off for now: while it is on, the worker stops writing `ticker_news_map`, so stock pages would get no new stories of their own |
| `ENABLE_MORNING_GUIDE` | On: the workflows pass `true` |
| `ENABLE_TELEGRAM_ALERTS` | The scanner is passed `true`, and nothing acts on it (section 1) |
| `ENABLE_AI_BRIEFING`, `ENABLE_DAILY_READ`, `ENABLE_CONTENT_JUDGE` | The three paid workflows would pass `true`, but they are disabled at GitHub and their components are `open` (section 2) |

## 8. The 11 contracted kill switches (FUTURE - not operable today)

`ALL_KILL_SWITCHES` in `src/lib/trading/risk-engine.ts` defines the switch vocabulary the future trading layer must honour. The engine already enforces them: the `kill_switches` check blocks an intent when ANY switch is active, and `isHardKilled()` treats `global`/`user`/`broker` as stop-everything. **What does not exist yet:** persistence of switch state, automatic trip monitors, and any admin UI to flip them (`docs/architecture/future-trading-bot.md`). Until those land, this table is a contract, not a control panel.

| Id | Label | Scope (from code) | Trip type (target) |
|---|---|---|---|
| `global` | Global | Disables all trading activity platform-wide | Manual, hard-kill |
| `user` | User | Disables all trading for this account | Manual (web; `/killswitch` over Telegram/WhatsApp may only ACTIVATE it), hard-kill |
| `strategy` | Strategy | Disables a single strategy across all users | Manual |
| `broker` | Broker | Disables a broker connection (outage, errors) | Manual or monitor, hard-kill |
| `symbol` | Symbol | Blocks new orders in a specific symbol | Manual |
| `theme` | Theme | Blocks new orders in a whole theme | Manual |
| `daily_loss` | Daily loss | Trips when the daily loss limit is hit | Automatic monitor (future) |
| `error_rate` | Error rate | Trips on elevated system error rates | Automatic monitor (future) |
| `slippage` | Slippage | Trips when realised slippage exceeds tolerance | Automatic monitor (future) |
| `data_staleness` | Data staleness | Trips when market data is stale | Automatic monitor (future) |
| `ai_system` | AI system | Disables the AI layer (it can never trade anyway - defence in depth) | Manual |

When switch persistence ships, the `kill_switch_enabled` notification type (`src/lib/notifications/types.ts`) is already wired as safety-critical in the router: it always delivers instantly, immune to quiet hours, mutes-by-toggle, and digest deferral.

## 9. Drill checklist (run quarterly, or before any new layer goes live)

- [ ] Telegram: `deleteWebhook` + secret rotation executed and webhook re-registered cleanly
- [ ] Telegram: route 401s with the OLD secret after rotation
- [ ] WhatsApp: unset `WHATSAPP_APP_SECRET` in a preview env and confirm POSTs 401
- [ ] Notifications: all four channel toggles off -> router returns `no channels` for a test event
- [ ] AI: `LYRA_FREE_POOL=off` in a preview env -> Ask answers with figures only and the brief still renders
- [ ] Trading: `runPreTradeChecks` with `DEFAULT_TRADING_SETTINGS` still refuses (covered continuously by `src/lib/trading/__tests__/risk-engine.test.ts`)
- [ ] Scanner: workflow disable + re-enable round trip
- [ ] Time each step - containment speed is the metric that matters
