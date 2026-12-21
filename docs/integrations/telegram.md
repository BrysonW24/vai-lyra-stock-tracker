# Telegram Integration - Secure Webhook, Commands, and Pairing

> **Purpose:** Operational setup and security reference for the Lyra Telegram layer (bot creation, webhook hardening, pairing, commands, failure modes) | **Audience:** Operators and engineers wiring or debugging Telegram delivery | **Status:** Active | **Owner:** Bryson Walter | **Last updated:** 2026-06-11

## 1. What this layer is

Telegram is a delivery and command channel for Lyra, the research-first momentum console. Two directions exist:

- **Outbound alerts** - the Python worker sends deterministic signal alerts (`workers/stock_scanner/telegram.py`), and the web layer can send replies and notifications via `src/lib/notifications/telegram.ts`.
- **Inbound commands** - Telegram POSTs updates to the secured webhook at `src/app/api/webhooks/telegram/route.ts`, which parses them into the closed `InboundCommand` enum in `src/lib/notifications/types.ts`.

Hard boundaries, grounded in code:

- **No live trading exists.** The deterministic pre-trade engine (`src/lib/trading/risk-engine.ts`) refuses any mode beyond paper (`no_live_execution` check), and `DEFAULT_TRADING_SETTINGS.tradingMode` is `disabled` (`src/lib/trading/types.ts`). `/approve` and `/reject` over Telegram cannot execute anything because no pending order intents can exist.
- **Inbound text is untrusted data, never instructions.** The webhook maps text to a fixed command enum. Since v0.144.0 one path sends text to a model: a member of the invite-only circle ("The circle" at the end of this page) asking a question in a private chat. That text is still data - screened for injection, answered only from figures code computed, by the free open-model pool, with the answer checked by `guardProse` - and it can never place an order, change a setting or reach the closed command set. Nothing a user types reaches an LLM as a system instruction.
- **Secrets are server-side only.** `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` are unprefixed env vars (`.env.example`), never `NEXT_PUBLIC_*`, never logged (token redaction lives in `redactBotToken` in `src/lib/notifications/telegram.ts`).

## 2. Current state vs future state

| Capability | Status |
|---|---|
| Worker outbound signal alerts to a single chat (`TELEGRAM_CHAT_ID`) | Built - `workers/stock_scanner/telegram.py`, legacy single-operator path |
| Secured inbound webhook (secret header, Zod validation, rate limit, command parsing, stub replies) | Built - `src/app/api/webhooks/telegram/route.ts` |
| Server-only sender with DeliveryRecord results and idempotency dedupe | Built - `src/lib/notifications/telegram.ts` |
| Pairing code generation helper (`buildPairingCode`) | Built - `src/lib/notifications/telegram.ts` |
| `channel_pairing_codes` table + pairing completion (`/start p<code>` linking a chat to a user) | Built - table in `supabase/migrations/020_trading_foundations.sql`; completion shipped in v0.134.0 (`src/lib/notifications/telegram-pairing.ts`) behind the Settings > Notifications "Connect Telegram" deep link (`POST /api/notifications/telegram/pair`) |
| Per-user routed notifications through `notification_channels` (`supabase/migrations/009_alerts_notifications.sql`) | Built - the channel save API (`src/app/api/notifications/route.ts`) and the webhook resolving chats to users (`pairedUserForChat`); STOP from a paired chat retires the channel |
| Subscribe-by-link briefing audience with no account (`/start s<token>` from the `/subscribe` deep link, STOP to end) | Built in v0.134.0 - `src/lib/subscribe-store.ts`, `briefing_subscribers` (migration 059); the worker sends each subscriber their copy through this bot |
| Live broker execution and order approvals over Telegram | Future-only by design - deterministic gates must pass first (see `docs/PATH-TO-PRODUCTION.md`) |

## 3. Architecture

```mermaid
sequenceDiagram
    participant U as User (Telegram app)
    participant T as Telegram Bot API
    participant W as Webhook route<br/>src/app/api/webhooks/telegram/route.ts
    participant S as Sender<br/>src/lib/notifications/telegram.ts

    U->>T: /status
    T->>W: POST update + X-Telegram-Bot-Api-Secret-Token
    W->>W: constant-time secret check (401 on mismatch)
    W->>W: Zod validate payload (200 + log on unknown shape)
    W->>W: token bucket per chat id (10/min)
    W->>W: parse text into InboundCommand (closed enum)
    W->>S: sendTelegramMessage(chatId, reply, tg:webhook:update_id)
    S->>T: POST /bot<token>/sendMessage
    T->>U: reply
    W-->>T: 200 (always, after auth gate)
```

