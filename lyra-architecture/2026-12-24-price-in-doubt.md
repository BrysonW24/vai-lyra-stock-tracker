# What a friend sees when a price is in doubt

Lyra-schedule, 24 Dec 2026, Sydney. Goal B4. Ruled by Lyra-comms on 24 Dec; the rulings are written in below. Nothing here changes a screen yet: the only thing built is the counts-only setting in the last section. It follows [the cross-check design](2026-12-24-price-cross-check.md).

**In one line:** a price that two sources disagree on is never shown as a price. The reader sees words and the last close both agreed on, with its date: never a silent wrong price, never a zero.

## What the friend sees (ruled)

| State | When | In place of the price | One tap down, on the stock page's price detail |
|---|---|---|---|
| Checked | Two sources gave a close for the same day and agree within the limit | The price | "Checked against a second source", with the date |
| One source | The second source was silent, covers another day, or does not cover this market | The price, with no label | "From one source" |
| In doubt | Both answered and they disagree past the limit | "Price in doubt" | "Two sources disagree on this price." The last close both agreed on, with its date. Neither of today's two figures |
| No price | No source answered | "No price right now" | The last agreed close and its date, if there is one |

- **No "One source, not checked" label on rows (ruled).** It would sit on nearly every ASX name for ever and gives a friend nothing to act on. A single-source price shows as a price. The price detail, one tap down, says "From one source", and the method page says which names are cross-checked.
- **"Price in doubt" and "No price right now" replace "Data unavailable" (ruled).** Two phrases because the two cases differ.

## The rules behind it

- **Never a zero.** A missing, zero or negative figure from a source is silence, not a price. It never becomes "$0.00" or "0%".
- **Never a guess.** No average of two sources, no choosing the likelier one, no old price shown as today's. An older price always carries its date.
- **A portfolio total keeps the doubted holding, at its last agreed close, and says so (ruled).** For example: "BHP.AX at its 23 Dec close". A total that drops a holding is a wrong, smaller number; withholding the whole total loses everything for one name.
- **The day's move is the part that was read (ruled, the rule of #1613).** "From 3 of 4 holdings", and never a percent for a part.
- **A single name's daily move needs two good closes.** Otherwise the move is left out, not shown as 0%.
- **Scores and alerts.** A name in doubt is not scored that run, by the path that exists today; its last score keeps its date. No price alert fires on a price in doubt. No friend is sent anything to say a price is in doubt.
- **Messages.** A read or briefing that would quote a price in doubt leaves the figure out and names the company without it.

## The ASX side, on what Lyra already reads

The ASX's own site feed is not used: its terms bar automated reading (found by Lyra-open-workers), and the question is with the founder. So the plan rests on the two ASX sources already in the code: Yahoo first, and EODHD's free plan as the second.

**The 20 is not the cross-check's to spend (corrected; found by Lyra-data).** It is one shared daily allowance, counted in one place (`reserveCalls` in `src/lib/market/eodhd-asx.ts`, 20 unless `EODHD_ASX_DAILY_CALLS` says otherwise). It resets at midnight GMT, which is 11am in Sydney in summer and 10am in winter. Other reads already spend it:

| Read | Cost | How often |
|---|---|---|
| Company basics for one ASX name | 10 | Once per name per day, then kept for the day |
| The ASX directory | 1 | Once a day, then kept for the day |
| The Sydney read's two names (NXT.AX, GMG.AX) | Up to 2 | Up to twice in one allowance day, when read before and after 6pm: up to 4 |
| A signed-in reader's ASX price, when Yahoo gave none | 1 a name | Once per name per day |

**The cross-check's share: 5 closes a day (proposed number, for the build that follows).** 20, less one basics read (10), the directory (1) and the Sydney read (4), leaves 5. The cross-check takes those 5 and no more, spends them through the same counter, and runs after the others so it can never starve the basics read. If C below makes the Sydney read Yahoo first, its 4 are freed on most days, but the share stays 5 until that is measured.

**Order (ruled):** ASX names held by someone first, largest holding first.

Turning `ENABLE_EODHD_ASX` on stays the founder's decision and is not asked for here.

**What that leaves uncovered, said plainly:**
- **At most 5 ASX names a day are cross-checked.** Every other ASX name is single-source that day, held or not.
- **On a day with two basics reads the allowance is gone** and no ASX name is cross-checked.
- **With EODHD left off, no ASX name is cross-checked.** That is the state today.
- **ASX prices during the session** are never checked by anyone: EODHD's free plan gives closes only.
- **A wrong ASX price from Yahoo on an unchecked name is still shown as a price.** Only the price detail says it came from one source. Nothing catches the error.
- **Hourly prices behind the score**, US and ASX alike, stay single-source. No free second supplier exists.

## The limit, and the counts-only setting (built)

**0.5% stays a proposal (ruled)** until a week of counts is in. So the switch `PRICE_CROSS_CHECK` has two settings, and nobody sets it:

| Setting | Counts in the run's summary | A disagreement | The run fails when |
|---|---|---|---|
| `counts` | Yes | Recorded in the summary as "not paged (counts only)". Nobody is paged | The second source's key is missing or refused |
| `on` | Yes | The operator is paged with one line: counts and tickers, never a price | Also on any disagreement, or when nothing could be compared |
| anything else | No | The job does not run | |

A week on `counts` settles the limit. Paging (`on`) comes after Lyra-comms rules on it.
