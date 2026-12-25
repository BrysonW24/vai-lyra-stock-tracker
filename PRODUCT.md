# Product

How Lyra is meant to work, written as rules a new lane (a person or an AI agent) can act on.

It is here so the team and the model work the same way: our way, and not the way such a product is usually assumed to work.

Read this before any product decision. For screens read [DESIGN.md](DESIGN.md). Before touching sign-in, data access, secrets or workflows read [SECURITY.md](SECURITY.md).

A rule here is one line, then why.

## Our way, not the usual way

These are the places where Lyra deliberately differs from how an app like this is normally built. If your instinct says otherwise, the rule wins.

1. **No paywalls, plans, upgrade prompts or entitlement tiers.** Because Lyra is free for the owner's friends and is not sold.
2. **Opportunities with their evidence and their risk, not indicator scores.** Because a score alone tells a friend nothing they can act on.
3. **A row leads with the price and its move. The score shows when the row is opened.** Because every figure on a first view has to be useful.
4. **Lyra speaks first, with one concrete next step, its evidence and its risk.** Because a page that waits to be asked is not doing its job.
5. **A new idea is tried with pretend money before real money.** Because a rule that has not been tested costs real money to learn from.
6. **Pictures first, the deep dive one tap down, and no block of explaining text on a first view.** Because a friend wants to see their holdings, not read them.
7. **Drawing first, then the owner's yes, then the build.** Because a screen built before it is agreed gets built twice.
8. **One release at a cut, not one for each change.** Because each release holds every lane while its checks run.
9. **No page is removed or merged away.** Because every page is to be made real, not taken away.

## What Lyra is for

1. **The goal is to grow stock capital to a set amount.** The figure is the owner's own and is not written here. Because every choice is ranked by whether it helps find and test a real opportunity toward that goal, not by polish.
2. **Lyra finds opportunities and tests them.** It scans, shows what changed and why, and lets a reader check an idea against past signals, a rule test or a practice account before acting.
3. **Lyra shows evidence and risk. The person decides and places their own trades.** From [the product principles](docs/product/product-principles.md): research, not advice.
4. **No return is ever promised.** Because none can be, and a tested rule can still lose.
5. **Trading stays off.** Lyra never places an order. Held in code: the pre-trade engine refuses every live mode.
6. **A claim is only made once it is tested.** Nothing is called an opportunity until the test behind it is shown with it.

## Who it is for

1. **Lyra's owner, who uses it every day, and friends.** Not customers. Write for a friend, in plain words.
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

Checked by search on main, 25 December 2026. Search again before you repeat a line from here: this table goes out of date.

| On main | Drawn or asked for, not found on main |
| --- | --- |
| A goal on Home with progress toward it | A fair value estimate on a screen |
| Ones to watch and one "Next for you" card on Home | One shared list where lanes recommend the next improvements |
| Today's scan with price and move first | Scheduled research into what works in apps like this |
| Themes with eleven themes, Cybersecurity among them | Models that learn from their own results |
| A stock page that says what the company does and who runs it | |
| "Needs a look" on Portfolio | |
| A broker file import for CommSec, Stake and Interactive Brokers | |
| How past signals did, Test a rule, What-if tests, Practice account | |
| Ask, and "Ask about this" on a card | |
| Telegram reads and personal alerts | |
| Live trading, listed as switched off | |

## Where the longer thinking lives

These stay. This file points at them and replaces none of them.

- [The product principles](docs/product/product-principles.md): seven principles, each with what it forbids and where the code holds it.
- [The vision](docs/vision.md): the long clean-slate version of what Lyra could become.
- [The other product notes](docs/product/): beta readers, the phone experience, notifications and the trading-bot readiness plan.

## Where two sources disagree

Listed for the owner. No lane picks a side.

1. **Recommendations.** The product principles forbid buy, sell or hold recommendations and "you should" phrasing. Rule 4 at the top asks Lyra to speak first with a next step. This file keeps to both: a next step is to look, test or practise, never to buy or sell. The owner has not been asked whether that is the line.
2. **Made-up tickers.** Sample pictures and drawings use made-up companies. A later instruction to lanes reads "made-up tickers never". The kit owner's ruling is made-up companies only in the picture library and in tests. See [DESIGN.md](DESIGN.md).
3. **Text size and the bottom bar.** The product principles describe 9px micro-labels and a bottom bar that scrolls sideways. The design rules now set a 12px floor and no sideways scroll. See [DESIGN.md](DESIGN.md).

## How this file changes

1. **A rule is added or changed only on the owner's word.** The rules above stand as of 24 December 2026.
2. **A lane does not edit a rule.** It proposes the change in the [backlog](backlog/README.md), with the page, the place on the page and the change it recommends.
3. **A lane may correct a fact** in "What is live and what is not" after searching main, and says so in its pull request.
