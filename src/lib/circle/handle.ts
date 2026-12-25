/**
 * The circle on the Telegram webhook - who may join, what a member's message does, and what a tap
 * on a circle button does. The route (src/app/api/webhooks/telegram/route.ts) offers every update
 * here first; whatever is not the circle's goes on to the route's own closed command set unchanged.
 *
 * Who is in: only someone who opened the invite link (`t.me/<bot>?start=c<CIRCLE_INVITE_CODE>`) or
 * the owner link (`?start=o<CIRCLE_OWNER_CODE>`), up to CIRCLE_MAX_MEMBERS people. Telegram
 * delivering that /start from a chat is the proof the chat is theirs. The circle is ON only while
 * CIRCLE_INVITE_CODE is set: unset it and nobody joins, no member is answered and no read goes out
 * (the broadcast route checks the same switch). Without the shared store the circle is off too, and
 * says so.
 *
 * The same bot serves the evening briefing's subscribers and paired accounts, so a member's chat is
 * never the circle's alone. A /start link the circle does not own, a STOP (which every briefing and
 * alert tells people to send), a reply to another Lyra message's feedback buttons and any command
 * the circle does not know all go back to the route - a STOP after pausing the circle's own reads,
 * so one reply says everything that stopped.
 *
 * Only private chats hold a conversation. In the one group CIRCLE_GROUP_CHAT_ID names, the bot
 * answers /world and /read and nothing else - a question asked in a group would be answered in
 * front of everyone, which is the one thing this was built not to do.
 *
 * Slow work (a question, /world, /read) runs AFTER the webhook has returned 200 (`later`, which is
 * next/server's after() in the route): Telegram retries a slow webhook, and a retried update would be
 * answered twice. The update id is claimed once in the shared store for the same reason, and so is
 * every button tap.
 */
import { checkInOn } from '@/lib/preferences/check-in';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { DeliveryRecord } from '@/lib/notifications/types';
import type { SendTelegramOptions, TelegramCallResult } from '@/lib/notifications/telegram';
import { describeHoldings, getWorldSnapshot } from '@/lib/world/fetch';
import { forgetChatPerson, linkIdentity } from '@/lib/people/link';
import { SIZE_TICKS } from '@/lib/preferences/profile';
import { forgetEndedSignups } from '@/lib/subscribe-store';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import { MAX_SYMBOLS_PER_DAY, parseTickerRequest, REQUEST_LOGGED, tally, type StoredRequest, type TickerRequest } from '@/lib/preferences/requests';
import type { WorldSnapshot } from '@/lib/world/compute';
import { pulseMoves } from '@/lib/world/pulse-days';
import { notableHtml, regionHtml, regionsFor, techPulseHtml } from '@/lib/world/text';
import { issueGuestTicket, validGuestTicket } from './guest-invite';
import { circleStartFlow, parseCircleMessage, parseCircleTap, readIdFor, type CircleCommand, readNamesReply } from './commands';
import { HELP_HTML, HELP_KEYBOARD } from './ui';
import { converse, liveConverseDeps, tickersAsked, type ConverseDeps } from './converse';
import { learnFrom, noticedNames, noticingOn } from './learning';
import { personalise, sydneyDate, type ComposedRead, namesBlocks } from './reads';
import { EVERYONE, fullReadPage, shortReadsOn, withFullRead } from './short-reads';
import { CircleStore, CircleStoreUnavailable, isCircleTopic, MAX_HOLDINGS, type CircleMember, type FeedbackNote } from './store';
import { ASK_AGAIN_KEYBOARD, CIRCLE_STOPPED, feedbackForOwnerHtml, feedbacksHtml, HELP_TEXT, meText, membersInOrder, membersText, muteKeyboard, NOT_ADVICE, notedKeyboard, OWNER_TEXT, ownersLabel, privacyText, rateKeyboard, READ_TIMES, requestsText, sizeKeyboard, sizesLine, savedSizesNote, SIZES_QUESTION, topicKeyboard, topicsLine, welcomeText, whyKeyboard, whyThisText, WHY_REASONS, namesQuestion, skipNamesKeyboard, READS_QUESTION, READS_KEYBOARD, understoodText, UNDERSTOOD_KEYBOARD, meKeyboard, offerNoticedText, offerNoticedKeyboard, CHECK_IN_TEXT, checkInKeyboard, unknownNames } from './ui';

export interface CircleConfig {
  inviteCode: string | null;
  ownerCode: string | null;
  maxMembers: number;
  botUsername: string | null;
  /** The one group chat the reads also go to - and the only group the bot answers /world and /read in. */
  groupChatId: string | null;
}

/** Codes shorter than this are guessable and are treated as not set. */
const MIN_CODE_CHARS = 12;

export function circleConfigFromEnv(env: NodeJS.ProcessEnv = process.env): CircleConfig {
  const code = (value: string | undefined) => {
    const trimmed = value?.trim() ?? '';
    return trimmed.length >= MIN_CODE_CHARS && /^[A-Za-z0-9_-]{1,63}$/.test(trimmed) ? trimmed : null;
  };
  const max = Number(env.CIRCLE_MAX_MEMBERS);
  const group = env.CIRCLE_GROUP_CHAT_ID?.trim() ?? '';
  return {
    inviteCode: code(env.CIRCLE_INVITE_CODE),
    ownerCode: code(env.CIRCLE_OWNER_CODE),
    maxMembers: Number.isFinite(max) && max >= 1 ? Math.min(Math.floor(max), 200) : 12,
    botUsername: env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') || null,
    groupChatId: /^-?\d{1,20}$/.test(group) ? group : null,
  };
}

/** The circle's off switch: it is on only while it has an invite code. */
export function circleIsOn(config: CircleConfig): boolean {
  return config.inviteCode !== null;
}

export interface CircleIo {
  store: CircleStore;
  send: (chatId: string, text: string, key: string, options?: SendTelegramOptions) => Promise<DeliveryRecord>;
  answerTap: (id: string, text?: string) => Promise<TelegramCallResult>;
  editMarkup: (chatId: string, messageId: number, markup: unknown) => Promise<TelegramCallResult>;
  typing: (chatId: string) => Promise<TelegramCallResult>;
  /** Run work after the response is sent (next/server after() in the route; immediate in tests). */
  later: (work: () => Promise<void>) => void;
  config: CircleConfig;
  /** Where "Open in Lyra" points; no button without it. */
  appUrl?: string | null;
  /** Set (or, for null, clear) the command menu Telegram shows in one chat. */
  setMenu?: (chatId: string, menu: 'member' | 'owner' | null) => Promise<unknown>;
  /** Count a pause, a stop or an answered question in the messaging ledger - counts only, never who. */
  event?: (type: 'circle_morning' | 'circle_evening' | 'question', metric: 'paused' | 'stopped' | 'accepted' | 'failed') => Promise<unknown>;
  /** Count a button tap in the messaging ledger - counts only, never who. */
  count?: (readId: string, metric: 'rated_up' | 'rated_down' | 'asked_why' | 'muted_name') => Promise<unknown>;
  converseDeps?: ConverseDeps;
  snapshot?: () => Promise<WorldSnapshot>;
  now?: () => Date;
}

