# One record per person (board rows 101, 102, 104, 105)

2026-12-07, lane A. Design and draft SQL only. Nothing is applied, and no app code changes here.

## The problem

One person can be an account, a Telegram circle member, an email subscriber and a device, and Lyra
cannot tell they are the same person. So preferences do not follow them, deleting an account leaves
some of their data behind, and there is no record of what each person was sent.

## The tables

| Table | Holds | Who can read (row-level security) | Written by |
|---|---|---|---|
| `people` | one row per person; the account when there is one | the signed-in person, own row | server |
| `identities` | proven ways to reach them: account, Telegram chat, email, WhatsApp, device | own rows | server |
| `preference_profiles` (from 062) | preferences, now keyed by person | own row; own writes as in 062 | app and server |
| `circle_members` | topics, holdings, read settings | own row | server |
| `circle_feedback` | notes people sent, with no name | nobody (service role only) | server |
| `message_log` | each message to each person | own rows | server |
| `message_events` | rating, open, tap, reply, stop | own rows | server |

No signed-in session can write any new table. For preferences, a trigger derives the person from the
account, so nobody can file their row under someone else.

The first two tables are built (migration 069). Drafts still to build, in `2026-12-07-person-record/`:
`065_person_preferences_and_circle.sql` (needs 062, still on its own pull request),
`066_message_log.sql`, `rollback.sql`. They move to `supabase/migrations/` when approved.

## Linking people (row 101)

Built as `supabase/migrations/069_people_and_identities.sql`, which replaces draft 064. Apply it in
the Supabase SQL editor; it is safe to run twice. Two things changed from the draft: a Telegram
channel marked verified is not proof (a signed-in person can verify any chat that accepts a message),
so only chats paired by code are linked, as they pair (the app
links only with `ENABLE_PEOPLE_LINKING=true`, and existing channel rows are not backfilled because
their owner can write them); and a subscriber's account is not used to join their address.

Two records are joined only by proof: a signed-in session, a Telegram pairing code, or a confirmed
email address. A matching name or a typed address never joins anyone. Circle members with no account
get their own person; their holdings become names they watch, not an account's portfolio.

## Backfill

| Who | Where it happens |
|---|---|
| Every account | migration 069 |
| Confirmed sign-in emails | migration 069 |
| Chats paired by code | as they pair, with `ENABLE_PEOPLE_LINKING=true` (no backfill) |
| Active briefing subscribers (joined by their own chat or address) | migration 069 |
| Preferences from 062 | migration 065 |
| Circle members (in Redis, so SQL cannot see them) | a script, run once, safe to repeat |

The script reads each `member:<chatId>`, finds the person by Telegram identity or creates one, and
upserts `circle_members`. It prints counts only, never names or chat ids.

## Moving the circle (row 102)

Built as `supabase/migrations/070_circle_members.sql`, `src/lib/circle/members-db.ts` and
`scripts/backfill-circle-members.mjs`. Steps: apply 069 then 070; set `CIRCLE_STORE=copy` (saves are
now copied); run the backfill without `--write`, then with it; set `CIRCLE_STORE=postgres`. Redis
still decides who is in, so unsetting the variable is the whole rollback; run the backfill again before
switching back on, because saves made while it was unset were not copied. Ticker requests, notes and ratings stay in Redis.

1. Apply the migrations.
2. Write member changes to both Redis and Postgres.
3. Run the backfill script and compare the counts.
4. Set `CIRCLE_STORE=postgres`: reads come from Postgres.
5. After a quiet week, stop writing members to Redis and delete the member keys.

Staying in Redis: conversation turns (seven days), `epoch`, `once` markers and `last-read`. Ratings
become `message_events`; ticker requests become `circle_members.requests`.

The risk to accept: today the circle works with the database down. After step 4 it does not.

## One delete path and export (row 104)

A single list in code names every table and Redis key that holds personal data, and how each is
erased and exported. Account deletion, `/leave`, unsubscribe and export all use it. A test fails when
a table with a `user_id` or `person_id` column is not on the list.

Gaps this closes, found while reading the code:

- Export covers only the profile, settings and operator profile rows (and the twin).
- A briefing subscription survives account deletion (its `user_id` is only cleared).
- `notification_engagements` has no link that deletes it.
- Message ratings in `content_feedback` from a chat or subscriber link are not tied to an account.
- `community_ideas` and `api_usage_logs` are kept with the user cleared; the list must say why.

| Action | Result |
|---|---|
| `/forget` | wipes the conversation, as today |
| `/leave` | removes circle membership; deletes the person if nothing else is attached |
| Delete account | removes the person and everything under them |

**Choice for the founder:** row 104 reads as if `/forget` should erase everything. Today it only
clears the conversation, and people may rely on that. This design keeps it, and says so in the reply.

## Message history (row 105)

`message_log` is unique on person, channel, message type and occasion, so a retry cannot send twice;
the send queue in row 121 builds on that. Ratings, replies and stops are recorded because the person
did them on purpose. Opens and taps are recorded only when `twin_capture_enabled` is on. Rows are
kept 90 days and removed by the nightly pruning job, which must include this table before it fills.

## Rolling back

`rollback.sql` drops everything the three drafts add and restores the 062 key. It refuses to run
while a preference belongs to someone with no account, because going back would delete it. After
circle step 4, set `CIRCLE_STORE` back to Redis first; that is the whole rollback until step 5.

## Checked and not checked

Applied twice on a scratch Postgres built from every migration, with 062. The access rules held,
deleting an account removed its rows, and rollback then re-apply worked. Not checked: real data
volumes, the backfill script (not written) and any app code.

## Build order after approval

Apply 069, then 065-066, then the shared personal-data list and delete path, then the circle dual write and
backfill, then message logging. Circle code belongs to the messaging lane.
