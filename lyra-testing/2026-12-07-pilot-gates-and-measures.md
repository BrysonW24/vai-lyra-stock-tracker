# Pilot gates and measures: how each one is checked

Board row 130. Written 7 December 2026 from `origin/main` at v0.149.8, with open branches named where a check depends on them. Nothing here was run against the production database. Counts are for the operator only; never paste a name, chat id or message into this repo.

Where a gate said "most" or "a week", the number used here is a proposal for the founder to change.

## Gates

A gate passes only when every line in it passes.

### 1. What is in flight has landed

| Check | Passes when | Can it be run today? |
| --- | --- | --- |
| `npx vitest run src/lib/messaging/__tests__/exam.test.ts` in CI | Green, and every entry in `MESSAGE_TYPES` (`src/lib/messaging/ledger.ts`) has at least one case in `lyra-evals/messaging/exam/cases.json` | No. The exam is on pull request 21, and its 12 cases do not say which message type they test |
| Read the last 7 days with `totals(7)` | Every day has an `accepted` count for each type that was due that day | No. Pull request 38 adds the first call to `record` (in the Telegram webhook); sends are not counted and nothing reads `totals` yet |
| One Telegram command menu; the standard buttons under each scheduled message | Seen in Telegram on a morning and an evening message | No. Pull request 38 |

### 2. One person

| Check | Passes when | Can it be run today? |
| --- | --- | --- |
| `people` and `identities` tables exist; circle members are rows in Postgres | A count of members in Postgres equals the count in Redis before the move | No. No such tables; members live in Redis (`src/lib/circle/store.ts`) |
| A test member adds a holding and a topic in Telegram, then signs in | The app shows the same holding and topic | No. Needs the above |
| The same test member asks for an export, then `/forget` | The export lists every store that holds them; afterwards a search of each store returns nothing | No. Today `/forget` wipes only the circle conversation, and `/api/account/export` returns profile, settings, operator profile and the twin summary - not holdings, watchlist, trades or messages |

### 3. The real book and the reader's rules

| Check | Passes when | Can it be run today? |
| --- | --- | --- |
| Share of pilot readers with at least one active row in `portfolio_positions` | More than half (proposed) | Partly: signed-in accounts only. Circle members keep ticker names with no quantity |
| Share with at least one rule: `stop_loss_price`, `take_profit_price`, a watchlist `target_price`, or a plan's level | More than half (proposed) | Partly: those price columns exist. A plan with a reason and a review date does not |
| CSV import, `/level`, `/why`, rule alerts worded as the reader's own | Each walked once with a test account | No. Not built |

### 4. Goal and review

| Check | Passes when | Can it be run today? |
| --- | --- | --- |
| `content_feedback` rows for the weekly review over 4 weeks (proposed) | More `rating` up than down, from at least 5 readers (proposed) | Not confirmed: the table exists; whether the weekly review carries the rating buttons was not checked |
| Weekly review shows goal standing; quiet-day line; message centre; "what Lyra knows about you" page | Each seen on screen | No. `operator_profiles.goal_target_amount` exists; the rest is not built |
| Legal view | The founder confirms it was received | Founder only |

### 5. Depth

| Check | Passes when | Can it be run today? |
| --- | --- | --- |
| Force one scheduled send to retry for a test reader | The reader receives exactly one copy | No. There is no per-person send queue yet |
| Reflections opened by readers who traded | Of readers with a trade, more than half opened one (proposed) | No. No reflections |
| Read-only broker link, decision journal, semantic recall | Each walked once | No. Not built |

## Measures

| Measure | Read from today | What cannot be measured yet |
| --- | --- | --- |
| Readers active in a week, and how many reply or tap at least once | `notification_engagements` (taps on app notifications), `content_feedback` (thumbs, any channel), `interaction_events` | A single number per person: the same reader in the app, Telegram and email is not linked. Telegram replies are not counted (nothing writes `inbound_messages`) |
| Rated-up share and stop or pause rate, per message type | Rated-up: `content_feedback` joined to `ai_runs` through `generation_id`. Stops: `briefing_subscribers.status` and a circle member's `paused` flag | A rate per message type: stop and pause record a current state, not which message came before. The ledger built for this does not count sends yet |
| Share of readers with real holdings, a goal, and at least one rule | `portfolio_positions` (active), `operator_profiles.goal_target_amount`, the price columns named in gate 3 | Circle members, who have no goal or rule. "Real" holdings cannot be told apart from test entries |
| Trades logged within 24 hours of a message, per message type | `user_trade_logs.created_at` against `notification_events.created_at` for the same `user_id` | Sells: only buys can be logged. Messages sent outside the notification router. `outbound_messages` has no writer wired in |
| How often a reader acts in line with a rule they set | Nothing | All of it: there is no rule record to compare an action with |

## Cheapest steps that make more of this measurable

1. Call the ledger's `record` from every send, rating, stop and pause.
2. Give each exam case a message type.
3. Make the export and `/forget` list the stores they cover, and test that list against the schema.