## 4. Setup - BotFather

1. Open Telegram, message `@BotFather`, send `/newbot`.
2. Pick a display name and a unique bot username ending in `bot`.
3. BotFather returns the bot token (`123456789:AA...`). This is `TELEGRAM_BOT_TOKEN`. Treat it like a password.
4. Optional hardening via BotFather: `/setjoingroups` -> Disable (direct chats only), `/setprivacy` -> Enable.
5. To get a chat id for the legacy single-chat worker path: message your bot once, then call `getUpdates` (see local dev below) and read `message.chat.id`.

## 5. Environment variables

All server-side, set in `.env.local` (never committed) or the deployment platform's secret store. Reference: `.env.example`.

| Variable | Used by | Purpose |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Worker + web sender | Bot API credential for sendMessage. Server-side only. When unset, sends become honest `demo_logged` no-ops. |
| `TELEGRAM_WEBHOOK_SECRET` | Webhook route | Secret echoed back by Telegram in the `X-Telegram-Bot-Api-Secret-Token` header. When unset, the route rejects ALL inbound requests with 401 (fail closed). |
| `TELEGRAM_CHAT_ID` | Worker (legacy) | Single-operator destination chat for worker alerts. Superseded by per-user `notification_channels` rows and the subscriber table. |
| `TELEGRAM_BOT_USERNAME` | Web (pair API, /subscribe) | The bot's @username without the @ - the target of every `t.me/<username>?start=...` deep link. Not a secret, but it must be THIS bot: the one whose webhook is registered below. |
| `ENABLE_TELEGRAM_ALERTS` | Worker | Toggle for worker outbound alerts. |

Rules:

- Never put any of these in a `NEXT_PUBLIC_*` variable - those ship to the browser.
- Never log the token. Error strings pass through `redactBotToken` before they are returned or logged.

## 6. Registering the webhook

Generate a strong secret first:

```bash
openssl rand -hex 32
```

Set it as `TELEGRAM_WEBHOOK_SECRET` in the deployment, then register with `npm run telegram:webhook`
(`scripts/telegram-webhook.mjs`: reads the token and the secret from the environment or `.env.local`,
takes `allowed_updates` from `contracts/feedback/telegram-feedback.json`, prints only the bot, the URL
and what is allowed; `-- --check` reads without changing anything and fails when an update type the
webhook needs is missing). The same call by hand:

```bash
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
  -H "content-type: application/json" \
  -d '{
    "url": "https://<your-domain>/api/webhooks/telegram",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET value>",
    "allowed_updates": ["message", "callback_query"],
    "drop_pending_updates": true,
    "max_connections": 4
  }'
```

Why each field matters:

- `secret_token` - Telegram echoes it back in `X-Telegram-Bot-Api-Secret-Token` on every delivery. This is the only authenticity signal Telegram offers; without it anyone who finds the URL can POST fake updates.
- `allowed_updates: ["message", "callback_query"]` - plain messages, and taps on the feedback buttons under every message the workers send (v0.137.0: 👍 Useful / 👎 Not for me, then six reasons - see "Feedback buttons" below). Without `callback_query` Telegram silently drops every tap. The route defends in depth anyway (other shapes are dropped with a log), and not receiving edited messages or channel posts shrinks the attack surface.
- `drop_pending_updates: true` - discards anything queued before the secure config existed.

Verify with:

```bash
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo"
```

Check `url`, `pending_update_count`, and `last_error_message`.

## 7. Header verification (how the route authenticates)

In `src/app/api/webhooks/telegram/route.ts`:

- The header value and `process.env.TELEGRAM_WEBHOOK_SECRET` are each sha256-hashed, then compared with `crypto.timingSafeEqual`. Hashing first equalises buffer lengths (`timingSafeEqual` throws on unequal lengths, and an early length check would leak length).
- 401 on mismatch, missing header, or unset secret. The secret being unset fails closed - the webhook is dead until configured, never open.
- Everything after the auth gate returns 200, even for garbage payloads, because Telegram retries non-2xx responses and a retry storm of invalid updates helps nobody. Invalid payloads are logged (`invalid_json`, `invalid_shape`) without logging the untrusted body.

