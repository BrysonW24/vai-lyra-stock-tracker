# Messaging detail: WhatsApp, the scheduler, the request store

Companion to [the design](2026-12-07-messaging-and-preferences.md). 7 December 2026. Proposed.

## WhatsApp (not to be built without a yes)

Lyra has the send code (`src/lib/notifications/whatsapp.ts`), a webhook route and four alert templates.
No token is set, so nothing leaves.

**What you would do** (confirm each in Meta's own screens; they change):

1. A Meta business portfolio for Vivacity Digital and **business verification** (business name and ABN
   registration, address, phone, website). Until verified, 250 business-started chats in 24 hours.
2. A WhatsApp Business account, a phone number not already used by the WhatsApp app, and an approved
   display name.
3. An app with the WhatsApp product, then these on Vercel (never in chat or the repo):
   `WHATSAPP_ACCESS_TOKEN` (a permanent system-user token), `WHATSAPP_PHONE_NUMBER_ID`,
   `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`.
4. Submit two templates:
   - `lyra_update_ready`: "Your Lyra {{1}} update for {{2}} is ready. Reply SHOW to read it. Research,
     not advice. Reply STOP to end."
   - `lyra_weekly_question`: "One question so your Lyra updates fit better. Reply YES to see it, or STOP
     to end."

Meta decides each template's category. A recurring market update may be classed as marketing, which
costs more. Third-party rate cards put Australia near US$0.07-0.08 per marketing message and
US$0.01-0.04 per utility message, and disagree with each other: check Meta's rate card.

| Inside 24 hours of their last message | Outside it |
| --- | --- |
| any text, up to 3 reply buttons or a 10-row list, so the sign-up chat works (with more taps than Telegram: no multi-tick buttons) | only an approved template |

So a daily update on WhatsApp is a template, then the content when they reply. Fun facts would only go
inside an open window.

**Risk to check before spending anything:** since January 2026 Meta bars general-purpose AI assistants
on the business platform. Lyra's updates and button sign-up are not that. The circle's "ask me anything"
chat could be read as one, so I would leave open chat off WhatsApp.

Sources: [Meta messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits),
[the AI provider terms, reported](https://respond.io/blog/whatsapp-general-purpose-chatbots-ban),
[a third-party rate card](https://whautomate.com/whatsapp-business-api-pricing).

## The scheduler

- One workflow fires at :07 and :37 and calls one signed route. It carries no personal data.
- For each person the app asks: is a slot due (their zone, their day, at or after their time, outside
  quiet hours), is its content published, and has it not been sent? A claim is taken before sending and
  given back if the send fails, as the circle does now.
- A slot that could not go within 3 hours of its time is dropped and counted as missed, not sent stale.
- The existing writer jobs keep their own times; only sending moves to the scheduler. The circle's
  current job is retired when the scheduler has covered it for a week.
- Worker-sent paid messages (switched off today) keep their fixed times until they are moved over.

## The request and feedback store

Table `trader_requests` (migration 062, with the preference tables; written at build, applied by you):
`id`, `reader_ref` (a hash of the channel and chat or account id), `channel`, `kind` (ticker,
coverage_tier, bug, idea, praise, other), `symbols`, `tier`, `note` (at most 1,000 characters, as typed),
`source_message_id` (unique with `reader_ref`, so a Telegram retry saves once), `created_at`. Service
role only.

Kept: what the person sent and that hash. Circle members' first names stay with their feedback as today.
`/leave` forgets the member; notes already sent stay with the owners, and PRIVACY.md will say both.
Ranking counts distinct `reader_ref`, so one person asking ten times is one vote.