/**
 * What a message replies to, read by the route from the replied-to message's buttons: a circle read,
 * or another Lyra message that carries the feedback flow's buttons (the briefing, an alert). A reply
 * to a read is a question about it - the read says "Reply with any question - only you see the
 * answer", so it is never passed to anyone.
 */
export type ReplyTarget = { kind: 'read'; readId: string } | { kind: 'feedback' } | null;

export interface InboundMessage {
  updateId: number;
  chatId: string;
  chatType: string;
  fromId: string;
  firstName: string;
  text: string;
  replyTo: ReplyTarget;
  /** It replies to one of the bot's own messages (with or without buttons). */
  repliesToBot: boolean;
}

export interface InboundTap {
  id: string;
  fromId: string;
  chatId: string;
  messageId: number | null;
  data: string;
}

/**
 * What the route does next. `handled` - the circle answered (or deliberately said nothing). Not
 * handled - the route's own commands take it; `stop` - it was a STOP from a member, whose circle
 * reads are paused, and the route's stop (ending the briefing subscription and the account pairing)
 * runs with `note` as the circle's part of the reply. `membershipUnknown` - the store did not say
 * whether this chat is a member.
 */
export type CircleOutcome = { handled: true } | { handled: false; stop?: { note: string; membershipUnknown?: true } };

const HANDLED: CircleOutcome = { handled: true };
const NOT_OURS: CircleOutcome = { handled: false };