## 8. Pairing flow (design + current status)

Goal: link a Telegram chat id to a Lyra user without ever typing identifiers by hand or trusting inbound claims.

```mermaid
flowchart LR
    A[Web app: signed-in user requests pairing] --> B[Server: buildPairingCode - 6-char code, sha256 hash, 10-min expiry]
    B --> C[Store hash + expiry in channel_pairing_codes - plaintext shown once, never stored]
    C --> D[User sends /start CODE to the bot]
    D --> E[Webhook hashes the code and matches an unexpired, unused row]
    E --> F[Mark used_at, link chat id to user in notification_channels]
    F --> G[Chat is paired - account-scoped commands unlock]
```

Shipped (v0.134.0) - nobody types a code; the deep link carries it:

- `buildPairingCode(now, length)` and `hashPairingCode()` in `src/lib/notifications/telegram.ts` - an unambiguous alphabet, `crypto.randomInt` randomness, sha256 hash, 10-minute expiry. The deep-link form is 20 characters (`PAIRING_TOKEN_LENGTH`), unguessable rather than merely short-lived.
- `POST /api/notifications/telegram/pair` (signed-in): stores the hash in `channel_pairing_codes` and returns `https://t.me/<TELEGRAM_BOT_USERNAME>?start=p<code>`. Settings > Notifications shows it as "Connect Telegram"; the page re-reads `/api/notifications` every few seconds until the channel is verified.
- The webhook's `/start p<code>` (`completeTelegramPairing`): hash lookup for an unused, unexpired row -> other Telegram channels for that user retired -> `notification_channels` upserted with the chat id as a VERIFIED channel (`channel_label` "Telegram (connected from the app)") -> `user_alert_preferences.telegram_enabled = true` -> `used_at` stamped. The chat id is never typed and never trusted from text: Telegram delivered the update from that chat.
- `/stop` or the bare word STOP from a paired chat retires the channel (`disconnectChat`) and switches the preference off.

A typed chat ID is not accepted. The webhook records that the private chat opened the account's link (`telegram_chat_proofs`, migration 071, service role only), and account commands and account sends require that record as well as the channel row. Until 071 is applied, connecting is unavailable and the settings screen says so.

### 8b. The subscribe-by-link audience (no account)

`/subscribe` (public) creates a `briefing_subscribers` row (migration 059, RLS with no policies - service role only) and shows `https://t.me/<bot>?start=s<token>`. The webhook's `/start s<token>` (`activateTelegramSubscriber` in `src/lib/subscribe-store.ts`) writes the chat id and activates the row, superseding any other live row for the same chat; the page polls `GET /api/subscribe?token=` until it flips. Every evening the briefing worker (`workers/stock_scanner/briefing_subscribers.py`) sends each active subscriber their own reorder of the checked items through this bot (HTML, split under the limit), stamps the row with the date, and retires a row on HTTP 403 (bot blocked). STOP ends it. Email subscribers never touch Telegram: a signed confirmation link activates them and every briefing email carries a signed one-click unsubscribe.

## 9. Command table

Parsing lives in `parseMessage` in the webhook route. Commands map to the closed `InboundCommand` type in `src/lib/notifications/types.ts`. Arguments are bounded data, never instructions.

| Command | InboundCommand | Current behaviour (honest stubs) |
|---|---|---|
| `/status` | `status` | System state: webhook online, trading mode disabled, no live execution, mute state, pairing prompt |
| `/portfolio` | `portfolio` | "Pair your account in the web app first" |
| `/watchlist` | `watchlist` | Same pairing stub |
| `/today` | `today` | Same pairing stub |
| `/paper` | `paper` | No live execution exists; pairing stub |
| `/mute` | `mute` | Mutes replies for the chat - in-memory, resets on redeploy, durable prefs live in web settings |
| `/unmute` | `unmute` | Reverses `/mute` |
| `/approve` | `approve` | Refuses: approvals require a valid pending order intent and none exist because live execution is disabled |
| `/reject` | `reject` | Same refusal shape as `/approve` |
| `/killswitch` | `killswitch` | Records the user kill switch request (in-memory until persistence lands); the risk engine treats the `user` switch as hard-blocking (`isHardKilled` in `src/lib/trading/risk-engine.ts`) |
| `/help` | `help` | Command list |
| `/stop`, `/unsubscribe`, or the bare word STOP / UNSUBSCRIBE / CANCEL | `stop` | Ends the chat's briefing subscription and disconnects a paired account channel; says so honestly when there was nothing to end |
| `/start s<token>` | (special) | The `/subscribe` deep link: activates that briefing subscription for this chat |
| `/start p<code>` | (special) | The Settings > Notifications "Connect Telegram" deep link: pairs this chat to the code's account as a verified channel |
| `/start` (no argument) | (special) | A hello that points to `/subscribe` and to Settings > Notifications |
| anything else | `unknown` | "Unknown command" + reminder that messages are data, not instructions |

