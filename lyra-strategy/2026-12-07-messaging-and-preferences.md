# Messaging and preferences - design for the founder's reaction

7 December 2026. Lane F. Status: **proposed**. Section 10 is the part that needs you. Rules that need
more room (WhatsApp, the scheduler, the request store) are in
[the detail note](2026-12-07-messaging-detail.md). The wording of items you asked for in a sentence is my
reading of it: correct anything that is not what you meant.

**Today, plainly:** people on `/subscribe` receive nothing. Their briefing is the paid AI Briefing, and
that job is switched off. The free evening briefing (v0.150.0) puts a briefing in the app but sends it
to nobody. Sending it to subscribers is part of this work.

## 0. Signing up is a chat

You liked this, so it is the main path (Telegram first). One tap on `/subscribe`, in account settings or
on the circle invite opens the person's own private chat with the bot, using the links Lyra already
uses. The bot asks, they tap: sizes, subjects, names they hold (typed, read by code only), which updates
and when, their time zone, fun facts. About a minute. It then shows **what it understood** with "Looks
right" and "Change", and sends a **first sample built from their answers** out of the latest published
update, with its date. If nothing has been published yet it says so and when the first will come: no
made-up sample. Stopping half way keeps what was ticked and sends no chasers; STOP works at any step.

The web checklist stays for people with no chat app, and both write the same profile.

**Pilot line**, shown where sizes are picked (web and chat), in `/start` and `/help`, and whenever
coverage falls short:

> Lyra is in pilot. It follows about 60 US tech names closely, plus news it can source. A size with
> nothing behind it sends nothing yet. Ask for more with /tickers.

## 1. One profile, every channel

| Field | What the person picks | Empty means |
| --- | --- | --- |
| Company size | any of the five sizes below | every size |
| Subjects | the 11 themes and 4 desks `/subscribe` has today, plus rates/FX/oil and crypto | every subject |
| Regions | US, Australia, Asia, Europe | every region |
| Names | up to 20 tickers they hold or watch | none |
| Schedule | which updates, which days, what time, time zone, quiet hours (section 4) | morning and evening on weekdays, quiet 10pm-7am Sydney |
| Fun facts | off, one or two a day | two |
| Detail | short (my matches, then a count of the rest) or full (my matches first, then the rest) | full |
| Learning | on or off | on |

Sizes use the cut-offs Lyra already has (the model lab), in US dollars, by what the whole company is
worth: **penny / micro** under $300 million; **small** $300 million to $2 billion; **mid** $2 to $10
billion; **large** $10 to $200 billion; **ultra large (mega)** over $200 billion.

| Channel | Kept in | If the migration is not applied |
| --- | --- | --- |
| Account | new `preference_profiles` table, one row per account | kept on the device |
| `/subscribe` | new `preferences` column beside today's `topics` and `holdings` | topics and names only |
| Telegram circle | the member's record in Redis | no migration needed |
| Solo | the browser's local storage | no migration needed |

It is one shape with one validator (`src/lib/preferences/`) and one file of choices that both the app
and the workers read. It is **not** one identity: a friend in the circle who also has an account has two
copies. The exception is Telegram paired to an account, which uses the account's profile. The circle's
current topics carry across (Chips to Semiconductors, IPOs to the IPO desk, and so on).

## 2. What Lyra can really send for each size

Counted from the code today. A name's size comes from Lyra's hand-kept company list; many names have
none yet.

| Size | The free market read (66 US tech names) | The account scanner (63 names) | Elsewhere |
| --- | --- | --- | --- |
| Penny / micro | **nothing** | 4 | 9 on the curated company list |
| Small | **nothing** | 10 | 22 on the list; a "Small caps" news desk |
| Mid | 2 | none tagged | 38 on the list |
| Large | 10 | 7 | 43 on the list |
| Mega | 7 | 7 | 13 on the list |
| Size unknown | 47 | 35 | |

- The engine that covers every US-listed company is not running live (`EW_REAL_UNIVERSE` is off).
- There is no screen for "shares under US$5", the usual meaning of penny stock.
- Outside the US, Lyra reports index moves and the names a person typed, not company news by size.

So the checklist says under each size what is behind it, for example "Penny / micro: 4 names scanned,
news when a source carries it - some days nothing". A day with nothing says "Nothing for small caps
today". It is never padded with large caps presented as a match.

Before curating by size I will tag the untagged names by code (SEC share count times last close, kept
in a dated file). A name with no figure stays "size unknown" and never counts as a match.

## 3. Learning

Two layers. **Chosen** is what the person set; only they change it. **Noticed** is what code counted;
it can only change the order of things, never remove anything, and it expires after 30 days.