function codeMatches(provided: string, expected: string | null): boolean {
  if (!expected || !provided) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

const NOT_ON = "Lyra's circle isn't switched on here yet.";
const ONCE_TTL = 86_400;
const STORE_DOWN = 'Lyra could not reach its memory just now - try again in a minute.';

function nowOf(io: CircleIo): Date {
  return io.now?.() ?? new Date();
}

function plainName(name: string, fallback: string): string {
  return (name || fallback).replace(/[<>&]/g, '');
}

/** Every owner's first name (an unnamed owner still counts, so "the people who run this Lyra" stays plural). */
async function ownerNames(store: CircleStore): Promise<string[]> {
  const owners = await store.ownerIds();
  const records = await Promise.all(owners.map((id) => store.getMember(id)));
  return records.map((record) => record?.name ?? '');
}

/** "Thanks - passed to ..." for a note just filed, or what happens to it when the circle has no owner. */
async function passedTo(store: CircleStore): Promise<string> {
  const names = await ownerNames(store);
  return names.length ? `passed to ${ownersLabel(names)}, with your first name` : 'kept for the circle\'s owners - there is none right now, and the next one will see it';
}

/** A pause or a stop counts once against each read the member was still getting. */
async function countEnding(io: CircleIo, member: CircleMember, metric: 'paused' | 'stopped'): Promise<void> {
  if (member.paused) return;
  if (member.reads.morning) await io.event?.('circle_morning', metric);
  if (member.reads.evening) await io.event?.('circle_evening', metric);
}

const REMOVAL_PENDING = 'Your removal from the circle is not finished, so your reads stay off. Send /leave to finish it.';

const BLOCKED_NOTE = "Welcome back - your reads were paused because Telegram told me this chat had blocked me. Send /resume to start them again.";

async function tellOwners(io: CircleIo, html: string, key: string, exceptChatId: string | null = null): Promise<void> {
  const owners = await io.store.ownerIds();
  await Promise.all(owners.filter((id) => id !== exceptChatId).map((id) => io.send(id, html, `${key}:${id}`, { parseMode: 'HTML' })));
}

async function recordFeedback(io: CircleIo, note: FeedbackNote): Promise<void> {
  await io.store.addFeedback(note);
  await tellOwners(io, feedbackForOwnerHtml(note), `circle:feedback:${note.chatId}:${note.at}`, note.chatId);
}

function worldNowHtml(snapshot: WorldSnapshot, member: CircleMember | null): string {
  const order = ['asia', 'europe', 'us', 'australia', 'macro'] as const;
  // Region ids double as topic ids (asia, europe, us, australia, macro), so a followed region leads.
  const followed = new Set<string>(member?.topics ?? []);
  const regions = regionsFor(snapshot, order).sort((a, b) => Number(followed.has(b.region)) - Number(followed.has(a.region)));
  return [
    '🗺️ <b>Markets right now</b>',
    techPulseHtml(snapshot.techPulse, pulseMoves(snapshot)),
    ...regions.map((region) => regionHtml(region)),
    notableHtml(snapshot, 4),
    `<i>${NOT_ADVICE}</i>`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Run slow work after the 200, with a plain reply if it fails. */
function runLater(io: CircleIo, chatId: string, updateId: number | string, event: string, work: () => Promise<void>): void {
  io.later(async () => {
    try {
      await work();
    } catch (error) {
      console.warn(JSON.stringify({ at: 'circle', event, error: error instanceof Error ? error.name : 'unknown' }));
      await io.send(chatId, 'Something went wrong on my side - ask again in a minute.', `circle:error:${updateId}`).catch(() => undefined);
    }
  });
}

/** /world or /read, for a member (their order, their names, the rating buttons) or for the group (nobody's names, no buttons). */
/** Whether the member's reads are the short ones now: "Why?" must not promise an order of markets the short read does not have. */
const onShortReads = async (member: CircleMember, io: Pick<CircleIo, 'store'>): Promise<boolean> => shortReadsOn() && Boolean((await io.store.shortRead(member.chatId).catch(() => null))?.shown.length);

async function readOut(kind: 'world' | 'read', member: CircleMember | null, chatId: string, key: string, io: CircleIo): Promise<void> {
  if (kind === 'world') {
    if (member) await io.typing(chatId);
    const snapshot = await (io.snapshot ?? (() => getWorldSnapshot()))();
    await io.send(chatId, worldNowHtml(snapshot, member), key, { parseMode: 'HTML' });
    return;
  }
  const read = await io.store.lastRead<ComposedRead>();
  if (!read) {
    await io.send(chatId, `No read has gone out yet - the next arrives ${READ_TIMES}. /world shows every market right now.`, key);
    return;
  }
  // With the short reads on, /read shows the read this chat last got, as it was sent; someone with none of their own gets the copy with nobody's names in it.
  const short = shortReadsOn() ? ((member ? await io.store.shortRead(member.chatId).catch(() => null) : null) ?? (await io.store.shortRead(EVERYONE).catch(() => null))) : null;
  if (short) {
    // The same buttons the read went out with: the page behind it in place of the link to the app.
    const page = fullReadPage(io.appUrl);
    await io.send(chatId, short.html, key, member ? { parseMode: 'HTML', replyMarkup: page ? withFullRead(rateKeyboard(read.readId), page) : rateKeyboard(read.readId) } : { parseMode: 'HTML' });
    // They have seen the look now, so their next read does not call it new.
    if (member) await io.store.markShortTold(member.chatId).catch(() => undefined);
    return;
  }
  if (!member) {
    await io.send(chatId, personalise(read, null), key, { parseMode: 'HTML' });
    return;
  }
  const shown = member.holdings.filter((symbol) => !(member.muted ?? []).includes(symbol));
  const noticed = noticedNames(member, nowOf(io).getTime());
  const priced = [...shown, ...noticed];
  const moves = priced.length ? await describeHoldings(priced).catch(() => []) : [];
  const names = namesBlocks(shown, noticed, (symbol) => moves[priced.indexOf(symbol)] ?? null);
  await io.send(chatId, personalise(read, member, names), key, { parseMode: 'HTML', replyMarkup: rateKeyboard(read.readId, io.appUrl ?? null) });
}

// --- joining -------------------------------------------------------------------------------------

async function join(message: InboundMessage, flow: 'invite' | 'owner', code: string, io: CircleIo): Promise<void> {
  const reply = (text: string, options?: SendTelegramOptions) => io.send(message.chatId, text, `circle:start:${message.updateId}`, options);
  const { config, store } = io;
  const expected = flow === 'owner' ? config.ownerCode : config.inviteCode;
  const guest = flow === 'invite' && validGuestTicket(code, nowOf(io), config.inviteCode, process.env.TELEGRAM_WEBHOOK_SECRET);
  if (!guest && !codeMatches(code, expected)) {
    await reply(flow === 'owner' ? 'That owner link is not one Lyra recognises.' : 'That invite link is not one Lyra recognises, or it has been changed. Ask the person who sent it for a new one.');
    return;
  }
  const existing = await store.getMember(message.chatId);
  if (existing?.removing) {
    await reply(REMOVAL_PENDING);
    return;
  }
  if (existing && (flow === 'invite' || existing.role === 'owner')) {
    if (existing.setup) {
      await reply(welcomeText(existing, await ownerNames(store), shortReadsOn()), { parseMode: 'HTML', replyMarkup: topicKeyboard(existing.topics) });
    } else {
      await reply(`You're already in, ${existing.name || 'friend'}.\nAsk me anything, or send /help.`);
    }
    return;
  }
  if (!existing && (await store.memberCount()) >= config.maxMembers) {
    await reply('The circle is full for now - ask the person who invited you to make room.');
    return;
  }
  const member: CircleMember = existing
    ? { ...existing, role: 'owner' }
    : {
        chatId: message.chatId,
        name: message.firstName.slice(0, 64),
        role: flow === 'owner' ? 'owner' : 'member',
        joinedAt: nowOf(io).toISOString(),
        topics: [],
        holdings: [],
        reads: { morning: true, evening: true },
        paused: false,
      };
  // An upgrade to owner is not a new sign-up.
  if (!existing) member.setup = { awaitingNames: false, at: nowOf(io).toISOString() };
  await store.saveMember(member);
  if (!existing) await linkIdentity('telegram', message.chatId);
  console.info(JSON.stringify({ at: 'circle', event: 'joined', role: member.role, upgraded: Boolean(existing) }));
  await io.setMenu?.(message.chatId, member.role);
  // Sign-up opens on what to follow; sizes, names and which reads come after, each on its own buttons.
  if (!existing) await reply(welcomeText(member, await ownerNames(store), shortReadsOn()), { parseMode: 'HTML', replyMarkup: topicKeyboard(member.topics) });
  if (member.role === 'owner') {
    await io.send(message.chatId, OWNER_TEXT, `circle:owner:${message.updateId}`);
    // Every owner sees every note and can remove anyone, so everyone is told when one is added -
    // a member's next note goes to this person too.
    const name = plainName(member.name, 'Someone');
    await tellOwners(io, `🔑 <b>${name}</b> is now an owner of the circle.`, `circle:new-owner:${message.chatId}:${message.updateId}`, message.chatId);
    const owners = new Set(await store.ownerIds());
    const others = (await store.members()).filter((entry) => !entry.removing && entry.chatId !== message.chatId && !owners.has(entry.chatId)).map((entry) => entry.chatId);
    await Promise.all(others.map((id) => io.send(id, `🔑 ${name} is now also an owner of the circle - owners see the feedback you send (/privacy).`, `circle:new-owner-note:${message.updateId}:${id}`)));
  } else {
    // Keyed by the update, so a member who was removed and comes back is announced again.
    await tellOwners(io, `👋 <b>${plainName(member.name, 'Someone')}</b> joined the circle.`, `circle:joined:${message.chatId}:${message.updateId}`);
  }
}

// --- the rest of sign-up ------------------------------------------------------------------------------

/** How long a bare list of tickers is still read as the answer to "which names do you hold?". */
const NAMES_WAIT_MS = 24 * 60 * 60 * 1000;

function awaitingNames(member: CircleMember, io: CircleIo): boolean {
  return Boolean(member.setup?.awaitingNames) && !member.paused && nowOf(io).getTime() - Date.parse(member.setup!.at) < NAMES_WAIT_MS;
}

/** Names are in (typed or skipped): save, then ask which reads. */
async function askReads(member: CircleMember, key: string, io: CircleIo): Promise<void> {
  await io.store.saveMember({ ...member, setup: { awaitingNames: false, at: nowOf(io).toISOString() } });
  await io.send(member.chatId, READS_QUESTION, key, { replyMarkup: READS_KEYBOARD });
}

/** The end of sign-up: the latest read that really went out, dated, or plainly none yet. */
async function sendFirstRead(member: CircleMember, key: string, io: CircleIo): Promise<void> {
  const read = await io.store.lastRead<ComposedRead>();
  if (!read) {
    await io.send(member.chatId, `Saved. No read has gone out yet - your first arrives ${READ_TIMES}. Ask me anything, any time.`, key);
    return;
  }
  const day = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${read.date}T00:00:00Z`));
  await io.send(member.chatId, `Saved. Here is the latest read, from ${day}, so you can see what arrives. Ask me anything, any time.`, key);
  await readOut('read', member, member.chatId, `${key}:read`, io);
}

// --- what to cover ----------------------------------------------------------------------------------

/** /tickers: what they want covered, saved once per message and capped per day. Nothing here reaches a model. */
async function askForCoverage(text: string, member: CircleMember, message: InboundMessage, io: CircleIo): Promise<string> {
  const asked = parseTickerRequest(text);
  if (!asked.symbols.length && !asked.tiers.length) return 'Send what you want after the command: /tickers PLTR ASTS, or /tickers more small caps';
  // A redelivered update saves nothing twice, and gets the same answer.
  const claim = `update:${message.updateId}`;
  if (!(await io.store.claimOnce(claim, ONCE_TTL))) return REQUEST_LOGGED;
  try {
    return await saveCoverageRequest(asked, member, message, io);
  } catch (error) {
    // Not saved: give the claim back, so Telegram's retry saves it instead of saying it is logged.
    await io.store.releaseOnce(claim).catch(() => undefined);
    throw error;
  }
}

async function saveCoverageRequest(asked: TickerRequest, member: CircleMember, message: InboundMessage, io: CircleIo): Promise<string> {
  const at = nowOf(io).toISOString();
  const earlier = await io.store.requestsFrom(member.chatId);
  const today = new Set(earlier.filter((request) => sydneyDate(Date.parse(request.at)) === sydneyDate(Date.parse(at))).flatMap((request) => request.symbols));
  const symbols = asked.symbols.filter((symbol) => !today.has(symbol)).slice(0, Math.max(0, MAX_SYMBOLS_PER_DAY - today.size));
  if (!symbols.length && !asked.tiers.length) {
    return today.size >= MAX_SYMBOLS_PER_DAY ? `That is ${MAX_SYMBOLS_PER_DAY} tickers today - send more tomorrow.` : 'Already logged today.';
  }
  const base = { readerRef: member.chatId, channel: 'telegram' as const, note: '', sourceId: String(message.updateId), at };
  const requests: StoredRequest[] = [
    ...(symbols.length ? [{ ...base, kind: 'ticker' as const, symbols, tier: null }] : []),
    ...asked.tiers.map((tier) => ({ ...base, kind: 'coverage_tier' as const, symbols: [], tier })),
  ];
  await io.store.addRequests(member.chatId, requests);
  const what = [...symbols, ...asked.tiers.map((tier) => SIZE_TICKS.find((entry) => entry.id === tier)?.label ?? tier)].join(', ');
  return `${what}: ${REQUEST_LOGGED}`;
}

// --- commands --------------------------------------------------------------------------------------

/** The last week's reads, newest first: morning and evening for each Sydney date. */
function recentReadIds(nowMs: number, days = 7): string[] {
  const ids: string[] = [];
  for (let back = 0; back < days; back += 1) {
    const date = sydneyDate(nowMs - back * 86_400_000);
    ids.push(readIdFor('evening', date), readIdFor('morning', date));
  }
  return ids;
}

type MemberCommand = Exclude<CircleCommand, { kind: 'ask' } | { kind: 'stop' } | { kind: 'unknown' }>;

async function runCommand(command: MemberCommand, member: CircleMember, message: InboundMessage, io: CircleIo): Promise<void> {
  const key = `circle:cmd:${message.updateId}`;
  const reply = (text: string, options?: SendTelegramOptions) => io.send(message.chatId, text, key, options);
  const { store } = io;
  const owner = member.role === 'owner';
  switch (command.kind) {
    case 'help':
      // Also gives anyone who joined before the menu existed theirs.
      await io.setMenu?.(message.chatId, member.role);
      await reply(HELP_HTML, { parseMode: 'HTML', replyMarkup: HELP_KEYBOARD });
      return;
    case 'why':
      await reply(whyThisText(member, await onShortReads(member, io)));
      return;
    case 'when':
      await reply(`Reads arrive ${READ_TIMES}${member.paused ? ' - yours are paused until /resume' : ''}.`);
      return;
    case 'privacy':
      await reply(privacyText(await ownerNames(store)));
      return;
    case 'me':
      await reply(meText(member, noticedNames(member, nowOf(io).getTime())), noticingOn() ? { replyMarkup: meKeyboard(member) } : undefined);
      return;
    case 'checkin': {
      if (!checkInOn()) {
        await reply('The check-in is not switched on yet.');
        return;
      }
      const checkIn = member.checkIn ?? { at: nowOf(io).toISOString(), ticks: [] };
      await store.saveMember({ ...member, checkIn });
      await reply(CHECK_IN_TEXT, { replyMarkup: checkInKeyboard(checkIn.ticks) });
      return;
    }
    case 'topics':
      await reply(`You follow: ${topicsLine(member.topics)}. Tap to change, then Done.`, { replyMarkup: topicKeyboard(member.topics) });
      return;
    case 'sizes':
      await reply(SIZES_QUESTION, { replyMarkup: sizeKeyboard(member.capTiers ?? []) });
      return;
    case 'tickers':
      await reply(await askForCoverage(command.text, member, message, io));
      return;
    case 'requests': {
      if (!owner) break;
      const asked = await Promise.all((await store.memberIds()).map((id) => store.requestsFrom(id)));
      await reply(requestsText(tally(asked.flat())));
      return;
    }
    case 'world':
    case 'read': {
      // Slow (the board, their prices): after the 200, once per update.
      if (!(await store.claimOnce(`update:${message.updateId}`, ONCE_TTL))) return;
      const kind = command.kind;
      runLater(io, message.chatId, message.updateId, 'read_out_error', () => readOut(kind, member, message.chatId, `circle:cmd:${message.updateId}`, io));
      return;
    }
    case 'hold': {
      if (!command.symbols.length) {
        await reply(`Send the tickers after the command, the way Yahoo writes them: /hold NVDA CBA.AX 005930.KS${command.rejected.length ? ` (I couldn't read: ${command.rejected.join(', ')})` : ''}`);
        return;
      }
      const holdings = [...new Set([...member.holdings, ...command.symbols])].slice(0, MAX_HOLDINGS);
      // Adding a name again takes the mute off it.
      await store.saveMember({ ...member, holdings, muted: (member.muted ?? []).filter((symbol) => !command.symbols.includes(symbol)) });
      await reply(`Added. Your names: ${holdings.join(', ')}.${command.rejected.length ? ` Not tickers I could read: ${command.rejected.join(', ')}.` : ''} They come first in your reads, and you can ask about them any time.`);
      if (awaitingNames(member, io)) await askReads({ ...member, holdings }, `circle:setup-reads:${message.updateId}`, io);
      return;
    }
    case 'drop': {
      const holdings = member.holdings.filter((symbol) => !command.symbols.includes(symbol));
      await store.saveMember({ ...member, holdings });
      await reply(holdings.length ? `Done. Your names: ${holdings.join(', ')}.` : 'Done - no names left. Add some with /hold NVDA.');
      return;
    }
    case 'forget':
      await store.forgetTurns(message.chatId);
      await store.saveMember({ ...member, asked: [], noticed: [] });
      const database = createSupabaseServiceClient();
      const signup = database ? await forgetEndedSignups(database, message.chatId) : null;
      await reply(['Done - our conversation is wiped. Your topics and names are still here (/me).', signup].filter(Boolean).join(' '));
      return;
    case 'feedback': {
      if (!command.text.trim()) {
        await reply('Write it after the command, like: /feedback the evening read is too long');
        return;
      }
      await recordFeedback(io, { chatId: member.chatId, name: member.name, text: command.text.trim(), via: 'command', readId: null, at: nowOf(io).toISOString(), about: command.about });
      await reply(`Thanks - ${await passedTo(store)}.`);
      return;
    }
    case 'pause':
      await store.saveMember({ ...member, paused: true });
      await countEnding(io, member, 'paused');
      await reply('Paused - no more scheduled reads until you send /resume. You can still ask me anything. (/leave to leave the circle.)');
      return;
    case 'resume':
      if (member.removing) {
        await reply(REMOVAL_PENDING);
        return;
      }
      await store.saveMember({ ...member, paused: false });
      await reply(`Back on - the next read arrives ${READ_TIMES}.`);
      return;
    case 'leave': {
      const lastOwner = owner && (await store.ownerIds()).every((id) => id === member.chatId);
      if (!(await store.removeMember(member.chatId))) {
        await countEnding(io, member, 'stopped');
        await reply('The delete did not go through: Lyra could not delete the database copy of your record. No more scheduled reads will be sent. Send /leave again to finish.');
        return;
      }
      await forgetChatPerson(member.chatId);
      await countEnding(io, member, 'stopped');
      await io.setMenu?.(member.chatId, null);
      await reply(
        `Done - you have left the circle and Lyra has forgotten you: your name, topics, sizes and names, your requests, our chat and your 👍/👎. Feedback notes you sent stay with the owners. The invite link brings you back any time.${lastOwner ? " You were the circle's only owner: notes members send now wait in /feedbacks until someone opens the owner link." : ''}`,
      );
      await tellOwners(io, `${plainName(member.name, 'A member')}${owner ? ' (an owner)' : ''} left the circle.`, `circle:left:${member.chatId}:${message.updateId}`, member.chatId);
      return;
    }
    case 'members':
      if (!owner) break;
      await reply(membersText(await store.members()));
      return;
    case 'feedbacks': {
      if (!owner) break;
      const [notes, ratings, total] = await Promise.all([store.recentFeedback(10), store.ratingCounts(recentReadIds(nowOf(io).getTime())), store.feedbackCount()]);
      await reply(feedbacksHtml(notes, ratings, total), { parseMode: 'HTML' });
      return;
    }
    case 'invite': {
      if (!owner) break;
      const { botUsername, inviteCode, maxMembers } = io.config;
      if (!botUsername || !inviteCode) {
        await reply('Invites are unavailable right now.');
        return;
      }
      // Prefer a guided invite. Preserve direct links for installations without a web front door.
      if (io.appUrl) {
        const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
        if (!secret || !io.appUrl.startsWith('https://')) {
          await reply('Invites are unavailable right now.');
          return;
        }
        const link = new URL('/telegram', io.appUrl);
        link.hash = `join=${issueGuestTicket(nowOf(io), inviteCode, secret)}`;
        await reply(`✉️ Invite a friend\n\nShare privately.\nAnyone with this link can join for the next 7 days, up to ${maxMembers} members.\n\n${link.href}`);
      } else {
        await reply(`Share this link - anyone who opens it joins (up to ${maxMembers} people): https://t.me/${botUsername}?start=c${inviteCode}`);
      }
      return;
    }
    case 'announce': {
      if (!owner) break;
      if (!command.text.trim()) {
        await reply('Write the note after the command: /announce Lyra will be quiet over the holidays');
        return;
      }
      const ids = (await store.members()).filter((entry) => !entry.removing && entry.chatId !== member.chatId).map((entry) => entry.chatId);
      const results = await Promise.all(ids.map((id) => io.send(id, `📣 ${member.name || 'The owner'}: ${command.text.trim()}`, `circle:announce:${message.updateId}:${id}`)));
      await reply(`Sent to ${results.filter((result) => result.status === 'sent' || result.status === 'demo_logged').length} of ${ids.length}.`);
      return;
    }
    case 'kick':
    case 'demote': {
      if (!owner) break;
      const verb = command.kind;
      if (command.index === null && command.name === null) {
        await reply(`Send the number from /members, or the name, after the command: /${verb} 3`);
        return;
      }
      const everyone = membersInOrder(await store.members());
      let target: CircleMember | undefined;
      if (command.index !== null) {
        target = everyone[command.index - 1];
        if (!target) {
          await reply(`There is no member number ${command.index} - send /members for the list.`);
          return;
        }
      } else {
        const wanted = command.name!.toLowerCase();
        const named = everyone.filter((entry) => entry.name.trim().toLowerCase() === wanted);
        if (named.length !== 1) {
          await reply(named.length ? `More than one member is called that - use the number from /members: /${verb} 3` : `No member is called that - send /members for the list.`);
          return;
        }
        target = named[0];
      }
      if (target.chatId === member.chatId) {
        await reply(verb === 'kick' ? "You can't remove yourself - /leave does that." : "You can't demote yourself here - another owner can, or /leave.");
        return;
      }
      const name = plainName(target.name, 'that member');
      if (verb === 'kick') {
        if (!(await store.removeMember(target.chatId))) {
          // Listed again, marked as removed: /kick finds them on the next try and they cannot resume.
          const kept = await store.getMember(target.chatId);
          if (kept) await store.saveMember(kept);
          await reply(`The delete did not go through: Lyra could not delete the database copy of ${name}'s record. They are paused, so no scheduled reads go to them. Send /kick again to finish.`);
          return;
        }
        await forgetChatPerson(target.chatId);
        await io.setMenu?.(target.chatId, null);
        await io.send(target.chatId, "You've been removed from Lyra's circle by one of its owners, and Lyra has forgotten your record and our chat.", `circle:kicked:${message.updateId}`);
        await reply(`Removed ${name}. The same invite link would let them back in - change CIRCLE_INVITE_CODE on the app to keep them out (that removes nobody else).`);
        await tellOwners(io, `${name} was removed from the circle by ${plainName(member.name, 'an owner')}.`, `circle:kick:${message.updateId}`, member.chatId);
        return;
      }
      if (target.role !== 'owner') {
        await reply(`${name} is not an owner.`);
        return;
      }
      await store.saveMember({ ...target, role: 'member' });
      await io.setMenu?.(target.chatId, 'member');
      await io.send(target.chatId, "You're a member of Lyra's circle now, no longer an owner.", `circle:demoted:${message.updateId}`);
      await reply(`${name} is a member now.`);
      await tellOwners(io, `${name} is no longer an owner (changed by ${plainName(member.name, 'an owner')}).`, `circle:demote:${message.updateId}`, member.chatId);
      return;
    }
  }
  await reply(`I don't know that command - send /help, or just ask me in your own words.`);
}

