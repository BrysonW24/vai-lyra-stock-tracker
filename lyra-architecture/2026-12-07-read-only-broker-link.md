# Read-only broker link (board row 122) - design note

Status: design only. Nothing is built, and no account, key or trial was created. Written 7 December 2026 from published pages; anything not confirmed there is marked **unverified**.

## Recommendation

1. **Do not link CommSec yet.** Keep the CSV import for it.
2. **If a link is built, start with Interactive Brokers, read-only**, for a handful of pilot readers.
3. Spend nothing until at least a few pilot readers say they use Interactive Brokers and would connect it.

## The CommSec problem

SnapTrade lists CommSec as read-only, signed in with **login credentials**. CommSec's trading terms (effective 30 September 2026) say:

- clause 8b: the customer undertakes not to reveal any access code or password;
- clause 8c and 11f: the customer may bear unauthorised transactions if they do not keep those obligations;
- clause 12e: software, bots and AI models, and their providers, have no general right to use a CommSec platform on a customer's behalf, and a customer who permits one is liable for what follows.

So a reader who connects CommSec this way could be breaking their broker's terms and carrying the risk, however read-only the link is on our side. Whether CommSec has authorised SnapTrade is **unverified** - SnapTrade's pages say CommSec has no public API and say nothing about permission. Before Lyra offers this, SnapTrade should be asked in writing, and a lawyer should read the answer. This note is not legal advice.

## Interactive Brokers

- SnapTrade lists it as read-only, available once SnapTrade approves production access, signed in with "API credentials". What the reader actually enters, and how fresh the data is, are **unverified**.
- IBKR also has its own Flex Web Service: the account holder creates a report token in their account (it can live up to a year and can be limited by network address). It returns reports, not orders. Whether a third-party product may collect those tokens without IBKR's compliance approval is **unverified**; IBKR's third-party OAuth route does need that approval. (From search summaries: IBKR's documentation pages refused to be fetched.)

## What it costs (SnapTrade list price, US dollars)

| Item | Price |
|---|---|
| Build plan, testing, up to 5 connections | $0 |
| Launch plan platform fee | $100 a month |
| Each connected reader, daily data, read-only | $1 a month |
| Each connected reader, real-time (includes trading, which we do not want) | $2 a month |
| Manual refresh on the daily plan | $0.05 each |

At 10 readers that is about $110 a month; at 100, about $200, before manual refreshes. No minimum term is stated. Production needs an application and approval; what company details it asks for is not published.

Sources: [pricing](https://snaptrade.com/pricing), [billing](https://docs.snaptrade.com/docs/billing), [broker access](https://docs.snaptrade.com/docs/broker-access-guide), [CommSec](https://snaptrade.com/brokerage-integrations/commsec-api), [Interactive Brokers](https://snaptrade.com/brokerage-integrations/ibkr-api), [security](https://snaptrade.com/security), [CommSec trading terms](https://www.commsec.com.au/content/dam/EN/PDFs/Terms-and-Conditions/sharetradingtermsandconditions.pdf).

## What Lyra would store

| Stored | Where | Note |
|---|---|---|
| A random id for the reader at SnapTrade (never the email or account id) | server | |
| That reader's SnapTrade secret | server, encrypted, never sent to a browser | |
| Connection id, broker name, when last read | server, owner-only | |
| Symbol, quantity, average price, currency | the holdings table, marked as from the broker | |

Never stored: the broker password or codes (they are typed into SnapTrade's page), order ability, cash movements, account numbers. Transactions are not read in the first build.

Any new table goes into `PERSON_TABLES` so export and delete reach it, and account delete must also remove the reader at SnapTrade. SnapTrade documents deleting a connection; deleting a whole user is **unverified**. Where SnapTrade keeps data, and for how long, is not published. It states SOC 2 Type II.

## What the reader agrees to, in plain words

> Lyra reads what you hold at your broker, once a day. It cannot place orders or move money. You sign in on SnapTrade's page, not ours; SnapTrade keeps the connection and can see what it reads. Check that your broker's terms allow this. You can disconnect at any time, which deletes the connection; holdings already copied stay until you delete them.

Consent is a tick the reader makes, recorded with the date and this wording.

## Smallest first build

1. A "Connect Interactive Brokers (read only)" button in the portfolio, behind a server setting that is off.
2. One server route to register the reader and open SnapTrade's connection page with the connection type set to `read`.
3. A once-a-day read of positions into holdings, showing "from your broker, read <date>". A name you typed by hand is never overwritten silently.
4. Disconnect, wired into account delete.

Not in it: CommSec, transactions, real-time data, trading.

## To settle before building

- SnapTrade's written answer on CommSec permission, on where data is kept, and on deleting a user.
- What an Interactive Brokers customer is asked to enter.
- Whether the direct IBKR report token (no platform fee) is permitted for a third party.
- The founder's yes to the monthly fee and to a new processor of reader data, and a privacy-page update.
