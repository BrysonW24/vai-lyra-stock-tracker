import type { Metadata } from 'next';
import { LegalFrame, LegalSection } from '@/components/legal/LegalFrame';
import { BRAND_NAME } from '@/lib/brand';
import { POLICY } from './policy-date';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: `How ${BRAND_NAME} collects, uses, and protects your data.`,
};


export default function PrivacyPage() {
  return (
    <LegalFrame
      title="Privacy Policy"
      updated={POLICY.updated}
      current="/privacy"
      intro={
        <p>
          {BRAND_NAME} is research software for tracking stock momentum. It is not a broker, does not hold funds, and never places trades. This policy explains what we collect, why, and the control you have over it.
        </p>
      }
    >
      <LegalSection title="What we collect">
        <p>Account details you provide at sign-up: email address and display name.</p>
        <p>Preferences you set: profile/onboarding answers, base currency, dashboard settings, and any optional community membership flag.</p>
        <p>Company sizes you tick at setup and your ticks at the one-time check-in (both optional), to shape what Lyra tells you about. Kept with your account and in your data export; without an account, only in your browser.</p>
        <p>Data you enter: your portfolio holdings and watchlist items, including the date you set a price level on one, and, if you write them, your plan for a holding (reason, price level, review date) and your reason for a trade. Those notes are kept in your account where that is switched on, and otherwise only on your device. Other users cannot read them. The people who run Lyra can read the ones kept in your account, to run the service.</p>
        <p>Pretend trades, if you make one: the share, how many, the price, the fee, the time, your stop and target, your reason if you type one, which screen you came from, what Lyra&apos;s reading of the share was, and how it did in the weeks after. They are kept in your account until you delete it, and they are in your data export. Other users cannot see them; the people who run Lyra can, to run the service. Lyra does not send them to an AI model.</p>
        <p>In Solo your book is saved in your browser, not on our server. Setup, the add-holding and watch rule forms, the broker file import and adding a suggested name to your watchlist save there; your entries are not sent to our server to be saved. A ticker you add is sent to look up its price. Without an account, Lyra does not send its own events for your setup steps or for the tickers and themes you open. The usage analytics under What we collect still run. In Solo, the last 30 tickers you opened or searched are also kept in this browser for up to 90 days; you can switch that off or delete it under Account. The Daily brief is a Home widget. It is off unless you add it, or you had arranged the old Full view and left it showing. While it is on Home, it also sends our server a summary of your book when it opens: your gain or loss in percent, names from your holdings and watchlist, and how far a watched name is from your target. With your own AI key it goes on to that model; the free model gets it only if you ask for the brief with Include my portfolio switched on. The chat sends your book to our server and on to the AI model that answers; with the free model it does so only when you switch on Include my portfolio. Confirming a holding, a watchlist name or a trade the chat offers to save keeps it on this device, without sending the entry again. Your trade log is saved there too. A trade you log in the chat is sent to our server, where code tries to read it. If the code can read it, the trade goes to an AI model only if you use your own key or turn on Include my portfolio. Anything else you type in the chat, including a trade the code cannot read, is a message to the AI. To price your book and show dividends and splits, your browser sends our server the tickers you hold, up to 30 per request, with no name, account, quantity, price or date. Opening a signal, or a trade in your journal, sends that one ticker the same way. Our server does not save these requests to a database or tie them to you; it asks Yahoo Finance for the same tickers, keeps each ticker&apos;s price for up to 6 hours so the next request is quicker, and counts requests by network address for a short time to limit abuse. Our hosting provider keeps request logs that record the address and time. Opening a ticker&apos;s own page, in Solo too, sends that ticker to our server as part of the page address, which server logs can record.</p>
        <p>Things you ask Lyra to remember, if you use it: short notes only you can add and forget. Lyra stops reading each one after a year. Other users cannot see them; the people who run Lyra can, to run the service. They are in your data export.</p>
        <p>
          Delivery destination, only if you set up alerts: a Telegram chat ID, a WhatsApp number or a Slack webhook address.
          <br />
          This is where alerts are sent.
          <br />
          If you add Slack, Lyra sends your alerts to the Slack channel you chose.
          <br />
          An alert can name a share you hold or watch, a price level you set, your gain or loss in percent, and when you will have held a share for 12 months.
          <br />
          It can greet you by your first name.
          <br />
          Slack and the people in that channel can read it.
          <br />
          Taking Slack off, or changing the address, stops messages to the old one.
          <br />
          Each address you saved stays in your account until you delete the account.
          <br />
          Other users of Lyra cannot see your destination; the people who run Lyra can, to run the service.
        </p>
        <p>
          The morning and evening read on Telegram.
          <br />
          If you connect Telegram and the morning and evening read is being sent, Lyra sends it at your message times: the markets, then the names you hold and watch with their moves.
          <br />
          The note at the top may be written for you: the tickers you hold, with their moves, are then sent to the same free AI service that answers chat (Groq or Cloudflare), never your name.
          <br />
          A copy is kept in your message history, and Lyra records whether the read is on and when you were told about it.
          <br />
          Turn it off with the button under any read, or under Settings &gt; Notifications.
        </p>
        <p>Usage analytics (via Vercel Web Analytics and Speed Insights): the kind of page that was opened, such as a stock&apos;s page but not which stock, how long you stayed on it and how fast it loaded, and each time Ask or Explore is opened from the menu. Counts never carry a share&apos;s name, a page&apos;s full address, or what a button or row says. Vercel also gets the address of the site you came from and what every web request carries, such as your browser type and network address. Vercel also runs Lyra&apos;s website, so it receives the address of each page you ask for, which can name a share. No cookies, no account details and no profile of you are attached. This runs with or without an account.</p>
        <p>
          Charts from TradingView.
          <br />
          When you open a chart with indicators, or open a holding in Your holdings in depth on Home, your own browser loads the chart from TradingView.
          <br />
          TradingView gets the share on the chart, the chart settings and the address of the Lyra page you are on, which can name a share.
          <br />
          It also gets what every web request carries, such as your browser type and network address.
          <br />
          Lyra does not send it your name, your email address or how much you hold.
          <br />
          TradingView may keep its own records of this, under its own privacy policy.
        </p>
        <p>
          Weather from Open-Meteo, only if you add the Date and weather card to Home.
          <br />
          Your own browser sends Open-Meteo the city in your device&apos;s time zone setting, such as Sydney, and then that city&apos;s map position.
          <br />
          It also gets what every web request carries, such as your browser type and network address.
          <br />
          Lyra does not ask for your location, and sends nothing else about you.
        </p>
        <p>Error reports (via Sentry): when something breaks, and for about one page load in ten, Lyra sends what went wrong or how fast it was, where in the code, the kind of page and request, and your browser type, so the people who run Lyra can find it and fix it. They hold no record of what you pressed or typed and no full page address, and Sentry is told not to keep your network address. An error&apos;s own message is sent as the code wrote it.</p>
        <p>With an account, Lyra keeps the pages you open, your searches and your chat messages, to make suggestions. It stays in Lyra and is not sent to any analytics or tracking service; so that Lyra can follow on from an earlier chat, your recent chat messages can go to the AI model that answers your next question. You can switch it off under Account, Data and privacy, which stops new keeping at once, and you can export it or delete it there. Tickers you open and search are kept as symbols, the newest 100 for up to 90 days. Chat messages are kept up to the newest 200, and after 90 days only the newest 8. Other users cannot read any of it; the people who run Lyra can, to run the service.</p>
        <p>Feedback you post to GitHub, if you choose to. Where that is switched on, the feedback box, or Ask when you ask it to send feedback, shows you the exact title, words and labels before anything is sent. Before it shows them, Lyra takes out links, email addresses, money amounts and the tickers you hold or watch, and marks where each one was. It cannot catch everything, such as a company written by its name, so read the post before you post it. To find those tickers the box reads the names you hold and watch; that list goes only to your own browser and is not kept or posted. They become a public issue in Lyra&apos;s code repository on GitHub, where anyone can read them. Nothing else about you is posted. Lyra keeps a list of the issues you posted so you can find them again: on your account if you are signed in, otherwise on this device. You can remove any of them from that list, and deleting your account deletes all of it. The issue itself stays on GitHub; email us to have it removed.</p>
        <p>When you save a broker file in an account, Lyra keeps the sales in it of the names you tick, where the file also shows the purchase. For each it keeps the share, its currency, how many, the days you bought and sold, what you paid, the price of one share when you sold, what you received after brokerage, and your broker&apos;s trade number if the file has one. Other users cannot read them; the people who run Lyra can, to run the service. Portfolio lists them under Shares you sold, where you can remove one, or everything one import added. A removed sale is marked as removed and no longer shown. The record of it, like the rest, is kept until you delete your account, and it is in your data export. A saved sale can be removed but not changed.</p>
        <p>When you open the link in an alert, Lyra notes that you did: which alert, which channel and what kind of alert it was, once per alert, filed under your account. It is used to see which alerts are useful. It holds no words from the alert. Other users cannot read it; the people who run Lyra can, to run the service. It is kept until you delete your account, and it is in your data export.</p>
        <p>To see whether messages are working, Lyra counts how many were sent, failed, rated, paused or stopped, and how many were followed within a day by a trade logged in Lyra, by day, kind of message and channel. It also counts taps on Why?, taps on mute, and the reason picked after rating a message, never which share or who tapped. Each count has room for a company size and for which model and prompt wrote the message; today every count is filed as all sizes and as written by code. So that one message is not counted twice when a trade follows it, a marker with that delivery&apos;s reference number is kept for two days. The counts hold no name, address, chat id or words, and are deleted after 120 days.</p>
        <p>Where it is switched on, Lyra also keeps a log in your account of the messages a channel accepted for you: when, what kind, which channel, which rule or schedule sent it and why in a few words, which can name a share you hold or watch. It never holds the message itself. Other users cannot read it; the people who run Lyra can, to run the service. It is kept until you delete your account.</p>
        <p>
          Linked record.
          <br />
          Lyra&apos;s database keeps one record for each person, which can join the ways of reaching them: an account, a Telegram chat and an email address.
          <br />
          They are joined only on proof, such as a chat connected with the app&apos;s own link or a confirmed sign-in address; something merely typed in is not enough.
          <br />
          Every account has a record, and so does each active briefing subscriber, with or without an account.
          <br />
          Accounts that existed when this was added also had their confirmed sign-in address put on their record.
          <br />
          A briefing you sign up for is filed under your account&apos;s record if its address or chat is already on that record.
          <br />
          A further switch, off today, is what would add a chat you connect in the app, an address confirmed at a later sign-in and a circle member&apos;s chat when they join.
          <br />
          A circle member saved to the database (see the circle section) gets a record without it.
          <br />
          The record holds reference numbers, the chat id or email address, and when each was added. It does not hold your holdings, watchlist, preferences or messages. Other users cannot read it; the people who run Lyra can, to run the service. Deleting your account deletes the record joined to it, including a briefing subscription filed under it. A record not joined to an account is removed, with the chat id or email address on it, when its briefing subscription ends by the unsubscribe link or STOP, except that it can be kept while that chat is still a circle member; /leave removes a circle chat&apos;s record when nothing else is attached to it. The subscription itself stays, marked as ended. Replying STOP in a chat also takes that chat off your account&apos;s record. The data download includes the record joined to your account, and one not joined to any account that holds your confirmed sign-in address; deleting your account removes that one too. A record holding only a Telegram chat id and joined to no account is not in the download.
        </p>
      </LegalSection>

      <LegalSection title="What we do not collect">
        <p>We do not collect bank, brokerage, or payment credentials. We do not access your trading accounts. We do not sell your data or use it for advertising.</p>
      </LegalSection>

      <LegalSection title="How your data is stored and protected">
        <p>Your private data is stored in a Postgres database (Supabase) protected by Row Level Security, which means each row is scoped to your account - other users cannot read or write your portfolio, watchlist, alerts, or settings.</p>
        <p>Server-side secrets (bot tokens, service keys) are never exposed to the browser. Market data (candles, indicators, signals) is shared, anonymous, and not linked to any user.</p>
      </LegalSection>

      <LegalSection title="How we use it">
        <p>To provide the service: personalise signals to what you own and watch, generate your daily brief, and deliver the alerts you opt into.</p>
        <p>When you use AI assistance, Lyra sends only the grounded dashboard/profile context needed for that response to the selected AI provider. Beta AI may use a server-side hosted OpenAI key, and any optional bring-your-own key stays browser-local.</p>
        <p>Free answers are written by an open-source model hosted by Cloudflare or Groq. Your question and the conversation so far are sent to whichever of them answers, together with what Lyra uses to ground the answer and a one-line tone instruction based on the experience level and risk comfort you entered.</p>
        <p>Without an account, that is the market scan only. Your holdings, watchlist, cash and goal settings stay on your device unless you switch on &quot;Include my portfolio&quot; in the chat (switching it off again starts a new conversation, so earlier answers about your book are no longer sent); while it is on, each question carries your holdings with their quantities and average prices, your watchlist and its targets, and the cash, monthly contribution, position limit and goal you entered. With an account, each question carries your holdings and their profit or loss, your watchlist, your cash, goal, horizon and risk settings and, if you have chat memory switched on, your recent earlier questions and answers.</p>
        <p>Tapping &quot;Explain this setup&quot; sends that ticker&apos;s figures and nothing about you; tapping &quot;Write this brief in plain English&quot; sends the lines of the brief as shown - without an account, only its market lines unless &quot;Include my portfolio&quot; is on. Cloudflare states that it neither trains on nor keeps this content; Groq states that it does not train on it and may keep request logs for up to 30 days. Neither is sent your name or email address. If the hosted model is the one that normally answers you and it cannot - its daily budget is spent, or its provider is unavailable - the free model answers that question instead, on the terms above, and the reply says so. If you would rather they saw nothing, add your own model key in AI settings and your requests go only to the provider you chose.</p>
      </LegalSection>

      <LegalSection title="Lyra on Telegram (the invite-only circle)">
        <p>If someone invites you to Lyra&apos;s circle on Telegram, Lyra keeps your Telegram first name, the topics and company sizes you follow, the tickers you add, the names you mute, which reads you chose and, until you finish signing up, which step you are on, what you tick at the one-time check-in (once it is switched on), which &quot;take a look&quot; notes you were sent (for 14 days, once those are switched on), and what you ask it to cover with /tickers (until you send /leave), the last 12 messages of your private chat so it can follow a conversation (each used for 7 days at most, and wiped by /forget), your 👍/👎 on each read (for 90 days), and, only if noticing is switched on, which tickers you ask about (for 14 days), so one you ask about often can show in your reads for 30 days - /me shows that, clears it or switches it off. It sits in Lyra&apos;s server-side store. Today that store is the only place. The database can be switched on in two steps. In the first, your member record (first name, role, join date, topics, company sizes, tickers you add and mute, read choices, and whether reads are paused and by whom) is also copied to the database and is still read from the server-side store. In the second, it is also read from the database. In both, your chat, your /tickers requests, your thumbs and your feedback notes are not copied, and the linked record described above is made for your chat. /leave deletes your record, including any copy in the database, your chat, your /tickers requests and your 👍/👎. The note at the top of a scheduled read may be written for you: the topics you follow and the tickers you hold, with their moves, are then sent to the same free AI service that answers chat (Groq or Cloudflare), never your name.</p>
        <p>Other members never see your chat, your tickers or your feedback. The people who run the circle see the names of the people in it, how many 👍 and 👎 each read got (never who gave them), how many people asked for each ticker or company size with /tickers (never who), and the feedback you send in your own words: what you send with /feedback, /bug, /idea or /praise, and a reason you tap under a read (a reason reaches them with your first name). A reply to a read is a question for Lyra, and other members never see the answer. The question and the answer are kept with the last 12 messages of your chat and used for 7 days at most; Lyra deletes them 7 days after your last message, and /forget wipes them now. The people who run Lyra can read them, to run the service. Feedback notes stay with them after you leave. No model ever writes or chooses feedback for you, and nothing else you write is shown to anyone.</p>
        <p>Your question, the earlier turns of your chat and the market figures it needs - including the tickers you added, but not your name - are sent to the free open-source model that writes the answer, hosted by Groq or Cloudflare, on the terms above. Questions are only ever answered in your private chat, never in a group.</p>
      </LegalSection>

      <LegalSection title="Your rights">
        <p>You can access and correct your information at any time in the app, except that a sale saved from a broker file can be removed but not changed. You can delete your account, which cascades to remove your associated data (portfolio, watchlist, alerts, settings, and analytics references).</p>
        <p>The download and the deletion cover your account, and briefing subscriptions made while signed in or under your confirmed email address. What is held under a Telegram chat (the invite-only circle, and briefings signed up for on Telegram without signing in) is covered only for a private chat connected with the Connect Telegram button in the app: Lyra keeps a record that the chat opened your link, until you send STOP there or delete your account. After STOP the chat is no longer covered: its circle record stays until you send /leave there. Deleting your account also deletes what is filed under your linked record, including for a chat joined to it. STOP in that chat takes it off your record. For any other chat, including one where you sent STOP, /leave there deletes your circle record (feedback notes you sent stay) and STOP ends the briefings, after which /forget there deletes the ended sign-up, with any ratings and written replies filed under it.</p>
        <p>{BRAND_NAME} operates with regard to the Australian Privacy Principles. You may request access to, correction of, or deletion of your data.</p>
      </LegalSection>

      <LegalSection title="Changes & contact">
        <p>We may update this policy as the product evolves; material changes will be reflected on this page. Questions about your data can be raised through the app.</p>
      </LegalSection>

      <p className="border-t border-line pt-4 text-xs text-ink-3">
        {BRAND_NAME} provides information and analysis only. Nothing here is financial advice.
      </p>
    </LegalFrame>
  );
}