// --- a question, and a note on a read ------------------------------------------------------------------

/**
 * `epoch` is the conversation's epoch when the question ARRIVED: a /forget or /leave sent after it -
 * before or during the answer - wins, and the exchange is not saved back.
 */
async function answer(member: CircleMember, message: Pick<InboundMessage, 'chatId' | 'updateId' | 'replyTo'>, text: string, epoch: number, io: CircleIo, again?: { key: string }): Promise<void> {
  const { store } = io;
  const started = Date.now();
  await io.typing(message.chatId);
  const history = await store.turns(message.chatId, nowOf(io).getTime()).catch(() => []);
  const question = message.replyTo?.kind === 'read' ? `(Replying to the read ${message.replyTo.readId}) ${text}` : text;
  const result = await converse(member, question, history, io.converseDeps ?? liveConverseDeps);
  // A reply with a layout of its own goes in HTML mode; "Ask again" sits under it only when a second try can help.
  const layout = result.html ? { parseMode: 'HTML' as const, ...(result.askAgain ? { replyMarkup: ASK_AGAIN_KEYBOARD } : {}) } : undefined;
  const sent = await io.send(message.chatId, result.html ?? result.text, again?.key ?? `circle:answer:${message.updateId}`, layout);
  if (sent.status === 'sent' || sent.status === 'failed') await io.event?.('question', sent.status === 'sent' ? 'accepted' : 'failed');
  const at = nowOf(io).toISOString();
  const keep = result.outcome !== 'refused' && (await store.epoch(message.chatId)) === epoch && (await store.getMember(message.chatId)) !== null;
  if (keep) {
    await store.appendTurns(message.chatId, [
      { role: 'user', text, at },
      { role: 'lyra', text: result.text, at },
    ]);
    // A second try of the same question is not a second time they asked about its names.
    if (!again) await notice(message, text, io);
  }
  // Counts, outcome and timing only - never the question or the answer.
  console.info(JSON.stringify({ at: 'circle', event: 'answer', outcome: result.outcome, model: result.model, sent: sent.status, ms: Date.now() - started, saved: keep }));
}