## 10. Rate limits

- Token bucket per chat id: capacity 10, refill 10 per minute. Over-limit messages are dropped with a `rate_limited` log and NO reply, to avoid reply amplification.
- The bucket is in-process memory. On serverless (Vercel) each instance has its own bucket, so the real ceiling is roughly 10/min times the number of warm instances. This is best-effort abuse damping, stated as such in the code. Production hardening: move the bucket to a shared store (Upstash Redis or a Supabase table) keyed by chat id.
- Telegram's own sendMessage limits (about 30 messages/second overall, 1/second per chat) sit far above the webhook's reply volume.

## 11. Error handling and failure modes

| Failure | Behaviour | Where |
|---|---|---|
| `TELEGRAM_WEBHOOK_SECRET` unset | All inbound rejected 401 (fail closed) | `secretMatches` in route |
| Secret header mismatch | 401, `auth_rejected` log, no body details | route |
| Malformed JSON body | 200 + `invalid_json` log, nothing processed | route |
| Valid JSON, unknown shape | 200 + `invalid_shape` log | route (Zod `safeParse`) |
| Non-text or non-message update | 200 + `ignored_non_text` log | route |
| Rate limit exceeded | 200, dropped, `rate_limited` log, no reply | route |
| `TELEGRAM_BOT_TOKEN` unset | Replies become `demo_logged` no-op DeliveryRecords | `sendTelegramMessage` |
| Telegram API error / non-ok | `failed` DeliveryRecord with token-redacted error, never thrown | `sendTelegramMessage` |
| Send timeout (8s for each try) | `failed` DeliveryRecord, request aborted | `sendTelegramMessage` |
| Formatted text over 4,096 visible characters | `failed` DeliveryRecord before anything is sent; formatted text is never cut | `sendTelegramMessage` |
| Telegram refuses the formatting | Sent once more as plain text with the tags taken out, on its own 8s timer | `sendTelegramMessage` |
| A daily read's part fails | The rest is not sent; `notification_deliveries.error_message` says which part and why | `sendEdition` |
| Duplicate idempotency key | `suppressed` DeliveryRecord, no second send | `sendTelegramMessage` |

The sender never throws - callers branch on `DeliveryRecord.status` (`src/lib/notifications/types.ts`).

## 12. Replay and idempotency

- Replies are keyed `tg:webhook:<update_id>`. If Telegram redelivers the same update (it retries when it does not get a 2xx fast enough), the duplicate reply is suppressed by the sender's in-memory dedupe.
- The dedupe set is per-instance with a 24h TTL and a 5,000-key cap - best-effort on serverless. Exactly-once delivery needs the persistent delivery log (a `DeliveryRecord` table) checked before send; that is the production path, not yet built.
- The route answers 200 immediately after handling, which keeps Telegram's retry queue empty in the normal case.

## 13. Local development

The webhook needs a public HTTPS URL, which local dev does not have. Two options:

**Option A - polling fallback (no webhook):**

```bash
# Make sure no webhook is registered, then poll:
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/deleteWebhook"
curl -s "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getUpdates?timeout=30"
```

`getUpdates` and webhooks are mutually exclusive. Polling is fine for inspecting chat ids and message shapes; replay a captured update against the local route with:

```bash
curl -s -X POST http://localhost:3042/api/webhooks/telegram \
  -H "content-type: application/json" \
  -H "X-Telegram-Bot-Api-Secret-Token: ${TELEGRAM_WEBHOOK_SECRET}" \
  -d '{"update_id":1,"message":{"message_id":1,"text":"/status","chat":{"id":123},"from":{"id":123}}}'
```

