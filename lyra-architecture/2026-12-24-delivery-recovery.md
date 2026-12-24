# Delivery you can trust: a failed message is recovered or somebody is told

Lyra-schedule, 24 Dec 2026, Sydney. Goal B9. Design only: nothing here is built. Main read at 5b1ce5c3.

**In one line:** Lyra has two opposite faults today. The founder's 8am, noon and 6pm read never tries again after any failure. The friends read and the account reads always try again after any failure, including a timeout, so they can send a read twice. The fix is one rule for every sender: try again only when Telegram is known not to have delivered, never when the outcome is unknown, and tell somebody either way.

## 1. What happens today (each point read in the code)

| Sender | On a failure | Can it lose a message | Can it send twice |
|---|---|---|---|
| Founder's read, 8am, noon, 6pm (`src/lib/circle/send-edition.ts`) | The slot is claimed before the send and never given back. The cron's second try at ten past finds the claim and stops. The nightly sweep skips these on purpose (`dispatch.ts`, the `sydney-read/` rule) | **Yes, every failure** | No |
| Friends read (`broadcast.ts`) and account reads (`account-reads.ts`) | The claim is given back on any failure except "blocked the bot", so the firing half an hour later sends again | No | **Yes: a send that timed out but arrived is sent again** |
| Alerts and digests through the router (`dispatch.ts`) | The nightly sweep retries once, any kind of failure, if it is under 24 hours old | Yes, at the weekend (below) | **Yes: same timeout case** |
| Python workers' own sends (`workers/stock_scanner/telegram.py`: the legacy operator alert in `main.py`, the scheduled reads in `scheduled_send.py`, link subscribers in `briefing_subscribers.py`) | No retry anywhere. A failed alert is stored with its status. A failed scheduled read is counted but not logged: `message_log` records sent messages only | **Yes** | No |

- **Lyra-data's points all hold.** The route answers 503 and nothing reads it. The nightly watch (`schedule_watch.py`) passes when the slot's row exists, and the row exists even when the send failed. The sweep runs Tuesday to Saturday mornings Sydney with a 24 hour window, so a failure between 9:05am Saturday and 9:05am Monday is never retried.
- **Reasons.** The app's sender always stores a reason. The Python sender keeps only "Telegram API HTTP 400" and drops Telegram's own words. A worker's alert that failed at the hand-off to the app is saved with whatever the hand-off returned, which can be nothing: the likeliest source of the failure with no reason.
- **The 8 second limit.** The app gives Telegram 8 seconds, though the route has 60. The stored reason "telegram sendMessage timed out" is that limit.

## 2. The rule

Every failure is one of three kinds, decided from Telegram's answer and nothing else.

| Kind | What it means | Examples | What Lyra does |
|---|---|---|---|
| **Refused, try again** | Telegram answered no, or was never reached. Nothing was delivered | "Too many requests" with a wait; the connection could not be opened | The same slot may try once more, at the next firing inside the slot's window |
| **Refused, final** | Telegram answered no and will again | The person blocked the bot; chat not found; message too long | No retry. Stored and told |
| **Unknown** | The request left and no clear answer came back | Timed out; a 5xx; a reply that is not Telegram's JSON; "sent" with no message number | **Never sent again automatically.** Stored as "may not have arrived" and told |

- **Can Lyra find out whether a timed-out message arrived? No.** Telegram gives a bot no way to list or look up the messages it sent. So an unknown stays unknown, and the only safe act is not to resend.
- **What it does instead for an unknown read:**
  1. Makes them rarer: for the scheduled read the limit goes from 8 to 20 seconds, inside the route's 60, whether the switch is on or off. A slow answer then arrives as a yes or a no. The friends reads and the alerts keep 8: they send one chat after another in the same time.
  2. The next read carries what the missed one held. This works today: a read not recorded as sent does not count as shown, so its lines are still new at the next slot.
  3. Messages shows "May not have arrived", not "Could not be delivered".
  4. The operator is paged within the hour (section 3).
