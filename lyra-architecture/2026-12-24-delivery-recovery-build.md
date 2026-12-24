# Delivery recovery: what was built

Lyra-schedule, 24 Dec 2026, Sydney. Goal B9. The design is `2026-12-24-delivery-recovery.md` (pull request #1582). This page is the build, the rulings it follows, and how to rehearse it.

**In one line:** the rule is built and off. With the switch off every sender, row and screen is exactly as before. Switching it on is the founder's call.

## The switch

`DELIVERY_RECOVERY`, on only when its value is `on`. It lives in two places and both ship off:

| Where | What it turns on |
|---|---|
| The app's environment | Failure kinds, the 20 second limit, the stored message number, the second try at ten past, no second copy after an unknown outcome, the retry rule |
| The repository variable | The hourly Delivery Watch job, and the nightly watch failing when a slot was not delivered |

The repository variable alone changes nothing a reader sees: the app answers the hourly retry pass with "skipped" unless its own switch is on.

## Rulings followed (Lyra-comms, 24 Dec)

1. **An unknown outcome is never sent again, alerts included.** Every sender, every channel. Slack and WhatsApp do not say what kind of failure they had, so with the switch on their failures are unknown and are not retried.
2. **Paging.** The operator's existing alert chat only. At most one message an hour, carrying counts by kind and the read slot, never an account or chat id, and nothing when all was delivered. The nightly watch fails when a slot was not delivered.
3. **Alerts.** One retry for a definite refusal, inside 60 minutes of the alert being made, with a line saying when it is from: "Delayed: this alert is from 1:40pm Sydney time." After that it stays not delivered. A digest keeps its day. Scheduled reads: the ten-past firing adopts the slot once.

Lyra-data's four notes are requirements here: anything that cannot be proven never to have left is unknown; an unfinished retry row counts as not delivered; the 20 second limit and the stored message number sit behind the switch; and the design page's "43 sent, 2 failed" is Lyra-comms' read-only count on Production for the 14 days to 24 Dec, 1:27pm Sydney.

## What decides the kind

| Kind | Only when |
|---|---|
| Refused, try again | Telegram's own JSON said no with a 429, or the connection never opened |
| Refused for good | Telegram's own JSON said no with any other 4xx, or Lyra refused the message itself before sending |
| Unknown | Everything else: a timeout, a reset, a 5xx, a page that is not Telegram's JSON, a yes with no message number, a failure with no stated kind, and any row written before the switch |

The kind is stored in front of the reason, for example `[unknown] telegram sendMessage timed out after 20000ms`. No migration: the columns exist.

## Does a price alert go out again as a new alert if its level still holds?

**No, not on main, and not in this build.** The scanner does try again at the next scan, because a failed alert starts no cooldown. But the router answers "already told" whenever a message with the same key exists, whether or not it was delivered, so nothing is sent.

What it would take: at that one check in `dispatch.ts`, let a new message through when the earlier one has no delivered try, so it is composed afresh with the current price and time. That is a change to what reaches a chat and to the once-only rule for a level a reader set, so it is a decision of its own and is not built here.

## Rehearsal (reads Production, sends and writes nothing)

From the repository root, with the worker's two read settings in the environment (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`):

```bash
python -m workers.stock_scanner.delivery_watch --rehearsal --days 14
```

It prints counts only. A pass is all of these:

- The command exits 0.
- The `telegram rows sent=` and `failed=` figures match an independent count for the same 14 days.
- `never delivered=` equals the three kinds added together.
- Every `would ...` line is one of: `held_may_have_arrived`, `held_refused_for_good`, `held_too_old`, `retried_at_ten_past`, `retried_within_the_hour`, `retried_within_the_day`.
- The last line reads `the recovery rule sends again after an unknown outcome: 0`.

The 8am read of 21 Dec should show as `would read:held_may_have_arrived = 1` with the slot `2026-12-21/morning`: whichever of the two stored reasons it carries, a timeout or none, its outcome is unknown. The line "today's rule sent again after an unknown outcome" counts the possible second copies the present sweep has already sent.

## Not in this build

- A failed scheduled read from a Python worker is still not written to `message_log`; it is counted in the run and its reason is now kept on the result.
- The Messages screen wording "May not have arrived" is Lyra-messaging's. The stored reason starts with the kind so that screen can read it.
