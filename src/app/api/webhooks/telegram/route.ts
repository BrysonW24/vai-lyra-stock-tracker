/**
 * Telegram webhook - the ONLY inbound entry point for Telegram updates. [Part 8]
 *
 * Security model:
 * 1. Every request must carry X-Telegram-Bot-Api-Secret-Token exactly matching
 *    TELEGRAM_WEBHOOK_SECRET (constant-time compare). Missing secret config or a
 *    mismatch -> 401. This is the authenticity gate Telegram provides for webhooks.
 * 2. The payload is Zod-validated. Unknown shapes are logged and answered 200 so
 *    Telegram does not retry-storm us, but nothing downstream runs.
 * 3. ALL inbound text is untrusted user input. It is parsed into the closed
 *    InboundCommand enum (src/lib/notifications/types.ts) and never forwarded to an
 *    LLM as instructions. There is no free-form path: /approve and /reject require an
 *    exact pending order intent match, and none can exist because live execution is
 *    not implemented (src/lib/trading/risk-engine.ts fails closed on live modes).
 * 4. Per-chat token-bucket rate limit. In-memory, so on serverless this is
 *    best-effort per instance - production should move it to a shared store.
 *
 * What a chat can do here (v0.134.0):
 * - `/start s<token>`  the /subscribe deep link: this chat becomes the briefing subscriber the
 *                      token names (src/lib/subscribe-store.ts). Telegram delivering the update
 *                      from this chat IS the proof the chat is theirs.
 * - `/start p<code>`   the Settings > Notifications "Connect Telegram" link: this chat becomes the
 *                      account's verified alert channel (src/lib/notifications/telegram-pairing.ts).
 * - `/stop` or STOP    ends the chat's briefing subscription and retires a paired alert channel.
 * The /start argument is a bounded token looked up by exact match or hash - it is never logged
 * and never interpreted. Without a database (demo) every one of these answers honestly that
 * nothing was stored.
 *
 * Feedback (v0.137.0): every message the workers send ends with 👍 Useful / 👎 Not for me. A tap
 * arrives as a callback_query; its data is parsed against a closed grammar
 * (src/lib/feedback/telegram-feedback.ts), recorded against the generation it names
 * (content_feedback, migration 060 - src/lib/feedback/store.ts), and the buttons move on to six
 * reasons and then a "noted" button. A plain-text reply to a Lyra message that still carries those
 * buttons is kept as a note on the same generation. A command, including a replied STOP, is always
 * a command. setWebhook must allow "callback_query" as well as "message" (npm run telegram:webhook).
 *
 * The circle (v0.144.0): a small invite-only group of friends - see src/lib/circle/handle.ts. Every
 * update is offered to the circle first. Someone who opened the invite link (`/start c<code>`) is a
 * member, and in a PRIVATE chat a member's free text is a question for Lyra: it is still untrusted
 * data - screened for injection, answered only from facts code computed, by the free pool of
 * open-weight models, and checked by guardProse before it is sent (src/lib/circle/converse.ts). It is
 * never an instruction, and nothing it says can place an order or change a setting. The answer is
 * written after this route has returned 200 (next/server after()), so a slow model never makes
 * Telegram retry. Anyone who is not a member gets exactly the closed command set above - and so does
 * a member for everything this route owns: a subscribe or pairing link, a reply to a briefing's or an
 * alert's buttons, and the commands the circle does not know. A member's STOP pauses the circle's
 * reads and then runs this route's stop as well, in one reply.
 *
 * The route always returns 200 fast after the auth gate, replying via the server-only
 * sender in src/lib/notifications/telegram.ts when TELEGRAM_BOT_TOKEN is configured.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { after, NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { circleConfigFromEnv, handleCircleMessage, handleCircleTap, type CircleIo, type ReplyTarget } from '@/lib/circle/handle';
import { CircleStore } from '@/lib/circle/store';
import { parseMessage, type ParsedMessage } from '@/lib/notifications/telegram-commands';
import { answerCallbackQuery, editMessageReplyMarkup, sendChatAction, sendTelegramMessage, setChatCommands } from '@/lib/notifications/telegram';
import { accountAnswer, UNREAD_ACCOUNT } from '@/lib/notifications/telegram-account-replies';
import { issuesOn } from '@/lib/feedback';
import { personalForChat } from '@/lib/ideas/personal';
import { IDEA_HOW, IDEA_PREFIX, ideaTap, ideaWords, previewIdea } from '@/lib/ideas/telegram';
import { menuFor } from '@/lib/notifications/telegram-menu';
import { parseActionData, runAction } from '@/lib/notifications/telegram-actions';
import { recordRated, recordStopped } from '@/lib/messaging/log';
import { record as recordInLedger, typeForGenerator, METRICS, type Metric } from '@/lib/messaging/ledger';
import { readerForChat, recordFeedback, type FeedbackOutcome } from '@/lib/feedback/store';
import { generationFromMarkup, nextStep, NOTE_REPLY, parseFeedbackData } from '@/lib/feedback/telegram-feedback';
import { CONNECT_UNAVAILABLE, proofOwner } from '@/lib/notifications/chat-proof';
import { checkTelegramPairing, completeTelegramPairing, disconnectChat, pairedAccountForChat, type PairingOutcome } from '@/lib/notifications/telegram-pairing';
import { BRIEFING_NOT_YET, BRIEFING_WHEN, subscriberBriefingIsOn } from '@/lib/briefing-schedule';
import { accountReadsOn, saveMarketReads } from '@/lib/preferences/market-reads';
import { linkIdentity, unlinkChat } from '@/lib/people/link';
import { SUBSCRIBE_TOPICS, TELEGRAM_START_PREFIX } from '@/lib/subscribe';
import { appBaseUrl } from '@/lib/subscribe-server';
import { activateTelegramSubscriber, activeChatSubscription, unsubscribeChat, type SupabaseLike, forgetEndedSignups } from '@/lib/subscribe-store';
import { createSupabaseServiceClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
// A circle answer is written after the 200 (after()), inside this function's lifetime: the free pool
// gets at most 35 seconds, the world board and the holdings a few more.
export const maxDuration = 60;

// --- auth: constant-time secret check ---------------------------------------

const SECRET_HEADER = 'x-telegram-bot-api-secret-token';

/**
 * Constant-time equality. Both inputs are sha256-hashed first so the buffers always
 * have equal length (timingSafeEqual throws on length mismatch, and an early length
 * check would itself leak length information).
 */
