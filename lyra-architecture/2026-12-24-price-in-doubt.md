# What a friend sees when a price is in doubt

Lyra-schedule, 24 Dec 2026, Sydney. Goal B4. A design note for Lyra-comms to rule on: nothing here is built, and nothing here changes a screen. It follows [the cross-check design](2026-12-24-price-cross-check.md), whose first step (the nightly count) is merged and off.

**In one line:** a price is shown only when Lyra can say where it came from and whether it was checked. When it cannot, the reader sees words, not a number: never a silent wrong price, never a zero.

## The four states

| State | When | What the friend sees in place of the price | One tap down |
|---|---|---|---|
| Checked | Two sources gave a close for the same day and agree within the limit | The price | "Checked against a second source", with the date |
| One source | The second source was silent, covers another day, or does not cover this market | The price, with the words "One source, not checked" beside it | Which source, and the date of the price |
| In doubt | Both answered and they disagree past the limit | "Price in doubt" | "Two sources disagree on this price." The last close both agreed on, with its date. Neither of today's two figures |
| No price | No source answered | "No price right now" | The last checked close and its date, if there is one |

## The rules behind it

- **Never a zero.** A missing, zero or negative figure from a source is silence, not a price. It leads to "One source" or "No price", never to "$0.00" or "0%".
- **Never a guess.** No average of two sources, no choosing the likelier one, no old price shown as today's. An older price is always shown with its date.
- **A move needs two good closes.** A daily change is shown only when both closes behind it are shown as prices. Otherwise the change is left out, not shown as 0%.
- **Money sums say what they left out.** A portfolio total that includes a name in doubt says so beside the total ("excludes 1 holding with a price in doubt") and leaves that name out. It does not count it at zero and does not count it at a figure in doubt.
- **Scores and alerts.** A name in doubt is not scored that run, by the path that exists today; its last score keeps its date. No price alert fires on a price in doubt. Nothing is sent to anyone to say a price is in doubt: the operator is paged, the friend just sees the words.
- **Messages.** A read or briefing that would quote a price in doubt leaves the figure out and names the company without it.

## The ASX side, on what Lyra already reads

The ASX's own site feed is not used: its terms bar automated reading (found by Lyra-open-workers), and the question is with the founder. So the plan rests on the two ASX sources already in the code.

| Source | In the code today | What it can do for an ASX name |
|---|---|---|
| Yahoo | First source for every ASX price | The price, as now |
| EODHD free plan | Second, only when Yahoo is silent, the reader is signed in and `ENABLE_EODHD_ASX` is on. Off by default. 20 calls a day, closing prices only | Check up to 20 closes a day |

**Proposed use of the 20 calls:** spend them on ASX names friends hold, largest holding first, one close each per day. Those names can reach "Checked" or "In doubt". Turning `ENABLE_EODHD_ASX` on is the founder's decision and is not asked for here.

**What that leaves uncovered, said plainly:**
- **Every ASX name past the first 20 a day** is "One source, not checked" at best. That is all watched names that are not held, and held names once friends hold more than 20 between them.
- **With EODHD left off, every ASX name is "One source, not checked".** That is honest and it is the state today, with the label added.
- **ASX prices during the session** are never checked by anyone: EODHD's free plan gives closes only.
- **A wrong ASX price from Yahoo on an unchecked name is still shown**, now with "One source, not checked" beside it. The label tells the reader how far to trust it; it does not catch the error.
- **Hourly prices behind the score**, US and ASX alike, stay single-source. No free second supplier exists.

## For a ruling

1. The words: "Price in doubt" and "No price right now" in place of the design page's "Data unavailable" for both. Two phrases because the two cases call for different action from the reader.
2. Whether a portfolio total leaves a doubted name out (proposed) or the whole total is withheld.
3. Whether the ASX check spends its 20 calls on held names first (proposed).
4. The limit of 0.5% stays a proposal until a week of counts is in.
