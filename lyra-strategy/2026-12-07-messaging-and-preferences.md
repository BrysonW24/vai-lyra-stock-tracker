# Messaging and preferences - design for the founder's reaction

7 December 2026. Lane F. Status: **proposed**. Section 7 is the part that needs you.

**Today, plainly:** people on `/subscribe` receive nothing. Their briefing is the paid AI Briefing, and
that job is switched off. The free evening briefing (v0.145.0) puts a briefing in the app but sends it
to nobody. Sending it to subscribers is part of this work.

## 1. One profile, every channel

| Field | What the person picks | Empty means |
| --- | --- | --- |
| Company size | any of the five sizes below | every size |
| Subjects | the 11 themes and 4 desks `/subscribe` has today, plus rates/FX/oil and crypto | every subject |
| Regions | US, Australia, Asia, Europe | every region |
| Names | up to 20 tickers they hold or watch | none |
| When | morning, evening, or Friday only; quiet hours; time zone | morning and evening, quiet 10pm-7am Sydney |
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

## 4. Curating

The facts and the writing are shared. Code scores each item for each person: one of their names, then a
chosen subject or size, then a noticed interest, then everything else, keeping the original order within
each group. The first line says what matched, or that nothing did.

A model writes once, for everyone. A separate call per person would cost nothing for 12 friends on
Groq's free allowance (about 3,000 tokens a message against 200,000 a day) but breaks past about 30
people, and every extra call is another chance for a wrong sentence. I recommend against it.

Research only: a preference decides what Lyra reports on, never what to do about it. Every existing
guard stays on every message.

## 5. How we know it works

- **Ledger:** daily counts only, no names or chat ids, by message type, channel and size: accepted by
  Telegram or the email service (neither proves it was read), failed, 👍, 👎, reasons, questions asked,
  answered and ignored, pauses and STOPs.
- **Relevance score:** the share of a message's items that match the reader's profile. Not scored for
  someone with an empty profile.
- **Report:** one command prints the week.
- **Offline exam** (`lyra-evals/messaging/`): made-up people and made-up days. The update must lead with
  the matches, invent no figure or name, pass every guard and admit an empty size. It runs on the code
  in CI, and any open model can sit the same exam through lane E's one door for model calls.

## 6. Order of work

1. v0.145.0 - the free evening briefing (in progress now).
2. The harness and the offline exam (does not wait for you).
3. v0.150.0 - the checklist and the profile on all four channels.
4. Curated sending, including subscribers, then the weekly question.

## 7. Your call

| # | Choice | I recommend |
| --- | --- | --- |
| 1 | "Penny stocks": the same tick as micro (company under US$300M), or its own tick for shares under US$5 (needs a new screen) | one tick, "Penny / micro" |
| 2 | A size with little or nothing behind it: tickable with an honest line, or greyed out | tickable, so we learn what people want |
| 3 | Noticed interests: may reorder on their own (shown in `/me`), or do nothing until the person says yes | reorder on their own |
| 4 | One shared text reordered per person, or a model call per person | one shared text |