| Signal | What code does |
| --- | --- |
| The checklist, `/topics`, `/hold`, `/drop` | sets Chosen |
| A weekly one-tap question | sets Chosen, only from the button tapped |
| 👎 then "not relevant" | makes the next question "which of these should I stop leading with?" |
| 👍 / 👎 alone | counted for the report; a whole-message rating cannot say which item they meant |
| Asking about a ticker 3 times in 14 days | Noticed: leads with it. Then asks "add it to your names?" |

No model reads the signals or edits a profile. `/me` and account settings show both layers, delete
anything in them, and switch learning off (which also stops the questions and clears Noticed).

**Questions.** At most one a week per person; only just after they rated a message or wrote to the bot
(in the app, after they opened an update - Telegram cannot tell us a message was read); never in quiet
hours; after two left unanswered for three days, no more until they open `/me`. Email gets none.

Example: "Lately your reads led with chips and power. Want more on small caps too? [Yes] [No] [Stop
asking]"

## 4. Scheduled updates and fun facts

Each person has two slots, **morning** and **evening** (circle members get the circle's reads in them),
plus alerts for accounts. They choose which, on which days, at what local time and in which zone. Change
it any time with `/schedule` or `/facts`, a button, or account settings.

One scheduler serves every channel: a job fires every 30 minutes and the app works out who is due, as
the circle already ignores a firing before its Sydney time. So **the smallest step is 30 minutes**. The
promise is "from 7:30", not "at 7:30": GitHub's timers run late and have skipped hours before. A time
earlier than the writing is finished (about 9am and 9pm Sydney in summer) sends when it is ready. A time
inside quiet hours waits for them to end. Nothing is sent twice.

**Fun facts** are their own short message just after each slot, from Lyra's checked list: never written
by a model, always with the source, never a tip, matched to the person's picks where one fits, and not
repeated until they have had them all. Only **48 of the 180 facts have a source** today, which is about
five weeks at two a weekday. I will add more, each checked against its page.

## 5. Curating

The facts and the writing are shared. Code scores each item for each person: one of their names, then a
chosen subject or size, then a noticed interest, then everything else, keeping the original order within
each group. The first line says what matched, or that nothing did.

A model writes once, for everyone. A separate call per person would cost nothing for 12 friends on
Groq's free allowance (about 3,000 tokens a message against 200,000 a day) but breaks past about 30
people, and every extra call is another chance for a wrong sentence. I recommend against it.

Research only: a preference decides what Lyra reports on, never what to do about it. Every existing
guard stays on every message.

## 6. Requests and feedback (the pilot's ears)

- `/tickers BHP.AX, SOFI` (or a button when something is not covered): saved, answered "logged for the
  pilot", no date promised. Symbols are checked, 10 per message and 20 a day.
- `/feedback` is the one door for notes, for every member and chat sign-up, with one tap for bug, idea,
  praise or other. It is the circle's existing path, widened, not a second one.
- **One store, in your database** (Supabase), because lane A can query it and it survives longer than the
  cache. Until you apply the migration, entries wait in Redis and are moved over; none are lost.
- **Distribution:** a weekly digest to the owners and `/requests` any time: names and sizes ranked by how
  many different people asked (what decides the scanner's next names), then bugs and ideas. Code counts;
  a model may summarise notes but never changes a number. Nothing is added to the scanner automatically.

## 7. How we know it works

- **Ledger:** daily counts only, no names or chat ids, by message type, channel and size: accepted by
  Telegram or the email service (neither proves it was read), failed, 👍, 👎, reasons, questions asked,
  answered and ignored, pauses and STOPs.
- **Relevance score:** the share of a message's items that match the reader's profile. Not scored for
  someone with an empty profile.
- **Report:** one command prints the week.
- **Offline** (before anything ships): the exam in `lyra-evals/messaging/`, made-up people and days. The
  update must lead with the matches, invent no figure or name, pass every guard and admit an empty size.
  The code sits it in CI; any model, hosted or on our own machine, sits it through lane E's eval runner.
  Requests are examined too: saved once, an uncovered size gets the pilot line, injected instructions are
  stored as text, and the tally matches the store.
- **Online** (what real readers do): accepted, failed, taps, 👍/👎, answers, pauses, STOPs, fun facts
  switched off. Telegram gives no delivery or read receipt, so "opened" means they tapped something.
- **Side by side:** each count carries which model and prompt wrote the message, so the report puts the
  exam score beside how readers responded. A winner offline that readers rate worse does not stay.

## 8. WhatsApp

Not built until you say yes. It needs your Meta business verification, message templates approved by
Meta and a token; it charges per message; and outside 24 hours of the person's last message only an
approved template may be sent. The detail note lists each step.

## 9. Order of work

1. v0.150.0 - the free evening briefing (built and green, waiting to be merged).
2. The harness and the offline exam (does not wait for you).
3. The next version - the profile, the chat sign-up, the web checklist, `/tickers` and `/feedback`.
4. The scheduler, curated sending (including subscribers), fun facts, then the weekly question.

## 10. Your call

| # | Choice | I recommend |
| --- | --- | --- |
| 1 | "Penny stocks": the same tick as micro (company under US$300M), or its own tick for shares under US$5 (needs a new screen) | one tick, "Penny / micro" |
| 2 | A size with little or nothing behind it: tickable with an honest line, or greyed out | tickable, so we learn what people want |
| 3 | Noticed interests: may reorder on their own (shown in `/me`), or do nothing until the person says yes | reorder on their own |
| 4 | One shared text reordered per person, or a model call per person | one shared text |
| 5 | "Online vs offline": did you mean tests against real readers (as section 7 has it), hosted models against our own machine, or what happens when a person or the app is offline? | the first; the second is covered anyway |
| 6 | WhatsApp: start Meta's verification now, or after Telegram has run for a few weeks | after |

## 11. Recommendations in steps (design only, nothing built)

You asked for recommendations once Lyra knows enough about a reader. Three levels: **1** context about
a theme you picked; **2** "take a look" cues on names you hold or watch; **3** a direct call with size
and levels. Lane E's note `lyra-ai/2026-12-07-recommendation-mode.md` covers the writing side.

### Read this first: level 3 is licensed work

Under Australia's Corporations Act (s766B), a recommendation meant to influence a decision about shares
is financial product advice. It is **personal** advice if the person's goals, money or needs were
weighed, or a reasonable person would think so, and a disclaimer does not settle it
([ASIC on the types of advice](https://asic.gov.au/regulatory-resources/financial-services/financial-advice/your-obligations-when-giving-financial-advice/types-of-financial-product-advice),
[s766B](https://www.austlii.edu.au/au/legis/cth/consol_act/ca2001172/s766b.html)). Level 3 is that by
design. I know of no licence Vivacity holds. **Do not build or send level 3 until a financial services
lawyer says how** (own licence, or as another licensee's representative). A level 2 cue built on your
holdings is close to the line too: keep it to facts about what happened, and have the lawyer read the
wording. I am not a lawyer and this is not legal advice. Today's rule, research never advice, and the
guards that enforce it stay until you change them.

### The floor: what Lyra must know

| Level | Needs | Collected today | Missing |
| --- | --- | --- | --- |
| 1 Theme context | one subject or company size picked | sizes at account setup (PR 23) and in the circle; topics in the circle | subjects on the web |
| 2 Take a look | level 1, a held or watched name, and a yes to cues | names: account setup and `/hold` | the yes |
| 3 Direct call | a separate yes, plus risk, horizon, goal, and capital or largest position size | account setup has fields for all four | see below |

**The stored risk and horizon cannot be trusted yet.** Account setup pre-fills "balanced" and "daily",
and counts a pre-filled answer as answered, so a saved value may never have been chosen. Capital is
asked only on the two longer setup paths. The circle, subscribers and Solo have none of the four on our
side. So the floor counts an answer only if the person tapped it, with the date, and asks again after six
months.

### The check-in

Sent **once**, after the first week or the fifth visit, whichever comes first: a card in the app, and one
Telegram message with tick buttons and Done.

- [ ] Things to look into
- [ ] Stocks you might be interested in
- [ ] New themes
- [ ] Market context for what I follow
- [ ] Direct calls on my holdings *(shown as "not offered yet"; a tick records interest only)*

Plus one optional line (on Telegram, a reply to that message). Ignored means no chaser.

**Where it is kept:** the ticks and the date sent go in the same profile as the sizes, `preference_profiles`
(migration 062), so no new table; the circle keeps them on the member record and Solo on the device. The
free line is a feedback note, stored as text and never read as an instruction. **Change it any time:**
`/checkin` on Telegram, or one button beside your sizes in the app. `/privacy` and the privacy page say
all of this before it ships.

### How a level 2 cue reads

A made-up example, the same on Telegram and on Updates:

> **NVDA** - you hold it
> **What happened:** the company filed its quarterly report (Tue 8 Dec, source link).
> **Worth a look:** the revenue and guidance pages, and the move since, 5 sessions (Lyra's own figure).
> Open NVDA in Lyra
> Research, not advice.

Every figure comes from a stored market session and carries its date (the stored global feed, once it
exists), never from a live read. Code picks the event and every number; the link is the one PR 26 makes work. No "buy", "sell", "hold",
"trim" or price level, and the advice guard checks it like any message.

**The next day** it says what it follows: "More on yesterday's NVDA note (Tue 8 Dec): ...", only when
something new happened. For that Lyra keeps, per reader, the cue's name, event and date for 14 days.

### Quiet rules

- At most **one cue message a day**, holding at most three names; nothing in quiet hours.
- The same event is never sent twice, and no news means no message.
- Below the floor the reader gets **a question, never a guess**: at most one question a week.
- "Fewer of these" under every cue; STOP ends everything.
- Cue, check-in and answer counts go in the messaging ledger, and the exam gains cases for each: below the
  floor asks, a default is not an answer, no advice words.