**Option B - tunnel:** expose localhost with a tunnel (ngrok or cloudflared), then `setWebhook` to the tunnel URL with the same `secret_token`. Remember to `deleteWebhook` or re-point at production afterwards.

Either way, set `TELEGRAM_WEBHOOK_SECRET` in `.env.local` first - the route 401s everything when it is unset.

## 14. Production checklist

- [ ] Bot created via BotFather; token stored only in the deployment secret store
- [ ] `TELEGRAM_WEBHOOK_SECRET` generated with `openssl rand -hex 32` and set server-side
- [ ] `TELEGRAM_BOT_USERNAME` set server-side and equal to what `getMe` returns - every `t.me/<username>?start=...` deep link (Connect Telegram, /subscribe) targets it
- [ ] `setWebhook` called with `secret_token`, `allowed_updates: ["message", "callback_query"]`, `drop_pending_updates: true` (`npm run telegram:webhook`; `-- --check` to verify)
- [ ] `getWebhookInfo` shows the correct URL and `last_error_message` is empty
- [ ] Confirmed a request WITHOUT the secret header gets 401
- [ ] Confirmed a request WITH the secret header gets 200 and a reply
- [ ] Verified no `NEXT_PUBLIC_` variable contains a Telegram value (`grep -r "NEXT_PUBLIC.*TELEGRAM" src/`)
- [ ] Verified logs contain command names and chat ids only - never raw message text or the bot token
- [ ] Rate limit noted as per-instance; shared-store upgrade ticketed if traffic warrants
- [ ] `/approve` and `/reject` verified to refuse (no pending intents can exist - live execution disabled)
- [ ] Legacy `TELEGRAM_CHAT_ID` worker path still delivering if `ENABLE_TELEGRAM_ALERTS=true`

## 15. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Bot never replies, webhook logs show nothing | Webhook not registered or pointed at the wrong URL | `getWebhookInfo`, re-run `setWebhook` |
| Every request 401s | `TELEGRAM_WEBHOOK_SECRET` unset in the deployment, or `setWebhook` used a different `secret_token` | Set the env var and re-register with the same value |
| Replies logged as `demo_logged` | `TELEGRAM_BOT_TOKEN` unset where the route runs | Set the token server-side and redeploy |
| `last_error_message: "Wrong response from the webhook"` | Route erroring before the 200 (check function logs) | Fix the error; the route is designed to 200 on all post-auth paths |
| Duplicate replies | Dedupe set reset across instances (serverless) | Expected at low probability; persistent delivery log is the durable fix |
| `getUpdates` returns nothing in local dev | A webhook is still registered (mutually exclusive) | `deleteWebhook` first |
| Commands answer "pair your account" forever | Pairing completion is not built yet - this is the documented current state | Ship the `channel_pairing_codes` migration + webhook lookup (section 8) |

## 16. Related files

- `src/app/api/webhooks/telegram/route.ts` - secured inbound webhook
- `src/lib/notifications/telegram.ts` - server-only sender + pairing code helpers
- `src/lib/notifications/types.ts` - `InboundCommand`, `DeliveryRecord`, notification contracts
- `src/lib/trading/risk-engine.ts` + `src/lib/trading/types.ts` - deterministic pre-trade engine and kill switches
- `src/app/api/notifications/route.ts` - channel save API (`notification_channels`)
- `supabase/migrations/009_alerts_notifications.sql` - notification tables
- `workers/stock_scanner/telegram.py` - legacy worker outbound alerts
- `.env.example` - canonical env var list
- `docs/ai-notification-layer.md` - notification layer design

## Feedback buttons (v0.137.0)

Every message the workers send through the bot - the daily read, the AI briefing (the operator's copy
and every Telegram subscriber's), the morning guide - ends with two inline buttons, 👍 Useful and
👎 Not for me. Their `callback_data` is `fb:<generation id>:<step>[:<pillar>]`, where the generation
id is the message's `ai_runs` row (`workers/stock_scanner/generation_record.py` writes it before the
send; a message whose row could not be written goes out without buttons). The grammar and the button
text live in `contracts/feedback/telegram-feedback.json`, read by both the worker and the webhook.