/** Count the tickers in a question they asked; offer to add one asked about often. Code only. */
async function notice(message: Pick<InboundMessage, 'chatId' | 'updateId'>, text: string, io: CircleIo): Promise<void> {
  if (!noticingOn()) return;
  // Read again: a /hold or a button may have changed the record while the answer was written.
  const member = await io.store.getMember(message.chatId);
  if (!member) return;
  const { next, offer } = learnFrom(member, tickersAsked(text), nowOf(io).getTime());
  if (!next.asked) return;
  await io.store.saveMember({ ...member, ...next });
  if (offer) await io.send(member.chatId, offerNoticedText(offer), `circle:noticed:${message.updateId}`, { replyMarkup: offerNoticedKeyboard(offer) });
}

// --- groups --------------------------------------------------------------------------------------------

function privatePointer(botUsername: string | null): string {
  return `Questions are answered privately, never in the group - message me directly${botUsername ? ` at @${botUsername}` : ''}.`;
}

async function inGroup(message: InboundMessage, text: string, io: CircleIo): Promise<CircleOutcome> {
  // Only the one group the reads go to. Any other group the bot is added to gets nothing from the circle.
  if (!io.config.groupChatId || message.chatId !== io.config.groupChatId) return NOT_OURS;
  // A reply to the bot here is almost always a question about a read: point to the private chat,
  // rather than let it fall to a flow that would answer in front of everyone.
  if (message.repliesToBot) {
    if (await io.store.claimOnce(`update:${message.updateId}`, ONCE_TTL)) await io.send(message.chatId, privatePointer(io.config.botUsername), `circle:group-reply:${message.updateId}`);
    return HANDLED;
  }
  const command = parseCircleMessage(text);
  if (command.kind !== 'world' && command.kind !== 'read') return NOT_OURS;
  if (!(await io.store.claimOnce(`update:${message.updateId}`, ONCE_TTL))) return HANDLED;
  const kind = command.kind;
  runLater(io, message.chatId, message.updateId, 'group_read_out_error', () => readOut(kind, null, message.chatId, `circle:cmd:${message.updateId}`, io));
  return HANDLED;
}