- **How "try again" stays once-only, with no migration.** The slot claim is never given back. The second firing may adopt the claimed slot only when its one delivery row says "refused, try again", and only after it writes a retry row whose key is unique per slot. The database's existing unique index lets exactly one firing win. The outcome is written to that row. A third try cannot happen: the retry row is there.
- **The same rule for the friends read, the account reads and the sweep.** They stop giving a claim back, or retrying, on an unknown. That removes today's double-send. It also means a friend's timed-out read is not resent: they get the next one.

## 3. A reason every time, and somebody told

- **A reason every time.** No failed row is written without a kind (one of the three above) and Telegram's own words, with the bot token removed as today. The Python sender keeps Telegram's description, not just the status number. A hand-off that returns nothing stores "no reason returned by the app".
- **The message number is kept.** The founder's read does not store Telegram's message number on success today. It will: that number is the only proof of delivery Lyra can hold.
- **The watch checks delivery, not the row.** `schedule_watch.py` passes a slot only when it has a delivery row marked sent. A slot that is failed, unknown or missing fails the check and pages through the pager that exists (`notify-failure`).
- **Within the hour, not the next morning.** The same check also runs from a job that fires every hour (the build names which; it must be one that is not itself switched off). It reads two tables and prints counts only.
- **No new message to friends.** The page goes to the operator's alert chat. A friend is never told "your read failed".

## 4. The weekend gap

- **Sweep every day.** One call to the app, moved to a job that runs seven days. Cost: one request a day.
- **An age limit in place of luck.** A price alert is retried only while it is under 6 hours old; after that it is stored as "expired, not sent" and shows on Messages. A digest keeps the 24 hours. Today a Friday alert can be retried on Saturday morning with Friday's price.

## 5. Codex's unpushed Telegram work (pillar P19, `codex/phase5-comms`)

Read only.

**Right, and worth bringing over**
- **The sorting in `telegram.ts`:** a refusal is only Telegram's own JSON saying no with a 4xx status. A timeout, a 5xx, a proxy page or a garbled reply is not a refusal. This is the table in section 2, and it is correct.
- **"Sent" needs a real message number** (`telegramReceipt` in `read-delivery.ts`); without one the outcome is unknown.
- **Fixed reason labels** (blocked, rejected, rate limited, timeout, unconfirmed) stored with every row, plus the attempt count and time. The columns already exist.
- **Never resending an unknown.** The assessment reads this as a fault ("a timeout would never be retried"). It is the right rule, for the reason in section 2.

**Wrong, or missing**
- **It never gives a refused slot a second firing.** Its only retry is inside the same call, for a wait of 2 seconds or less. A longer "too many requests" loses the read. Section 2's adopted retry covers that.
- **Nobody is told.** An unknown is recorded and that is all, apart from the account-reads job going red.
- **It leaves the 8 second limit**, so it makes more unknowns than it needs to.
- **It leaves a friend out of the friends read when their account link is half-finished,** and stops the whole broadcast if those permissions cannot be read. That is a separate change to who receives a read. It is not needed for recovery and should not ride in with it.

**Not worth bringing over:** the slot table and its migration (`read-slot.ts`, 124). The existing event and delivery rows already hold the claim and the outcome.

## 6. Build order, each behind `DELIVERY_RECOVERY` (ships off, read from the environment)

1. **Sort and store.** The three kinds, the reason, the message number, the 20 second limit. With the switch off nothing behaves differently; with it on, rows carry the kind. No migration.
2. **The watch checks delivery.** Counts only, pages the operator. Sends nothing to a reader.
3. **The founder's read adopts a refused slot at ten past.**
4. **The friends read, account reads and sweep stop resending an unknown;** the sweep runs daily with the age limit.

**Rehearsal for the founder before the switch:** a script that replays the last 14 days of delivery rows through the new rule and prints, in counts, what would have been retried, what would have been held as unknown and what would have been paged. On today's numbers (43 sent, 2 failed) a timed-out 8am read is an unknown: paged within the hour, not resent, and carried by the noon read.

## Decisions that are not mine

1. **An unknown is never resent, for alerts too.** Today the sweep resends a timed-out alert, which risks a duplicate and has recovered some. The rule above trades a possible lost alert for no duplicate.
2. **Paging the operator within the hour** for a failed or unknown read, through the existing alert chat.
3. **The 6 hour limit on retrying a price alert.**
