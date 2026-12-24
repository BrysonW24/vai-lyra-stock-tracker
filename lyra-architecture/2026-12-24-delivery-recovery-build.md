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

## A level that still holds after a failed alert: no new alert (ruled, closed)

**A level a reader set fires once.** A refused send gets its one retry inside the hour under the switch. An unknown outcome is held, shown as "May not have arrived", and rides in the next read. Sending a "new" alert for the same key would be a second copy whenever the first did arrive, which is the fault this work removes. So the router's "already told" check in `dispatch.ts` stays as it is. (Lyra-comms, 24 Dec.)

How main behaves, for the record: the scanner does try again at the next scan, because a failed alert starts no cooldown, and the router answers "already told" whenever a message with the same key exists, delivered or not. Nothing is sent, and that is the intended result.

## Slack and WhatsApp under the switch (accepted)

Those two senders do not say what kind of failure they had, so with the switch on their failures are unknown and are not retried. Today the sweep retries them once. The founder is told this before the switch goes on. The rehearsal prints how many Slack and WhatsApp sends and failures the period held (`rehearsal: slack rows sent= failed=`, and the same for `whatsapp`), so the size of that change is read from its output and not guessed here.

## Rehearsal (reads Production, sends and writes nothing)

**No secret on any machine:** start the Delivery Watch workflow by hand from Actions. A manual start runs only the rehearsal, with the switch off; `days` defaults to 14. It retries nothing and pages nobody.

The same thing from a shell that has the worker's two read settings:

```bash
python -m workers.stock_scanner.delivery_watch --rehearsal --days 14
```

It prints counts, kinds and dates only: no message, name, account or chat, and for a missed read the date without which of the day's reads it was. A pass is all of these:

- The run is green.
- The `telegram rows sent=` and `failed=` figures match an independent count for the same days.
- `never delivered=` equals the three kinds added together.
- Every `would ...` line is one of: `held_may_have_arrived`, `held_refused_for_good`, `held_too_old`, `retried_at_ten_past`, `retried_within_the_hour`, `retried_within_the_day`.
- The last line reads `the recovery rule sends again after an unknown outcome: 0`.

The 8am read of 21 Dec should show as `would read:held_may_have_arrived = 1` with the date `2026-12-21`: whichever of the two stored reasons it carries, a timeout or none, its outcome is unknown. The line "today's rule sent again after an unknown outcome" counts the possible second copies the present sweep has already sent.

## Who turns it on

Nobody sets `DELIVERY_RECOVERY`, in the app or as a repository variable. The founder's yes turns it on, after the rehearsal passes.

## Four requirements before the switch (Lyra-data's notes, built in the follow-up)

| Requirement | How it is met |
|---|---|
| A slot claimed with no try recorded at all is told within the hour | The hourly watch reads the reads claimed in the hour and reports any with no delivery row as unknown: the firing stopped between the claim and the record, so the message may have gone |
| A chat that refuses for good does not page every hour | It is paged on its first refusal of a Sydney day and not again that day. Nothing disconnects the friend's Telegram: that is their setting and the founder's call. The rehearsal prints how many chats ended the period in that state |
| Public logs carry counts and kinds only | The hourly retry step and the nightly sweep print through `scripts/sweep-counts.py`: how many were released, retried and failed, by kind. Never the app's answer, a message id or a provider's words. The nightly sweep's old print of the whole answer, live until now, is gone |
| One rule for every Python sender | `DELIVERY_RECOVERY` is passed to `daily-read.yml`, `ai-briefing.yml`, `morning-guide.yml`, `hourly-stock-scanner.yml` and the whole worker job of `nightly-maintenance.yml`, as well as `delivery-watch.yml` |

## A read that never started

The hourly watch knows the three Sydney slots (8am, noon on weekdays, 6pm). When a slot fell in the hour it checks and nobody claimed it, the page says `no_claim` and names the slot, for example `2026-12-24/noon`: the firing never happened, stopped before it claimed the slot, or could not put a read together. A slot name is not personal, so it stays in the log and the pager line. It is not reported when the app itself would have sent nothing at that slot's time: the watch applies the same tests as the app (exactly one Sydney reader on scheduled reads, nothing muted, Telegram on, any timed mute over, outside their quiet hours). That silence is theirs. Two readers on scheduled reads is not silence: the app refuses to choose between them and sends to nobody. The page says `two_readers` and the slot, at the first read it costs each Sydney day and not at every slot. The nightly check still covers the same case a day later.

## Not in this build

- A failed scheduled read from a Python worker is still not written to `message_log`. That is the next pull request: without it the Messages screen cannot show such a failure.
- The Messages screen wording "May not have arrived" is Lyra-messaging's. The stored reason starts with the kind so that screen can read it.