// --- entry points ------------------------------------------------------------------------------------

export async function handleCircleMessage(message: InboundMessage, io: CircleIo): Promise<CircleOutcome> {
  const text = message.text.trim();
  const startArgs = /^\/start(?:@\S+)?\s+(\S+)/.exec(text)?.[1] ?? '';
  const start = startArgs ? circleStartFlow(startArgs) : null;
  // A /start link the circle does not own (a subscribe or account-pairing link) is the route's, from anyone.
  if (startArgs && !start) return NOT_OURS;
  let isMember = false;
  try {
    if (start) {
      if (message.chatType !== 'private') {
        await io.send(message.chatId, 'Open the invite link in a private chat with me, not in a group.', `circle:start:${message.updateId}`);
        return HANDLED;
      }
      if (!circleIsOn(io.config)) {
        await io.send(message.chatId, NOT_ON, `circle:start:${message.updateId}`);
        return HANDLED;
      }
      await join(message, start.flow, start.code, io);
      return HANDLED;
    }
    if (!circleIsOn(io.config)) return NOT_OURS;
    if (message.chatType !== 'private') return await inGroup(message, text, io);

    const member = await io.store.getMember(message.chatId);
    if (!member) return NOT_OURS;
    isMember = true;

    const command = parseCircleMessage(text);
    // STOP first, however it arrives - typed, or sent with Telegram's Reply on a briefing that says
    // "Reply STOP": the circle's reads pause and the route's stop runs too.
    if (command.kind === 'stop') {
      await io.store.saveMember({ ...member, paused: true, pausedBy: null });
      await countEnding(io, member, 'stopped');
      return { handled: false, stop: { note: CIRCLE_STOPPED } };
    }
    // A command the circle does not know is one of the route's (/status, /mute ...).
    if (command.kind === 'unknown') return NOT_OURS;
    if (member.pausedBy === 'blocked') {
      // Back after blocking the bot: say once why the reads stopped. They stay paused until /resume.
      await io.store.saveMember({ ...member, pausedBy: null });
      await io.send(message.chatId, BLOCKED_NOTE, `circle:unblocked:${message.updateId}`);
    }
    if (command.kind !== 'ask') {
      await runCommand(command, member, message, io);
      return HANDLED;
    }
    // Free text sent with Reply on a briefing's or an alert's feedback buttons is that flow's note.
    if (message.replyTo?.kind === 'feedback') return NOT_OURS;
    // The answer to "which names do you hold?", read by code only: nothing here reaches a model.
    const names = awaitingNames(member, io) && !message.replyTo ? readNamesReply(command.text) : null;
    if (names) {
      if (await io.store.claimOnce(`update:${message.updateId}`, ONCE_TTL)) {
        const key = `circle:setup-reads:${message.updateId}`;
        if (names.kind === 'names') {
          await askReads({ ...member, holdings: names.symbols, muted: (member.muted ?? []).filter((symbol) => !names.symbols.includes(symbol)) }, key, io);
        } else if (names.kind === 'skip') {
          await askReads(member, key, io);
        } else {
          await io.send(member.chatId, unknownNames(names.words), `circle:setup-unknown:${message.updateId}`, { replyMarkup: skipNamesKeyboard(member.holdings) });
        }
      }
      return HANDLED;
    }
    // A question: claimed once (a Telegram redelivery must not be answered twice), then answered
    // after the webhook has returned.
    if (!(await io.store.claimOnce(`update:${message.updateId}`, ONCE_TTL))) return HANDLED;
    const question = command.text;
    const epoch = await io.store.epoch(message.chatId);
    runLater(io, message.chatId, message.updateId, 'answer_error', () => answer(member, message, question, epoch, io));
    return HANDLED;
  } catch (error) {
    if (error instanceof CircleStoreUnavailable) {
      if (start) {
        await io.send(message.chatId, NOT_ON, `circle:start:${message.updateId}`).catch(() => undefined);
        return HANDLED;
      }
      return NOT_OURS;
    }
    // The store did not answer (a dropped connection). A STOP still reaches the route's stop; a
    // command the circle does not know is still the route's. Anything else gets a plain "try
    // again" rather than being handed to the route, which would answer a member as a stranger.
    console.warn(JSON.stringify({ at: 'circle', event: 'store_error', error: error instanceof Error ? error.name : 'unknown' }));
    const command = parseCircleMessage(text);
    if (command.kind === 'stop') {
      return { handled: false, stop: { note: "Lyra couldn't pause your circle reads just now - send STOP again in a minute.", ...(isMember ? {} : { membershipUnknown: true as const }) } };
    }
    // The route's own flows stay the route's: its commands, groups, and a note on a briefing or alert.
    if (command.kind === 'unknown' || message.chatType !== 'private' || message.replyTo?.kind === 'feedback') return NOT_OURS;
    await io.send(message.chatId, STORE_DOWN, `circle:error:${message.updateId}`).catch(() => undefined);
    return HANDLED;
  }
}

