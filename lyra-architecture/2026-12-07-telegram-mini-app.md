# Lyra forms inside Telegram (Mini App): what it needs (row 129)

7 December 2026. Design note only; nothing here is built. From reading the code on main; Telegram's
side is from its published Mini App rules and has not been tried.

## The goal

From a Telegram update, a button opens Lyra inside Telegram to edit holdings, import a file or set a
goal, with no separate sign-in.

## Sign-in

Telegram hands the page `initData`, signed with the bot token.

1. The page posts `initData` to a new route, `POST /api/auth/telegram`.
2. The server recomputes the signature (HMAC-SHA256, key = HMAC-SHA256 of the bot token with
   "WebAppData"), compares in constant time, and rejects anything older than a few minutes.
3. The Telegram user id is matched to a **verified** `notification_channels` row of type telegram
   (the id of a private chat equals the user id). Pairing already proves that link
   (`src/lib/notifications/telegram-pairing.ts`). No match: show "Connect Telegram" instead.
4. The server issues a session for that account (service role, one-time link exchanged server side).

**This makes control of the Telegram account enough to read and change the Lyra account.** Today it
only receives messages. That is the founder's decision. Recommended default: allow it for viewing and
editing holdings, watchlist and goal; keep account deletion, export and keys behind the PIN; and let
"disconnect Telegram" end the sessions it created.

Also needed: a rate limit on the route, an audit row per Telegram sign-in, and a test for a forged,
an expired and an unpaired `initData`. A chat id shared by two accounts must be refused.

## Pages

| Page | At 375 today | Before it goes in Telegram |
|---|---|---|
| `/watchlist` | No sideways scroll; add form first once #73 lands | Ready |
| `/portfolio` (add holding) | No sideways scroll; shorter form once #73 lands | Put holdings first, tiles after (rows 126, 127 own this screen) |
| `/plan` (goal) | No sideways scroll | Ready |
| Import a file | In #57, not on main | Check the file picker inside Telegram |
| `/updates`, `/tickers/SYM` | No sideways scroll | Ready |

Inside Telegram the shell should hide Lyra's header search, bottom bar and install prompts (Telegram
has its own), and use Telegram's back button.

## Changes outside this lane

- Buttons of type `web_app` under messages, and a menu button: `src/lib/circle/`, `src/lib/messaging/`
  (being changed in #23, #38, #52, #61).
- Telegram Web shows Mini Apps in a frame, and `next.config.js` sends `X-Frame-Options: SAMEORIGIN`.
  The phone and desktop Telegram apps are not affected. Leave the header as it is unless Telegram Web
  matters.
- The bot needs the Mini App's address set with BotFather (the founder).

## Order

1. Founder decides the sign-in question. 2. Sign-in route with its tests, as its own pull request.
3. Telegram-aware shell. 4. Messaging adds the buttons.