A tap reaches `/api/webhooks/telegram` as a `callback_query`: the route parses the data against the
closed grammar, records it in `content_feedback` (migration 060; one row per reader per message,
reader known from the chat - a subscriber, a paired account, or a hash of the chat id), answers the
tap with a short toast and swaps the buttons for six reasons that are the nightly review's pillars,
then for one "✓ Noted · change" button. A plain-text reply to a message that still carries those
buttons is kept as a note on the same row. A command - `/stop`, a bare STOP sent as a reply - is
always handled as the command. Until migration 060 is applied the toast says feedback is not being
saved yet and the buttons stay put, so nothing pretends to be recorded.

## The circle (v0.144.0)

Lyra for a few invited friends, on this same bot, with no database and no paid key. Code:
`src/lib/circle/` (members, the conversation, the reads), `src/lib/world/` (the world board the
answers and reads are built from), `src/app/api/circle/broadcast/route.ts` and
`.github/workflows/circle-reads.yml`. The loop is `LOOPS.md` 3g.

**What a member gets.** A private chat in which they can ask anything in their own words (answered
by the free open-model pool, grounded in the world board, the latest US session read, their own
tickers and Lyra's engine score, checked by `guardProse`), a morning read at about 8:45am Sydney
and an evening read at about 7:15pm, each with 👍/👎, and commands: `/world`, `/read`, `/hold`,
`/drop`, `/topics`, `/me`, `/feedback`, `/pause`, `/resume`, `/forget`, `/privacy`, `/leave`.
Every owner also has `/members` (numbered, names only), `/feedbacks` (the latest notes and how the
recent reads were rated - counts, never who), `/invite`, `/announce`, `/kick <n or name>` and `/demote <n or name>`,
and hears every join, every new owner and every feedback note as it happens.

**Feedback is always the member's own words** - `/feedback`, or a reason tapped under a read. A reply
to a read is a question for Lyra, rated or not, and only the member sees the answer: it never reaches
the owners. No model writes or picks out feedback. **STOP is shared with the rest of the bot**: from a member, typed or sent as a reply to a briefing, it pauses the circle's
reads AND ends any evening-briefing subscription and account pairing for the chat, in one reply;
`/pause` pauses the circle's reads only. A subscribe or pairing link, a reply to a briefing's or an
alert's buttons, and any command the circle does not know go to the bot's own flows for members too.

**Switching it on** (founder steps, in order):

1. Free model keys - create a free Groq key (console.groq.com, no card) and optionally a Cloudflare
   Workers AI token; set `GROQ_API_KEY` (and `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_AI_TOKEN`) on
   Vercel Production. Without them every answer is the figures-only fallback.
2. Codes - set `CIRCLE_INVITE_CODE` and `CIRCLE_OWNER_CODE` (12+ characters each, letters, digits,
   `-` or `_`; `openssl rand -hex 12` makes one) on Vercel Production, and `UPDATES_PUBLISH_SECRET`
   (32+ characters) on Vercel Production and as an Actions secret.
3. Redeploy, then re-register the webhook so button taps arrive: `npm run telegram:webhook`
   (`--check` reads the registration without changing it; `allowed_updates` must include
   `callback_query`).
4. Open `https://t.me/<bot>?start=o<CIRCLE_OWNER_CODE>` yourself, then send `/invite` to get the
   friends' link.
5. Rehearse a read: Actions > Circle Reads > Run workflow (rehearsal is on by default - only owners
   receive it).

**Groups.** Optional: add the bot to a group and set `CIRCLE_GROUP_CHAT_ID` to have the reads posted
there too, with nobody's names in them and no buttons. In BotFather keep `/setprivacy` enabled (the
bot then only sees commands in a group) and allow `/setjoingroups` only while adding it. In that one
group the bot answers `/world` and `/read` and nothing else, and a reply to it gets a pointer to the
private chat - questions are answered only in private chats. Any other group gets nothing.

**Who is in.** Only chats that opened the invite or owner link, up to `CIRCLE_MAX_MEMBERS` (default
12). Changing `CIRCLE_INVITE_CODE` stops new joins without removing anyone; unsetting it switches the
circle off (no joins, no answers, no reads). An owner removes a member with `/kick <n>` (the number
from `/members`). `/leave` and `/kick` forget a member entirely (record, chat history, 👍/👎);
feedback notes they sent stay with the owners. A member who blocks the bot is paused, not retried.

**When the reads arrive.** About 8:45am and 7:15pm Sydney all year: `circle-reads.yml` fires for both
halves of daylight saving, the app ignores a firing before the read's Sydney time, and the firing half
an hour later is the retry (it sends only to members the first did not reach).