/** True when the tap was a circle button (handled here, answered always); false otherwise. */
export async function handleCircleTap(tap: InboundTap, io: CircleIo): Promise<boolean> {
  if (!tap.data.startsWith('cl:')) return false;
  const parsed = parseCircleTap(tap.data);
  try {
    if (!circleIsOn(io.config)) {
      await io.answerTap(tap.id, NOT_ON);
      return true;
    }
    if (!parsed || parsed.kind === 'noted') {
      await io.answerTap(tap.id, parsed ? 'Thanks - /feedback says more.' : undefined);
      return true;
    }
    // A redelivered tap is acted on once.
    if (!(await io.store.claimOnce(`tap:${tap.id}`, ONCE_TTL))) {
      await io.answerTap(tap.id);
      return true;
    }
    const member = await io.store.getMember(tap.fromId);
    if (!member) {
      await io.answerTap(tap.id, 'Join the circle with your invite link first.');
      return true;
    }
    // Buttons change only in the member's own private chat: a tap anywhere else (an old group copy)
    // must never rewrite what other people see.
    const ownChat = tap.chatId === tap.fromId && tap.messageId !== null;
    const at = nowOf(io).toISOString();
    switch (parsed.kind) {
      case 'topic': {
        if (!isCircleTopic(parsed.topic)) break;
        const topics = member.topics.includes(parsed.topic) ? member.topics.filter((topic) => topic !== parsed.topic) : [...member.topics, parsed.topic];
        await io.store.saveMember({ ...member, topics });
        await io.answerTap(tap.id);
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, topicKeyboard(topics));
        return true;
      }
      case 'all_commands':
        // The full list Help had before it was shortened, with an owner's tools under it.
        await io.answerTap(tap.id);
        await io.send(
          member.chatId,
          member.role === 'owner' ? `${HELP_TEXT}\n\n${OWNER_TEXT}` : HELP_TEXT,
          `circle:commands:${tap.id}`,
          io.appUrl?.startsWith('https://') ? { replyMarkup: { inline_keyboard: [[{ text: 'Browse commands', url: new URL('/telegram#commands', io.appUrl).href }]] } } : undefined,
        );
        return true;
      case 'topics_done':
        await io.answerTap(tap.id, 'Saved');
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, { inline_keyboard: [] });
        await io.send(member.chatId, `Got it - ${topicsLine(member.topics)}.\n\n${SIZES_QUESTION}`, `circle:topics-done:${tap.id}`, {
          replyMarkup: sizeKeyboard(member.capTiers ?? []),
        });
        return true;
      case 'size': {
        const tier = SIZE_TICKS.find((entry) => entry.id === parsed.tier)?.id;
        if (!tier) break;
        const chosen = member.capTiers ?? [];
        const capTiers = chosen.includes(tier) ? chosen.filter((id) => id !== tier) : [...chosen, tier];
        await io.store.saveMember({ ...member, capTiers });
        await io.answerTap(tap.id);
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, sizeKeyboard(capTiers));
        return true;
      }
      case 'sizes_done':
        await io.answerTap(tap.id, 'Saved');
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, { inline_keyboard: [] });
        if (member.setup) {
          await io.store.saveMember({ ...member, setup: { awaitingNames: true, at } });
          await io.send(member.chatId, `Saved: ${sizesLine(member.capTiers ?? [])}. ${savedSizesNote(member.capTiers ?? [])}\n\n${namesQuestion(member.holdings)}`, `circle:sizes-done:${tap.id}`, { replyMarkup: skipNamesKeyboard(member.holdings) });
          return true;
        }
        await io.send(
          member.chatId,
          `Saved: ${sizesLine(member.capTiers ?? [])}. ${savedSizesNote(member.capTiers ?? [])} ${member.holdings.length ? '' : 'Add what you hold with /hold NVDA CBA.AX so your names come first. '}Ask me anything, any time.`,
          `circle:sizes-done:${tap.id}`,
        );
        return true;
      case 'noticed_answer': {
        await io.answerTap(tap.id, parsed.add ? 'Added' : 'Noted');
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, { inline_keyboard: [] });
        const noticed = (member.noticed ?? []).filter((entry) => entry.symbol !== parsed.symbol);
        const asked = (member.asked ?? []).filter((entry) => entry.symbol !== parsed.symbol);
        // No keeps it out of the reads too; a yes moves it to their names.
        const holdings = parsed.add ? [...new Set([...member.holdings, parsed.symbol])].slice(0, MAX_HOLDINGS) : member.holdings;
        await io.store.saveMember({ ...member, noticed, asked, holdings });
        return true;
      }
      case 'noticed_clear':
      case 'learning': {
        const on = parsed.kind === 'learning' ? parsed.on : member.learning !== false;
        await io.store.saveMember({ ...member, learning: on, asked: [], noticed: [] });
        await io.answerTap(tap.id, parsed.kind === 'noticed_clear' ? 'Cleared' : on ? 'Noticing is on' : 'Noticing is off');
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, { inline_keyboard: [] });
        return true;
      }
      case 'ask_again': {
        // Nothing travels in the button: the question is the last one they asked in this chat.
        const turns = ownChat ? await io.store.turns(tap.chatId, nowOf(io).getTime()).catch(() => []) : [];
        const last = [...turns].reverse().find((turn) => turn.role === 'user');
        if (!last) {
          await io.answerTap(tap.id, 'Send your question again.');
          return true;
        }
        await io.answerTap(tap.id);
        await io.editMarkup(tap.chatId, tap.messageId!, { inline_keyboard: [] });
        const epoch = await io.store.epoch(tap.chatId);
        runLater(io, tap.chatId, `tap:${tap.id}`, 'answer_error', () => answer(member, { chatId: tap.chatId, updateId: 0, replyTo: null }, last.text, epoch, io, { key: `circle:answer:tap:${tap.id}` }));
        return true;
      }
      case 'fewer_cues':
        await io.store.saveMember({ ...member, fewerCues: true });
        await io.answerTap(tap.id, 'At most one a week now. /checkin turns them off.');
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, { inline_keyboard: [] });
        return true;
      case 'check_in_tick': {
        const ticks = member.checkIn?.ticks ?? [];
        const next = ticks.includes(parsed.item) ? ticks.filter((one) => one !== parsed.item) : [...ticks, parsed.item];
        await io.store.saveMember({ ...member, checkIn: { at, ticks: next } });
        await io.answerTap(tap.id, parsed.item === 'calls' ? 'Noted as interest - not offered yet' : undefined);
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, checkInKeyboard(next));
        return true;
      }
      case 'check_in_done':
        await io.answerTap(tap.id, 'Saved');
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, { inline_keyboard: [] });
        await io.send(member.chatId, 'Saved. Anything else? Send /feedback and your note.', `circle:checkin-done:${tap.id}`);
        return true;
      case 'setup_skip_names':
      case 'setup_reads':
      case 'setup_ok':
      case 'setup_change': {
        if (!member.setup) {
          await io.answerTap(tap.id, 'Sign-up is done. /help shows what you can change.');
          return true;
        }
        await io.answerTap(tap.id, parsed.kind === 'setup_change' ? undefined : 'Saved');
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, { inline_keyboard: [] });
        const key = `circle:setup:${tap.id}`;
        if (parsed.kind === 'setup_skip_names') {
          await askReads(member, key, io);
        } else if (parsed.kind === 'setup_reads') {
          const next = { ...member, reads: { morning: parsed.which !== 'e', evening: parsed.which !== 'm' } };
          await io.store.saveMember(next);
          await io.send(member.chatId, understoodText(next), key, { replyMarkup: UNDERSTOOD_KEYBOARD });
        } else if (parsed.kind === 'setup_change') {
          await io.store.saveMember({ ...member, setup: { awaitingNames: false, at } });
          await io.send(member.chatId, 'No problem - from the top. What do you follow? Tap any, then Done.', key, { replyMarkup: topicKeyboard(member.topics) });
        } else {
          await io.store.saveMember({ ...member, setup: null });
          await sendFirstRead({ ...member, setup: null }, key, io);
        }
        return true;
      }
      case 'rate':
        await io.store.rate(parsed.readId, member.chatId, parsed.rating);
        await io.count?.(parsed.readId, parsed.rating === 'u' ? 'rated_up' : 'rated_down');
        await io.answerTap(tap.id, parsed.rating === 'u' ? 'Thanks!' : 'What was off?');
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, parsed.rating === 'u' ? notedKeyboard(parsed.readId) : whyKeyboard(parsed.readId));
        return true;
      case 'why_this':
        await io.count?.(parsed.readId, 'asked_why');
        await io.answerTap(tap.id);
        await io.send(member.chatId, whyThisText(member, await onShortReads(member, io)), `circle:why-this:${tap.id}`);
        return true;
      case 'mute_menu': {
        const open = member.holdings.filter((symbol) => !(member.muted ?? []).includes(symbol));
        await io.answerTap(tap.id);
        await io.send(
          member.chatId,
          open.length ? 'Which name should your reads leave out?' : 'There is no name to mute. Add the ones you hold with /hold NVDA.',
          `circle:mute-menu:${tap.id}`,
          open.length ? { replyMarkup: muteKeyboard(parsed.readId, open) } : undefined,
        );
        return true;
      }
      case 'mute_name': {
        if (!member.holdings.includes(parsed.symbol)) break;
        await io.store.saveMember({ ...member, muted: [...new Set([...(member.muted ?? []), parsed.symbol])] });
        await io.count?.(parsed.readId, 'muted_name');
        await io.answerTap(tap.id, 'Muted');
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, { inline_keyboard: [] });
        await io.send(member.chatId, `${parsed.symbol} is left out of "Your names" in your reads. /hold ${parsed.symbol} brings it back.`, `circle:muted:${tap.id}`);
        return true;
      }
      case 'why': {
        // One reason per member per read reaches the owners - a member cannot flood them by tapping.
        if (!(await io.store.claimOnce(`why:${parsed.readId}:${member.chatId}`, ONCE_TTL))) {
          await io.answerTap(tap.id, 'Already noted - /feedback says more.');
          return true;
        }
        const label = WHY_REASONS.find((reason) => reason.id === parsed.reason)?.label ?? parsed.reason;
        try {
          await recordFeedback(io, { chatId: member.chatId, name: member.name, text: `Not for me: ${label}`, via: 'rating', readId: parsed.readId, at });
        } catch (error) {
          // Not saved: give the claim back, so trying again works instead of answering "already noted".
          await io.store.releaseOnce(`why:${parsed.readId}:${member.chatId}`).catch(() => undefined);
          throw error;
        }
        const names = await ownerNames(io.store);
        await io.answerTap(tap.id, names.length ? `Noted - passed to ${ownersLabel(names)}. /feedback says more.` : 'Noted - kept for the owners. /feedback says more.');
        if (ownChat) await io.editMarkup(tap.chatId, tap.messageId!, notedKeyboard(parsed.readId));
        return true;
      }
    }
    await io.answerTap(tap.id);
    return true;
  } catch (error) {
    await io.answerTap(tap.id, error instanceof CircleStoreUnavailable ? NOT_ON : 'That did not save - try again in a minute.').catch(() => undefined);
    return true;
  }
}