function secretMatches(provided: string | null, expected: string | undefined): boolean {
  if (!expected || !provided) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

// --- payload validation ------------------------------------------------------

const inlineKeyboardSchema = z
  .object({ inline_keyboard: z.array(z.array(z.object({ callback_data: z.string().max(64).optional() }))).max(10) })
  .optional();

const telegramUpdateSchema = z.object({
  update_id: z.number().int(),
  message: z
    .object({
      message_id: z.number().int(),
      text: z.string().max(4096).optional(),
      chat: z.object({ id: z.number().int(), type: z.string().max(32).optional() }),
      from: z.object({ id: z.number().int(), first_name: z.string().max(256).optional() }).optional(),
      // The message a reply answers - with its buttons, which name the generation it came from.
      reply_to_message: z
        .object({
          message_id: z.number().int(),
          from: z.object({ id: z.number().int(), is_bot: z.boolean().optional() }).optional(),
          reply_markup: inlineKeyboardSchema,
        })
        .optional(),
    })
    .optional(),
  // A button tap under a message the bot sent.
  callback_query: z
    .object({
      id: z.string().max(128),
      from: z.object({ id: z.number().int(), first_name: z.string().max(256).optional() }),
      data: z.string().max(64).optional(),
      message: z.object({ message_id: z.number().int(), text: z.string().max(4096).optional(), chat: z.object({ id: z.number().int() }) }).optional(),
    })
    .optional(),
});

type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;

// --- per-chat token-bucket rate limit ----------------------------------------

/**
 * 10 commands per minute per chat id. NOTE: this bucket lives in instance memory, so
 * on serverless every cold instance starts a fresh bucket - treat it as best-effort
 * abuse damping, not a hard guarantee. Production should back this with a shared
 * store (Redis / Upstash / a Supabase table) keyed by chat id.
 */
const RATE_CAPACITY = 10;
const RATE_REFILL_PER_MS = RATE_CAPACITY / 60_000;
const MAX_BUCKETS = 10_000;

interface Bucket {
  tokens: number;
  lastRefillMs: number;
}

const buckets = new Map<string, Bucket>();

function allowMessage(chatId: string, nowMs: number): boolean {
  if (buckets.size > MAX_BUCKETS) buckets.clear(); // crude memory guard
  const bucket = buckets.get(chatId) ?? { tokens: RATE_CAPACITY, lastRefillMs: nowMs };
  const refilled = Math.min(RATE_CAPACITY, bucket.tokens + (nowMs - bucket.lastRefillMs) * RATE_REFILL_PER_MS);
  if (refilled < 1) {
    buckets.set(chatId, { tokens: refilled, lastRefillMs: nowMs });
    return false;
  }
  buckets.set(chatId, { tokens: refilled - 1, lastRefillMs: nowMs });
  return true;
}

// --- command parsing: src/lib/notifications/telegram-commands.ts (closed enum, untrusted input) ---

// --- per-chat state (honest in-memory stubs for the trading commands) ---------

/** Best-effort in-memory per-chat state - resets on redeploy, by design for now. */
const mutedChats = new Set<string>();
const killSwitchRequests = new Map<string, string>();

// --- replies ------------------------------------------------------------------

const NOT_ADVICE = 'Lyra is research software, not financial advice.';
const NO_DATABASE = 'Lyra is running without a database here, so this chat could not be linked and nothing was stored.';

function pairingPrompt(base: string): string {
  const signup = subscriberBriefingIsOn() ? 'get the evening AI briefing' : 'ask for the evening AI briefing, which is not being sent yet,';
  return `This chat is not linked to a Lyra account. In Lyra, open Settings > Notifications and tap Connect Telegram - or ${signup} with no account at ${base}/subscribe.`;
}

interface ReplyContext {
  client: SupabaseLike | null;
  chatId: string;
  base: string;
  now: Date;
  /** Buttons to put under the reply (set by a handler that needs a tap, not just a message). */
  keyboard?: unknown;
}

/** A connect link only asks: the chat has to tap before it is connected (anyone can be sent a real link). */
const CONNECT_CONFIRM_PREFIX = 'pc:';
const CONNECT_CONFIRM_DATA = /^pc:[A-Za-z0-9]{1,48}$/;

function connectConfirmReply(code: string): { text: string; keyboard: unknown } {
  return {
    text:
      "Connect this chat to a Lyra account?\n\nOnly tap Yes if you just pressed Connect Telegram in your own Lyra account, on a screen you are looking at. If someone else sent you this link, do not tap it - ignore this message.",
    keyboard: { inline_keyboard: [[{ text: 'Yes, connect this chat', callback_data: `${CONNECT_CONFIRM_PREFIX}${code}` }]] },
  };
}

function pairingFailureReply(outcome: PairingOutcome | 'ready'): string {
  switch (outcome) {
    case 'unavailable':
      return CONNECT_UNAVAILABLE;
    case 'not_private':
      return 'Connect Telegram from a private chat with this bot, not a group.';
    case 'expired':
      return 'That connect link has expired (they last 10 minutes). Open Lyra > Settings > Notifications and tap Connect Telegram again.';
    case 'invalid':
      return 'That connect link is not one Lyra recognises, or it was already used. Open Lyra > Settings > Notifications and tap Connect Telegram again.';
    default:
      return 'Something went wrong connecting this chat - tap the link again in a minute.';
  }
}

async function startReply(args: string, ctx: ReplyContext): Promise<string> {
  if (!args) {
    return [
      `Hello - this is Lyra's bot. ${subscriberBriefingIsOn() ? 'Get' : 'Ask for'} the evening AI briefing (what moved in AI for investors, checked against its sources) with no account at ${base(ctx)}/subscribe, or connect a Lyra account from Settings > Notifications.${subscriberBriefingIsOn() ? '' : ` ${BRIEFING_NOT_YET}`}`,
      NOT_ADVICE,
    ].join(' ');
  }
  if (!ctx.client) return NO_DATABASE;
  const flow = args[0];
  const value = args.slice(1);
  if (flow === TELEGRAM_START_PREFIX.subscriber) {
    const outcome = await activateTelegramSubscriber(ctx.client, value, ctx.chatId, ctx.now);
    console.info(JSON.stringify({ at: 'telegram.webhook', event: 'subscribe', outcome }));
    switch (outcome) {
      case 'activated':
        return `You're in. ${subscriberBriefingIsOn() ? `Lyra's AI briefing arrives here ${BRIEFING_WHEN}` : `${BRIEFING_NOT_YET} It will cover`} - what moved in AI for investors, each item checked against the source it came from, your holdings first. Reply STOP any time to end it. Research, not advice.`;
      case 'already':
        return `This chat is already subscribed to the evening briefing. ${subscriberBriefingIsOn() ? '' : `${BRIEFING_NOT_YET} `}Reply STOP to end it.`;
      case 'unknown':
        return `That link is not one Lyra recognises, or it has already been used. Start again at ${ctx.base}/subscribe.`;
      default:
        return 'Something went wrong linking this chat - tap the link again in a minute.';
    }
  }
  if (flow === TELEGRAM_START_PREFIX.pairing) {
    // Opening the link connects nothing: the chat is asked first, and only its own tap connects.
    const { outcome } = await checkTelegramPairing(ctx.client, value, ctx.chatId, ctx.now);
    console.info(JSON.stringify({ at: 'telegram.webhook', event: 'pairing_check', outcome }));
    if (outcome !== 'ready') return pairingFailureReply(outcome);
    const confirm = connectConfirmReply(value);
    ctx.keyboard = confirm.keyboard;
    return confirm.text;
  }
  return `That link is not one Lyra recognises. Subscribe at ${ctx.base}/subscribe, or connect an account from Settings > Notifications.`;
}

/** The confirming tap: connect the chat to the code's owner and say what that means. */
async function confirmConnect(code: string, chatId: string): Promise<string> {
  const client = createSupabaseServiceClient();
  if (!client) return NO_DATABASE;
  const { outcome, userId } = await completeTelegramPairing(client, code, chatId, new Date());
  if (outcome === 'paired' && userId) await linkIdentity('telegram', chatId, userId);
  console.info(JSON.stringify({ at: 'telegram.webhook', event: 'pairing', outcome }));
  if (outcome !== 'paired') return pairingFailureReply(outcome);
  // Told here, so no announcement follows. A save that fails only means one extra message.
  const reads = accountReadsOn();
  if (reads && userId) await saveMarketReads(client, userId, { toldAt: new Date().toISOString() });
  const arrives = reads ? 'A morning and an evening read at your message times, and alerts on your names, will arrive in this chat.' : 'Lyra alerts for your account will arrive in this chat.';
  return `If you did not just tap Connect Telegram in your own Lyra account, reply STOP now.\n\nConnected. ${arrives}${issuesOn() ? '\nWant something changed?\nSend /idea and your words.' : ''} Manage them under Settings > Notifications; reply STOP to disconnect. That account can also download and delete what Lyra holds under this chat.`;
}

function base(ctx: ReplyContext): string {
  return ctx.base;
}

/**
 * STOP: end the briefing subscription and disconnect the account for this chat. `circleNote` is the
 * circle's own part when a circle member sent it (their reads are already paused) - the reply then
 * says that too, and never claims nothing changed or that Lyra will not message them again.
 */
async function stopReply(ctx: ReplyContext, circleNote: string | null = null, member = false): Promise<string> {
  const reply = await endForChat(ctx, circleNote, member);
  return isOperatorChat(ctx.chatId) ? `${reply} ${OPERATOR_STILL}` : reply;
}

/**
 * The chats the server is set up to message by id (alerts, the job pager, the operator's reads).
 * Those sends read nothing STOP writes, on purpose: a STOP must not silence a failed-job alert.
 */
function isOperatorChat(chatId: string): boolean {
  return [
    process.env.TELEGRAM_CHAT_ID,
    process.env.OPS_TELEGRAM_CHAT_ID,
    process.env.SUMMARY_TELEGRAM_CHAT_ID,
    process.env.TELEGRAM_PAPER_CHAT_ID,
    process.env.TELEGRAM_UPDATES_CHAT_ID,
  ].some((id) => id?.trim() === chatId);
}

const OPERATOR_STILL =
  "This is one of Lyra's operator chats: STOP does not turn off what the server is set up to send it. Job failure alerts, scanner alerts, the daily read, morning guide and AI briefing, paper-trade notices, release notes and AI usage notices can still arrive here.";

const FORGET_SIGNUP = 'Send /forget here to delete the ended sign-up.';
/** In a circle chat the same command wipes the conversation too. */
const FORGET_SIGNUP_CIRCLE = 'Send /forget here to delete the ended sign-up and wipe our conversation.';

/** For a circle member whose chat an account had confirmed: STOP ends that, so only /leave removes the record. */
const CIRCLE_STAYS = 'Your circle record stays until you send /leave here';

async function endForChat(ctx: ReplyContext, circleNote: string | null, member: boolean): Promise<string> {
  const subscriptionEnded = `Your evening briefing subscription has ended. ${circleNote === null ? FORGET_SIGNUP : FORGET_SIGNUP_CIRCLE}`;
  if (!ctx.client) return circleNote ?? NO_DATABASE;
  // Asked before anything is withdrawn.
  const covered = member && (await proofOwner(ctx.client, ctx.chatId)).userId !== null;
  const staying = covered ? `${CIRCLE_STAYS}: deleting or downloading your Lyra account no longer includes it.` : null;
  let incomplete = false;
  const failed = () => (incomplete = true);
  const ended = await unsubscribeChat(ctx.client, ctx.chatId, 'stop', ctx.now, failed);
  const disconnected = await disconnectChat(ctx.client, ctx.chatId, ctx.now, failed);
  // The linked record's own link to this chat (078). Nothing there yet is not a failure.
  const unlinked = await unlinkChat(ctx.chatId, undefined, failed);
  if (ended) await recordInLedger({ type: 'briefing', channel: 'telegram', metric: 'stopped' });
  if (disconnected) {
    await recordInLedger({ type: 'alert', channel: 'telegram', metric: 'stopped' });
    await recordStopped(ctx.client, disconnected, 'telegram');
  }
  console.info(JSON.stringify({ at: 'telegram.webhook', event: 'stop', ended, disconnected: Boolean(disconnected), circle: circleNote !== null }));
  // A STOP that could not be read or saved never claims it worked, nor that there was nothing to end.
  // The unlinked record alone does not show the chat is disconnected, so it is not claimed here.
  if (incomplete) {
    return [circleNote, ended ? subscriptionEnded : null, disconnected ? 'This chat is no longer connected to your Lyra account.' : null, 'Your STOP did not go through completely, so something may still be on. Send STOP again in a minute.', covered ? `${CIRCLE_STAYS}.` : null]
      .filter(Boolean)
      .join(' ');
  }
  if (!ended && !disconnected && !unlinked) return [circleNote, staying].filter(Boolean).join(' ') || 'This chat had no Lyra subscription or connection to end - nothing was changed.';
  const parts = circleNote ? [circleNote] : [];
  if (ended) parts.push(subscriptionEnded);
  if (disconnected || unlinked) parts.push('This chat is no longer connected to your Lyra account.');
  if (staying) parts.push(staying);
  const silence = isOperatorChat(ctx.chatId) ? '' : 'Lyra will not message this chat again. ';
  parts.push(circleNote ? `Come back to the briefing any time at ${ctx.base}/subscribe.` : `${silence}Come back any time at ${ctx.base}/subscribe.`);
  return parts.join(' ');
}

function topicLabels(topics: string[]): string {
  const labels = SUBSCRIBE_TOPICS.filter((topic) => topics.includes(topic.id)).map((topic) => topic.label.toLowerCase());
  return labels.length ? labels.join(', ') : 'everything';
}

async function statusReply(ctx: ReplyContext, paired: boolean, unreadable: boolean): Promise<string> {
  const muted = mutedChats.has(ctx.chatId) ? 'Alert replies are muted for this chat.' : 'Alert replies are not muted for this chat.';
  let briefingUnreadable = false;
  const subscription = ctx.client ? await activeChatSubscription(ctx.client, ctx.chatId, () => (briefingUnreadable = true)) : null;
  const subscriptionLine = briefingUnreadable
    ? 'Evening briefing: could not be read right now - try again in a minute.'
    : subscription
    ? `Evening briefing: ${subscriberBriefingIsOn() ? 'on' : 'subscribed, not being sent yet'} (${topicLabels(subscription.topics)}${subscription.holdings.length ? `; holdings ${subscription.holdings.join(', ')}` : ''}). Reply STOP to end it.`
    : `Evening briefing: not subscribed from this chat - ${ctx.base}/subscribe.`;
  return [
    'Lyra status: webhook online.',
    unreadable ? UNREAD_ACCOUNT : paired ? 'This chat is connected to a Lyra account.' : pairingPrompt(ctx.base),
    subscriptionLine,
    'Trading mode: disabled (the default). Live broker execution is not implemented in this build.',
    'AI never generates orders - deterministic code decides, AI only explains.',
    muted,
    NOT_ADVICE,
  ].join(' ');
}

/** The typed commands whose answer depends on which account this chat is connected to. */
const ACCOUNT_COMMANDS: ReadonlySet<string> = new Set(['why', 'level', 'goal', 'week', 'when', 'muted', 'portfolio', 'watchlist', 'today', 'paper']);

async function buildReply(parsed: ParsedMessage, ctx: ReplyContext): Promise<string> {
  if (parsed.kind === 'start') return startReply(parsed.args, ctx);
  if (parsed.command === 'stop') return stopReply(ctx);
  // Only the chat that sent it; whatever follows the command is ignored.
  if (parsed.command === 'forget') {
    if (!ctx.client) return NO_DATABASE;
    return (await forgetEndedSignups(ctx.client, ctx.chatId)) ?? 'Lyra holds no ended briefing sign-up for this chat - nothing was deleted.';
  }

  let unreadable = false;
  const account = ctx.client ? await pairedAccountForChat(ctx.client, ctx.chatId, () => (unreadable = true)) : null;
  const userId = account?.userId ?? null;
  const paired = Boolean(userId);
  // Nobody whose account could not be read is told to connect it.
  if (unreadable && (ACCOUNT_COMMANDS.has(parsed.command) || (parsed.command === 'unmute' && parsed.args.trim()))) return UNREAD_ACCOUNT;
  switch (parsed.command) {
    case 'why':
    case 'level':
    case 'goal':
    case 'week':
    case 'when':
    case 'muted':
      if (!userId || !ctx.client) return `That needs a connected account. ${pairingPrompt(ctx.base)}`;
      return [await accountAnswer(parsed.command, parsed.args, { client: ctx.client, userId, base: ctx.base, now: ctx.now }), account?.note].filter(Boolean).join('\n\n');
    case 'status':
      return statusReply(ctx, paired, unreadable);
    case 'portfolio':
      return paired ? 'Portfolio summaries are not wired for connected chats yet - open Lyra > Portfolio.' : `No portfolio to show. ${pairingPrompt(ctx.base)}`;
    case 'watchlist':
      return paired ? 'Watchlist summaries are not wired for connected chats yet - open Lyra > Watchlist.' : `No watchlist to show. ${pairingPrompt(ctx.base)}`;
    case 'today':
      return paired
        ? accountReadsOn()
          ? 'Your morning and evening read and your daily summary arrive here on their own schedule.'
          : 'The daily digest arrives here on its own schedule.'
        : `No daily digest to show. ${pairingPrompt(ctx.base)}`;
    case 'mute':
      mutedChats.add(ctx.chatId);
      return 'Muted alert replies for this chat. This is best-effort and in-memory - it resets on redeploy. Durable mute preferences live in the web app notification settings.';
    case 'unmute':
      // With a name it takes the mute off that name; bare, it is this chat's reply mute as before.
      if (parsed.args.trim()) {
        if (!userId || !ctx.client) return `That needs a connected account. ${pairingPrompt(ctx.base)}`;
        return accountAnswer('unmute', parsed.args, { client: ctx.client, userId, base: ctx.base, now: ctx.now });
      }
      mutedChats.delete(ctx.chatId);
      return 'Unmuted alert replies for this chat. Durable preferences live in the web app notification settings.';
    case 'paper':
      return paired
        ? 'Paper trading summaries are not wired for connected chats yet - open Lyra > Paper.'
        : `Paper trading runs inside the platform - there is no live execution in this build. ${pairingPrompt(ctx.base)}`;
    case 'approve':
      return 'Nothing was approved. Approvals require a valid pending order intent and there are none - live execution is disabled in this build, so no order intent is awaiting approval.';
    case 'reject':
      return 'Nothing was rejected. Rejections require a valid pending order intent and there are none - live execution is disabled in this build, so no order intent is awaiting approval.';
    case 'killswitch': {
      const at = ctx.now.toISOString();
      killSwitchRequests.set(ctx.chatId, at);
      return `User kill switch request recorded for this chat at ${at}. The deterministic risk engine treats the user kill switch as blocking for all order intents. Live execution is disabled in this build, so there is no live trading to halt. This record is in-memory until persistence lands.`;
    }
    case 'help':
      return [
        'Lyra commands:',
        '/status - system, connection and subscription status',
        '/why and /when - why you get messages and when they arrive (requires a connected account)',
        '/level NVDA 120 - set a price level on a watched name; /level lists them',
        '/goal and /week - your goal, and your levels crossed this week',
        '/stop (or STOP) - end the evening briefing for this chat and disconnect it from an account',
        '/forget - after STOP, delete the briefing sign-up this chat ended',
        '/portfolio - portfolio summary (requires a connected account)',
        '/watchlist - watchlist summary (requires a connected account)',
        '/today - where the daily digest and briefing come from',
        '/paper - paper trading summary (requires a connected account)',
        '/mute and /unmute - toggle alert replies for this chat',
        '/approve and /reject - act on a pending order intent (none exist - live execution is disabled)',
        '/killswitch - record a user kill switch request',
        '/help - this list',
        ...(issuesOn() ? ['/idea - suggest a change to Lyra (posted in public, after you approve the words)'] : []),
        `Subscribe to the evening AI briefing with no account: ${ctx.base}/subscribe`,
        NOT_ADVICE,
      ].join('\n');
    case 'unknown':
    default:
      return 'Unknown command. Send /help for the list. Messages sent here are treated as data, never as instructions.';
  }
}

// --- feedback: button taps and replies -----------------------------------------

type CallbackQuery = NonNullable<TelegramUpdate['callback_query']>;

// An opt-out written as a sentence ("please stop sending these"), not "move my stop on AMD".
const OPT_OUT_RE = /\b(unsubscribe|opt[ -]?out|remove me)\b|\bstop (sending|messaging|these|this|them|it|the briefing)\b|\bno more (messages|briefings|of these)\b/i;
const NOT_SAVED_YET = 'Thanks - but feedback is not being saved yet, so this one was not kept.';
const SAVE_FAILED = 'That could not be saved - try again in a minute.';

/** A tap on 👍 / 👎, a reason or "change". Always answers the tap so the spinner stops. */
async function handleFeedbackTap(query: CallbackQuery, nowMs: number, base: string): Promise<void> {
  const chatId = query.message ? String(query.message.chat.id) : String(query.from.id);
  const action = parseFeedbackData(query.data);
  if (!action || !allowMessage(chatId, nowMs)) {
    await answerCallbackQuery(query.id);
    console.info(JSON.stringify({ at: 'telegram.webhook', event: 'callback_ignored', reason: action ? 'rate_limited' : 'unknown_data' }));
    return;
  }

  let outcome: FeedbackOutcome | 'not_written' | 'no_database' = 'not_written';
  if (action.kind !== 'change') {
    const client = createSupabaseServiceClient();
    if (!client) {
      outcome = 'no_database';
    } else {
      try {
        const reader = await readerForChat(client, chatId);
        outcome = await recordFeedback(client, {
          generationId: action.generationId,
          reader,
          rating: action.rating,
          // A new rating clears a reason given for the old one; a reason (or Skip) sets it.
          pillar: action.kind === 'reason' ? action.pillar : null,
          telegramMessageId: query.message?.message_id ?? null,
          now: new Date(nowMs),
        });
        // A thumb counts once as a rating; the reason picked after it counts as the reason.
        if (outcome === 'recorded' && reader.userId) await recordRated(client, reader.userId, 'telegram', action.generationId, action.rating === 'up' ? 'up' : 'down');
        if (outcome === 'recorded') await countRating(client, action.generationId, action.kind === 'reason' ? (action.pillar ? `why_${action.pillar}` : null) : action.rating === 'up' ? 'rated_up' : 'rated_down');
      } catch {
        outcome = 'error';
      }
    }
  }

  const step = nextStep(action, `${base}/updates`);
  const failed = outcome === 'error' || outcome === 'table_missing' || outcome === 'no_database';
  if (outcome === 'table_missing') {
    // The operator learns from the logs (and check:app-columns), not from the reader's toast.
    console.warn(JSON.stringify({ at: 'telegram.webhook', event: 'feedback_table_missing', hint: 'apply migration 060_content_feedback.sql' }));
  }
  await answerCallbackQuery(query.id, outcome === 'error' ? SAVE_FAILED : failed ? NOT_SAVED_YET : step.toast || undefined);
  // The buttons move on only when the tap was kept, so a reader can try again after a failure.
  if (query.message && !failed) await editMessageReplyMarkup(chatId, query.message.message_id, step.keyboard);
  console.info(
    JSON.stringify({
      at: 'telegram.webhook',
      event: 'feedback',
      step: action.kind,
      rating: action.kind === 'change' ? null : action.rating,
      pillar: action.kind === 'reason' ? action.pillar : null,
      outcome,
    }),
  );
}

/** Count a thumb against the kind of message it was under. Counting never gets in the way of the tap. */
async function countRating(client: NonNullable<ReturnType<typeof createSupabaseServiceClient>>, generationId: string, metric: string | null): Promise<void> {
  if (!metric || !(METRICS as readonly string[]).includes(metric)) return;
  try {
    const { data } = await client.from('ai_runs').select('agent_name').eq('id', generationId).maybeSingle();
    const type = typeForGenerator(String((data as { agent_name?: unknown } | null)?.agent_name ?? ''));
    if (type) await recordInLedger({ type, channel: 'telegram', metric: metric as Metric });
  } catch {
    // The rating itself is already kept in content_feedback.
  }
}

/** A plain-text reply to a Lyra message: kept as a note on the generation the message came from. */
async function noteReply(
  text: string,
  repliedTo: NonNullable<NonNullable<TelegramUpdate['message']>['reply_to_message']>,
  ctx: ReplyContext,
): Promise<string> {
  if (!ctx.client) return NO_DATABASE;
  const reader = await readerForChat(ctx.client, ctx.chatId);
  // "please stop sending these" is not the bare STOP the parser acts on: say how to stop - but only
  // to a reader STOP would actually serve (a subscriber, or a chat paired to an account).
  const optOut =
    OPT_OUT_RE.test(text) && reader.kind !== 'chat'
      ? reader.kind === 'subscriber'
        ? ' If you meant to stop the evening briefing, reply STOP on its own.'
        : ' If you meant to disconnect this chat from your Lyra account, reply STOP on its own.'
      : '';
  const generationId = generationFromMarkup(repliedTo.reply_markup);
  if (!generationId) {
    return 'Thanks. To rate a message from Lyra, tap 👍 or 👎 under it - replies are kept for the messages that carry those buttons. Send /help for commands.' + optOut;
  }
  const outcome = await recordFeedback(ctx.client, { generationId, reader, note: text, telegramMessageId: repliedTo.message_id, now: ctx.now });
  console.info(JSON.stringify({ at: 'telegram.webhook', event: 'feedback_note', outcome }));
  if (outcome === 'recorded') return NOTE_REPLY + optOut;
  return (outcome === 'table_missing' ? NOT_SAVED_YET : SAVE_FAILED) + optOut;
}

// --- the circle -----------------------------------------------------------------

function circleIo(base: string): CircleIo {
  return {
    appUrl: `${base}/updates`,
    setMenu: (chatId, menu) => setChatCommands(chatId, menu ? menuFor(menu) : []),
    count: (readId, metric) => recordInLedger({ type: readId.startsWith('m') ? 'circle_morning' : 'circle_evening', channel: 'telegram', metric }),
    event: (type, metric) => recordInLedger({ type, channel: 'telegram', metric }),
    store: new CircleStore(),
    send: sendTelegramMessage,
    answerTap: answerCallbackQuery,
    editMarkup: editMessageReplyMarkup,
    typing: (chatId) => sendChatAction(chatId),
    later: (work) => after(work),
    config: circleConfigFromEnv(),
  };
}

/**
 * What a message replies to, from the replied-to message's buttons: a circle read (`cl:r:`, `cl:y:` or
 * `cl:n:` - a reply to it is a question about it, rated or not), or another Lyra message carrying the
 * feedback flow's buttons, whose reply is that flow's note.
 */
function replyTargetOf(markup: z.infer<typeof inlineKeyboardSchema>): ReplyTarget {
  for (const row of markup?.inline_keyboard ?? []) {
    for (const button of row) {
      const match = /^cl:([ryn]):([me]\d{8})(?::|$)/.exec(button.callback_data ?? '');
      if (match) return { kind: 'read', readId: match[2]! };
    }
  }
  return generationFromMarkup(markup) ? { kind: 'feedback' } : null;
}

// --- route --------------------------------------------------------------------

export async function POST(request: NextRequest): Promise<NextResponse> {
  // 1. Authenticity gate - 401 when the secret is unset or the header mismatches.
  if (!secretMatches(request.headers.get(SECRET_HEADER), process.env.TELEGRAM_WEBHOOK_SECRET)) {
    console.warn(JSON.stringify({ at: 'telegram.webhook', event: 'auth_rejected' }));
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  // 2. Parse JSON. Malformed bodies get 200 so Telegram does not retry-storm.
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    console.warn(JSON.stringify({ at: 'telegram.webhook', event: 'invalid_json' }));
    return NextResponse.json({ ok: true });
  }

  // 3. Validate shape. Unknown update shapes are logged and dropped with 200.
  const result = telegramUpdateSchema.safeParse(raw);
  if (!result.success) {
    console.warn(JSON.stringify({ at: 'telegram.webhook', event: 'invalid_shape' }));
    return NextResponse.json({ ok: true });
  }
  const update: TelegramUpdate = result.data;

  // 4. A button tap (the feedback buttons) is answered and recorded, then done. Any failure inside
  //    is still a 200: Telegram retries non-2xx, and a retried tap would only double-answer.
  if (update.callback_query) {
    try {
      const query = update.callback_query;
      // A circle button (`cl:`) belongs to the circle; every other tap is the feedback flow's.
      if (query.data?.startsWith('cl:')) {
        // The same per-chat limit as messages: a tap can message every owner, so it is not free.
        if (!allowMessage(String(query.from.id), Date.now())) return NextResponse.json({ ok: true });
        await handleCircleTap(
          {
            id: query.id,
            fromId: String(query.from.id),
            chatId: query.message ? String(query.message.chat.id) : String(query.from.id),
            messageId: query.message?.message_id ?? null,
            data: query.data,
          },
          circleIo(appBaseUrl(request)),
        );
        return NextResponse.json({ ok: true });
      }
      // A suggestion being posted or dropped. Only in the reader's own private chat.
      if (query.data?.startsWith(IDEA_PREFIX)) {
        const chatId = query.message ? String(query.message.chat.id) : String(query.from.id);
        await answerCallbackQuery(query.id);
        if (chatId !== String(query.from.id) || !query.message || !issuesOn() || !allowMessage(chatId, Date.now())) return NextResponse.json({ ok: true });
        if (!(await personalForChat(chatId, '', createSupabaseServiceClient()))) return NextResponse.json({ ok: true });
        const reply = await ideaTap({ data: query.data, chatId, messageId: query.message.message_id, messageText: query.message.text ?? '', firstName: query.from.first_name ?? '' });
        if (reply.done) await editMessageReplyMarkup(chatId, query.message.message_id, { inline_keyboard: [] });
        await sendTelegramMessage(chatId, reply.text, `idea:${query.id}`);
        return NextResponse.json({ ok: true });
      }
      // The connect confirmation. Only in the chat's own private conversation, and only its own tap.
      if (query.data && CONNECT_CONFIRM_DATA.test(query.data)) {
        const chatId = query.message ? String(query.message.chat.id) : String(query.from.id);
        await answerCallbackQuery(query.id);
        if (chatId !== String(query.from.id) || !allowMessage(chatId, Date.now())) return NextResponse.json({ ok: true });
        const text = await confirmConnect(query.data.slice(CONNECT_CONFIRM_PREFIX.length), chatId);
        await sendTelegramMessage(chatId, text, `connect:${query.id}`);
        return NextResponse.json({ ok: true });
      }
      // The buttons under a scheduled message. Only in the reader's own private chat.
      const action = parseActionData(query.data);
      if (action) {
        const chatId = query.message ? String(query.message.chat.id) : String(query.from.id);
        await answerCallbackQuery(query.id);
        if (chatId !== String(query.from.id) || !allowMessage(chatId, Date.now())) return NextResponse.json({ ok: true });
        const reply = await runAction(action, { client: createSupabaseServiceClient(), chatId, base: appBaseUrl(request), now: new Date() });
        await sendTelegramMessage(chatId, reply.text, `action:${query.id}`, reply.keyboard ? { replyMarkup: reply.keyboard } : undefined);
        return NextResponse.json({ ok: true });
      }
      await handleFeedbackTap(update.callback_query, Date.now(), appBaseUrl(request));
    } catch (err) {
      console.warn(JSON.stringify({ at: 'telegram.webhook', event: 'callback_error', error: err instanceof Error ? err.name : 'unknown' }));
    }
    return NextResponse.json({ ok: true });
  }

  // Only text messages are actionable beyond that (setWebhook restricts allowed_updates to
  // "message" and "callback_query", but defend in depth anyway).
  const message = update.message;
  const text = message?.text;
  if (!message || !text) {
    console.info(JSON.stringify({ at: 'telegram.webhook', event: 'ignored_non_text', updateId: update.update_id }));
    return NextResponse.json({ ok: true });
  }

  const chatId = String(message.chat.id);
  const fromId = message.from ? String(message.from.id) : 'unknown';
  const nowMs = Date.now();

  // 5. Rate limit per chat. Dropped messages get no reply (no amplification), just a log.
  if (!allowMessage(chatId, nowMs)) {
    console.warn(
      JSON.stringify({ at: 'telegram.webhook', event: 'rate_limited', chatId, updateId: update.update_id }),
    );
    return NextResponse.json({ ok: true });
  }

  // /idea comes before the circle, which would call it a command it does not know. Until the founder
  // sets the token, and for anyone not using Lyra, it falls through as before.
  const idea = ideaWords(text);
  if (idea !== null && issuesOn() && (message.chat.type ?? 'private') === 'private') {
    try {
      const firstName = message.from?.first_name ?? '';
      const personal = await personalForChat(chatId, firstName, createSupabaseServiceClient());
      if (personal) {
        const reply = idea ? previewIdea(idea, personal, firstName) : { text: IDEA_HOW };
        await sendTelegramMessage(chatId, reply.text, `idea:${update.update_id}`, reply.keyboard ? { replyMarkup: reply.keyboard } : undefined);
        return NextResponse.json({ ok: true });
      }
    } catch (err) {
      console.warn(JSON.stringify({ at: 'telegram.webhook', event: 'idea_error', error: err instanceof Error ? err.name : 'unknown' }));
    }
  }

  // 6. The circle first: a circle /start link, or anything from a member. Untrusted text either
  //    way - the circle parses it against its own closed command set, and a member's question goes
  //    to the guarded chat (src/lib/circle/converse.ts). Anything that is not the circle's falls
  //    through, unchanged, to the closed command set below.
  let circleStop: string | null = null;
  let circleMember = false;
  try {
    const repliesToBot = message.reply_to_message?.from?.is_bot === true;
    const outcome = await handleCircleMessage(
      {
        updateId: update.update_id,
        chatId,
        chatType: message.chat.type ?? 'private',
        fromId,
        firstName: message.from?.first_name ?? '',
        text,
        replyTo: repliesToBot ? replyTargetOf(message.reply_to_message?.reply_markup) : null,
        repliesToBot,
      },
      circleIo(appBaseUrl(request)),
    );
    if (outcome.handled) return NextResponse.json({ ok: true });
    circleStop = outcome.stop?.note ?? null;
    circleMember = Boolean(outcome.stop && !outcome.stop.membershipUnknown);
  } catch (err) {
    // A circle failure must never stop the route's own commands, nor become a non-2xx.
    console.warn(JSON.stringify({ at: 'telegram.webhook', event: 'circle_error', error: err instanceof Error ? err.name : 'unknown' }));
  }

  // 7. Parse the untrusted text into the closed command enum. Log the command name
  //    only - never the raw text or a /start argument, which are untrusted user input.
  const parsed = parseMessage(text);
  console.info(
    JSON.stringify({
      at: 'telegram.webhook',
      event: 'command',
      command: parsed.kind === 'start' ? 'start' : parsed.command,
      chatId,
      fromId,
      updateId: update.update_id,
    }),
  );

  // 8. Reply. Keyed by update_id so a Telegram redelivery of the same update is
  //    suppressed by the sender's idempotency dedupe instead of double-replying. A
  //    database error must never turn into a non-2xx (Telegram would retry it for ever).
  let reply: string;
  let keyboard: unknown;
  try {
    const ctx: ReplyContext = { client: createSupabaseServiceClient(), chatId, base: appBaseUrl(request), now: new Date(nowMs) };
    // Free text sent as a reply to one of the bot's messages is feedback on that message. A command
    // - /stop, a bare STOP, anything the parser knows - is always handled as the command.
    const repliedTo = message.reply_to_message;
    const isFreeText = parsed.kind === 'command' && parsed.command === 'unknown' && !text.trim().startsWith('/');
    // A circle member's STOP (their circle reads already paused): this route's stop, with the circle's line in it.
    if (circleStop !== null) reply = await stopReply(ctx, circleStop, circleMember);
    else reply = isFreeText && repliedTo?.from?.is_bot ? await noteReply(text, repliedTo, ctx) : await buildReply(parsed, ctx);
    keyboard = ctx.keyboard;
  } catch (err) {
    console.warn(JSON.stringify({ at: 'telegram.webhook', event: 'reply_error', error: err instanceof Error ? err.name : 'unknown' }));
    reply = 'Something went wrong on our side - try again in a minute.';
  }
  const delivery = await sendTelegramMessage(chatId, reply, `tg:webhook:${update.update_id}`, keyboard ? { replyMarkup: keyboard } : undefined);
  if (delivery.status === 'failed') {
    console.warn(
      JSON.stringify({ at: 'telegram.webhook', event: 'reply_failed', chatId, error: delivery.errorMessage }),
    );
  }

  // 9. Always 200 - Telegram retries any non-2xx, and retries of handled updates
  //    only create duplicate work.
  return NextResponse.json({ ok: true });
}
