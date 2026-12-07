# WhatsApp: what going live needs

Prepared 2026-12-07 (board row 52) from published pages only. No account, key or trial was created and nothing was sent.
"Unverified" means it was not read on a Meta or WhatsApp page.

## What already exists

| Piece | Where |
|---|---|
| Sender: demo-logs without a token, signs with the app secret, never throws | `src/lib/notifications/whatsapp.ts` |
| Template bodies and builders, event to template mapping | `src/lib/notifications/whatsapp-templates.ts` |
| Signed webhook with a closed command grammar (parses and logs only) | `src/app/api/webhooks/whatsapp/route.ts` |
| Saving a number as a channel, quiet hours, mutes, dedupe, retries | `src/app/api/notifications/route.ts`, `dispatch.ts`, `router.ts` |

## What is missing before one reader can use it

1. **Connecting a number cannot work as built.** The check message is free text, and WhatsApp only lets a business start a conversation with an approved template. Either send a confirmation template, or have the reader message Lyra first (which also records their opt-in).
2. **No record of opt-in.** The policy requires the reader's number and their permission, kept per kind of message as best practice.
3. **No stop word.** The webhook knows MUTE but not STOP, and it changes nothing yet.
4. **Links are relative.** An event link such as `/watchlist` needs the app's address in front before it is any use in WhatsApp.
5. **Some messages still go as free text** (AI briefing, monthly, quarterly and yearly reviews, macro events, tax anniversaries, paper-trade notices). Meta would refuse them unless the reader wrote in the last 24 hours.
6. **The daily read, morning guide and circle reads are Telegram only.** They do not pass through the router, so WhatsApp needs its own send step for each.
7. Replies to a "your summary is ready" template are not answered with the summary yet.
8. `.env` values: access token, phone number id, business account id, app secret, verify token. API version defaults to v27.0, the latest listed by Meta.

## Templates to submit

Meta states review can take up to 24 hours. The category is Meta's call.

| Scheduled message | Template | Ready? |
|---|---|---|
| Daily digest, weekly report | `lyra_summary_ready` | Wired |
| AI briefing, reviews, daily read, morning guide, circle reads | `lyra_summary_ready` | Template ready, not wired (items 5 and 6) |
| Price move, reader's own level | `lyra_price_note` | Wired |
| Signal alert | `lyra_signal_alert` | Wired |
| Portfolio risk | `lyra_portfolio_risk` | Wired |
| Paper order approval | `lyra_order_approval_required` | Defined, not wired |

Meta wants an example value for every slot at submission. Limits read: body 1024 characters; names in lowercase letters, digits and underscores.
Rules about slots at the start or end of a body were not found on the pages read (unverified); every body here starts and ends with words anyway.

**Expect marketing, not utility.** Meta's utility class is for messages tied to something the person asked for or bought, with nothing promotional;
templates that are mixed or unclear are classed as marketing. A market summary or price alert matches none of its utility examples (our reading, not Meta's).

**Policy risk.** The messaging policy (updated 23 September 2026) lists prohibited goods including real or virtual currency and some lending.
Share research and price alerts are not named. Whether Meta would treat them as restricted is unverified - ask before building further.

## Business verification

- An unverified business portfolio is limited to 250 templates; verified, with an approved display name, up to 6,000.
- Daily sending limits without verification: unverified (page not read).
- Accepted documents and review time: unverified from Meta. Third-party guides say a business registration or government tax document plus proof of address, and 1 to 10 business days. Whether an ABN record is accepted for a sole trader is unverified.
- Steps: create a Meta business portfolio, add a WhatsApp account and a phone number not already used in a WhatsApp app, start verification in the Security Centre, submit the display name, then the templates.
- The billing currency is chosen when the account is created and cannot be changed. AUD is offered.

## Cost

Australia is in Meta's "Rest of Asia Pacific" rate card, charged per delivered message. The current card took effect 1 October 2026; a new AUD card is posted for 1 January 2027.
**The AUD figures below are from resellers' pages, not read from Meta's card, so treat them as unverified:** marketing about A$0.11, utility about A$0.015.

At two summaries a day, one reader is about 60 messages a month: about A$6.60 as marketing, about A$0.90 as utility, before price alerts.
Replies inside the 24 hours after a reader writes are free up to 1,000 a month per number; utility replies in that window are free.

## Sources

- https://developers.facebook.com/docs/whatsapp/pricing
- https://whatsappbusiness.com/products/platform-pricing/
- https://developers.facebook.com/docs/whatsapp/business-management-api/message-templates
- https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/components
- https://developers.facebook.com/docs/whatsapp/updates-to-pricing/new-template-guidelines
- https://whatsappbusiness.com/policy/
- https://developers.facebook.com/docs/graph-api/guides/versioning
