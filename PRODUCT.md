# Product

How Lyra is meant to work, written as rules a new lane (a person or an AI agent) can act on.

The founder asked for this file on 24 Dec 2026 so the team and the model work the same way: "share team principles between team members and claude so that the model does things our way rather than the way it assume a product should work".

Read this before any product decision. For screens read [DESIGN.md](DESIGN.md). Before touching sign-in, data access, secrets or workflows read [SECURITY.md](SECURITY.md).

A rule here is one line, then why. Where the founder said it, his words and the date follow. A rule with no quote is a lane rule, and says so.

## Our way, not the usual way

These are the places where Lyra deliberately differs from how an app like this is normally built. If your instinct says otherwise, the rule wins.

1. **No paywalls, plans, upgrade prompts or entitlement tiers.** Because Lyra is free for the founder's friends and is not sold. Founder, 13 Dec 2026: "this app is free for my friends man - it's not a product for other people".
2. **Opportunities with their evidence and their risk, not indicator scores.** Because a score alone tells a friend nothing they can act on. Founder, 24 Dec 2026: "it's not just a place or an application that gives scores on MACD and RSI. The whole purpose is to provide genuine opportunities in the market that are ripe and ready for the picking".
3. **A row leads with the price and its move. The score shows when the row is opened.** Because every figure on a first view has to be useful. Founder, 24 Dec 2026: "I want to make sure every single data point is useful like the stock price or something and the movement not this random score thing, we can show that if it's clicked".
4. **Lyra speaks first, with one concrete next step, its evidence and its risk.** Because a page that waits to be asked is not doing its job. Founder, 24 Dec 2026: "the idea is super proactive, and super pragmatic".
5. **A new idea is tried with pretend money before real money.** Because a rule that has not been tested costs real money to learn from. Founder, 24 Dec 2026: "the paper bot simulation should be recommended for new things" and "people can trial things spending fake cash".
6. **Pictures first, the deep dive one tap down, and no block of explaining text on a first view.** Because he wants to see his holdings, not read them. Founder, 24 Dec 2026: "make it as visual as possible - moving away from heavy wording and numbering - let's make the experience highly visual as much as we can whilst still allowing those deep dive sections".
7. **Drawing first, then the founder's yes, then the build.** Because a screen built before it is agreed gets built twice. Founder, 13 Dec 2026: "get the mockups from the UX lanes before they build".
8. **One release at a cut, not one for each change.** Because each release holds every lane while its checks run. Founder, 21 Dec 2026: "line everything up for one deploy - stop wasting tokens on deployment and put it towards build with one final deploy".
9. **No page is removed or merged away.** Because he wants every page made real, not fewer pages. Founder, 13 Dec 2026: "No, I want to keep all of them, and I want to develop all of them."

## What Lyra is for

1. **The goal is to grow stock capital to a set amount.** The figure is the founder's own and is kept out of this public file. Because every choice is ranked by whether it helps find and test a real opportunity toward that goal, not by polish.
2. **Lyra finds opportunities and tests them.** It scans, shows what changed and why, and lets a reader check an idea against past signals, a rule test or a practice account before acting.
3. **Lyra shows evidence and risk. The person decides and places their own trades.** Lane rule, from [the product principles](docs/product/product-principles.md): research, not advice.
4. **No return is ever promised.** Lane rule. Because none can be, and a tested rule can still lose.
5. **Trading stays off.** Lyra never places an order. Lane rule, held in code: the pre-trade engine refuses every live mode.
6. **A claim is only made once it is tested.** Lane rule. Nothing is called an opportunity until the test behind it is shown with it.

## Who it is for

1. **The founder, who uses it every day, and his friends.** Not customers. Write for a friend, in plain words.
2. **A visitor with no account** can look around a sample and use Solo, which keeps their records in their own browser.
3. **A friend with an account** gets their own portfolio, watchlist and Telegram reads.

## The main surfaces

| Surface | What it is for |
| --- | --- |
| Home | Your names first, a goal, ones to watch and one next step. |
| Portfolio and Watchlist | What you own and what you follow. |
| A stock page | The price and its move, then why it is worth a look. |
| Explore | Most pages, in five groups: Your desk, Discover, Research, Practice and Learn. A few open from Settings or the foot of the menu. |
| Ask | A question about a stock or the scan, answered in plain words from Lyra's own figures. |
| Practice | How past signals did, Test a rule, What-if tests and a Practice account with no real money. |
| Telegram reads | Three short reads a day in Sydney time, and personal alerts. |
| Send feedback | A friend asks for a change from inside the app. |

## What is live and what is not

Checked by search on main at `b0b28e583`, 24 Dec 2026. Search again before you repeat a line from here: this table goes out of date.

| On main | Drawn or asked for, not found on main |
| --- | --- |
| A goal on Home with progress toward it | "Needs a look" on Portfolio |
| Ones to watch and one "Next for you" card on Home | The stock page that opens on five plain answers about the company |
| Today's scan with price and move first | A fair value estimate on a screen |
| Themes with eleven themes, Cybersecurity among them | One shared list where lanes recommend the next improvements |
| A broker file import for CommSec, Stake and Interactive Brokers | Scheduled research into what works in apps like this |
| How past signals did, Test a rule, What-if tests, Practice account | Models that learn from their own results |
| Ask, and "Ask about this" on a card | |
| Telegram reads and personal alerts | |
| Live trading, listed as switched off | |

## Where the longer thinking lives

These stay. This file points at them and replaces none of them.

- [The product principles](docs/product/product-principles.md): seven principles, each with what it forbids and where the code holds it.
- [The vision](docs/vision.md): the long clean-slate version of what Lyra could become.
- [The other product notes](docs/product/): beta readers, the phone experience, notifications and the trading-bot readiness plan.

## Where two sources disagree

Listed for the founder. No lane picks a side.

1. **Recommendations.** The product principles (11 June 2026) forbid buy, sell or hold recommendations and "you should" phrasing. The founder's words of 24 Dec 2026 ask for a proactive app that suggests a next step. The rule in this file keeps to both: a next step is to look, test or practise, never to buy or sell. He has not been asked whether that is the line he wants.
2. **Made-up tickers.** The lane rule for sample pictures and drawings is made-up companies. A later instruction to lanes reads "made-up tickers never". The kit owner's ruling of 24 Dec 2026 is made-up companies only in the picture library and in tests. No founder quote settles it.
3. **Text size and the bottom bar.** The product principles describe 9px micro-labels and a bottom bar that scrolls sideways. The design rules now set a 12px floor and no sideways scroll. See [DESIGN.md](DESIGN.md).

## How this file changes

1. **A rule is added or changed only on the founder's word,** with his quote and the date beside it.
2. **A lane does not edit a rule.** It proposes the change in the [backlog](backlog/README.md), with the page, the place on the page and the change it recommends.
3. **A lane may correct a fact** in "What is live and what is not" after searching main, and says so in its pull request.
