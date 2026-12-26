/**
 * Sends the one goal message a day. SERVER-ONLY.
 *
 * OFF unless GOAL_MESSAGE_ENABLED is exactly '1', and while GOAL_RULE_STANDS (goal-message.ts) the switch reaches the owners alone. .github/workflows/goal-message.yml rings the app; the app reads,
 * writes (goal-note.ts) and sends. It goes at 10am in Sydney, every day, which is after the US close all year, and
 * never after midday: a message that late would arrive beside the midday read.
 *
 * It goes to a person who set a goal and confirmed their Telegram chat, unless they turned it off, muted Lyra or are
 * in their quiet hours. "Briefs only" does not stop it: it is sent on a schedule and is not an alert about a stock.
 *
 * Once a day for an account, whatever chats it has and however often the job runs: the claim is taken just before the
 * send, and given back only when the message cannot have arrived. A monthly amount whose day has passed is claimed the
 * same way, so it is said once and never again.
 *
 * This repository is public, so its logs are: counts and outcomes only, never a person, a figure or a company.
 */
import { randomUUID } from 'node:crypto';
import { DEPOSIT_COLUMNS, depositToAsk, monthsFromRows, type DepositDue } from '@/lib/goal-deposits';
import { GOAL_COLUMNS, planFromRow, type SavedGoal } from '@/lib/goal-input';
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import { readProvenChatIds } from '@/lib/notifications/chat-proof';
import { isWithinQuietHours } from '@/lib/notifications/router';
import type { SendTelegramOptions } from '@/lib/notifications/telegram';
import { goalStopRow } from '@/lib/notifications/telegram-actions';
import type { PhotoOutcome, SendPhotoOptions } from '@/lib/notifications/telegram-photo';
import { visibleText } from '@/lib/notifications/telegram-templates';
import type { DeliveryRecord } from '@/lib/notifications/types';
import { GOAL_RULE_STANDS, goalMessageOf, goalSwitchOn } from '@/lib/preferences/goal-message';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { themeOf } from './briefing-edition';
import { goalIdeas, ownCompanies, type GoalIdeaRows } from './goal-ideas';
import { composeGoalNote, GOAL_PATH, isWeekend, REPEAT_DAYS, type GoalNoteInput, type GoalPicture, type GoalSet, type Idea, type PracticeLink } from './goal-note';
import type { ReadClaims } from './read-claims';
import { rows } from './read-sources';
import { recentReads } from './send-edition';

/** Minutes past midnight in Sydney. */
const FROM = 10 * 60;
const UNTIL = 12 * 60;
/** Before this, a firing that could not read the companies leaves the message to the next one. */
const LAST_WAIT = 10 * 60 + 30;
const DAY_MS = 86_400_000;
const ONCE_TTL = 3 * 86_400;
/** Longer than a month can stay the latest one whose day has passed. */
const DEPOSIT_TTL = 70 * 86_400;
/**
 * The route has 60 seconds, and a claim is taken before anything is sent, so nobody may be begun too late to
 * finish. One reader can need their reads, 4 seconds to draw, 6 for the picture and, after a slow refusal, 8 for
 * the words and 8 more for a plain-text retry: about half a minute.
 */
const SENDS_WITHIN_MS = 25_000;
const PHOTO_WITHIN_MS = 6_000;
/** The most Telegram takes under a picture, counted once the markup is read. */
const CAPTION_LIMIT = 1_024;

const FIRST = '<i>New: one message a day about the goal you set.\nThe button below stops it.</i>';
const REHEARSAL = '🧪 <b>Rehearsal</b> - only owners see this.';

export interface GoalSendIo {
  client: SupabaseLike;
  claims: Pick<ReadClaims, 'claimOnce' | 'releaseOnce'>;
  /** The owners' chats. It is told who is connected, for the way that knows an owner by their account (goal-checks.ts). */
  ownerIds: (connected: Connected[]) => Promise<string[]>;
  send: (chatId: string, text: string, key: string, options?: SendTelegramOptions) => Promise<DeliveryRecord>;
  /**
   * The two below put a picture above the message on a day with a company. Without both, or when the picture
   * cannot be drawn or Telegram refuses it, the message goes as words alone, as it always has.
   */
  picture?: (picture: GoalPicture) => Promise<Uint8Array | null>;
  sendPhoto?: (chatId: string, png: Uint8Array, caption: string, options?: SendPhotoOptions) => Promise<PhotoOutcome>;
  /** What the companies are chosen from, read once for everyone. */
  ideaRows: (ms: number, date: string) => Promise<GoalIdeaRows>;
  standing: (userId: string, plan: SavedGoal, date: string, priceSource: string | null) => Promise<GoalSet['standing']>;
  practice: PracticeLink;
  appUrl: string;
  /** For the tests of what follows it. The app never passes this. */
  ruleStands?: boolean;
  clock?: () => number;
  count?: (metric: 'accepted' | 'failed' | 'switched_off') => Promise<unknown>;
}

/**
 * Why no owner is due: their chat is not connected or not confirmed, no goal is saved, the goal's currency is not
 * saved, they muted it or are in quiet hours, their account confirmed more than one chat, or the chats that are
 * connected are not an owner's. `chats_unread`: which chats they confirmed could not be read.
 * `sent_today`: the same, but today's message had already arrived.
 */
export type NotDue = 'no_chat' | 'chats_unread' | 'sent_today' | 'no_goal' | 'no_currency' | 'muted' | 'several_chats' | 'not_owner';

/** An account with a Telegram chat: `chats` are the ones it confirmed as its own, and `notDue` why it gets no message now. */
export interface Connected {
  userId: string;
  chats: string[];
  notDue?: NotDue;
}

export interface GoalSendResult {
  status: 'sent' | 'off' | 'rule_stands' | 'too_early' | 'too_late' | 'nobody_due' | 'ideas_unreadable';
  rehearsal: boolean;
  recipients: number;
  delivered: number;
  failed: number;
  blocked: number;
  skipped: number;
  /** How many of the delivered ones showed a company. */
  ideas: number;
  /** How many of the delivered ones went with a picture. */
  pictures: number;
  /** What the companies are chosen from could not be read, so nobody was shown one. */
  ideasUnread: boolean;
  /** Not reached before the route ran out of time: a later firing sends them. */
  waiting: number;
  /** How many people's saved goal makes no sense, so their message has no standing or was not made. Counted at every firing. */
  goalsUnclear: number;
  /** How many people could not be written to because their confirmed chats could not be read. */
  chatsUnread: number;
  /** For the app's own log: with `rule_stands` on a real send, why the owner got none; with `sent`, that a goal makes no sense. */
  why?: NotDue | 'goal_unclear';
}

interface GoalReader {
  userId: string;
  /** Every chat this account confirmed, in a fixed order. The message goes to one of them. */
  chats: string[];
  /** Null when the saved goal could not be read. */
  plan: SavedGoal | null;
  mutedSymbols: Set<string>;
  mutedThemes: Set<string>;
}

type Row = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
const hhmm = (value: unknown, fallback: string): string => /^\d{2}:\d{2}/.exec(text(value))?.[0] ?? fallback;
const sydneyDay = (ms: number): string => new Date(ms).toLocaleDateString('en-CA', { timeZone: SYDNEY });
const orNull = <T>(work: Promise<T>): Promise<T | null> => work.catch(() => null);

function sydneyMinutes(ms: number): number {
  const [hours, minutes] = new Date(ms).toLocaleTimeString('en-GB', { timeZone: SYDNEY, hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
  return hours! * 60 + minutes!;
}

/** A goal that is an amount and nothing else, as it was set before a date and a monthly amount could be: it has no path. */
const amountAlone = (targetValue: number, currency: string, today: string): SavedGoal => ({ kind: 'amount', targetValue, targetDate: null, startAmount: 0, startDate: today, monthlyAddition: 0, additionDay: 1, currency });

/** Whether today's message is in their history. One that cannot be read is not taken to have arrived. */
async function hadToday(client: SupabaseLike, userId: string, date: string): Promise<boolean> {
  const sent = await orNull(rows(client.from('notification_events').select('id').eq('user_id', userId).eq('dedupe_key', `goal_message:${date}`).limit(1)));
  return Boolean(sent?.length);
}

/** Everyone who set a goal, confirmed a Telegram chat and can be written to now. `leftOut` gets why each other connected account is not here. */
async function loadGoalReaders(client: SupabaseLike, nowMs: number, rehearsal: boolean, leftOut: Map<string, { why: NotDue; chats: string[] }>): Promise<GoalReader[]> {
  const channels = await rows<Row>(client.from('notification_channels').select('user_id, channel_type, destination, is_active, is_verified').eq('channel_type', 'telegram').eq('is_active', true));
  const connected = [...new Set(channels.map((row) => text(row.user_id)).filter(Boolean))];
  if (!connected.length) return [];
  const leave = (userId: string, why: NotDue) => leftOut.set(userId, { why, chats: channels.filter((row) => row.user_id === userId).map((row) => text(row.destination)) });
  for (const userId of connected) leave(userId, 'no_goal');
  const [plans, amounts] = await Promise.all([
    rows<Row>(client.from('account_goals').select(`user_id, ${GOAL_COLUMNS}`).in('user_id', connected)),
    rows<Row>(client.from('operator_profiles').select('user_id, goal_target_amount').in('user_id', connected)),
  ]);
  const planned = new Set(plans.map((plan) => text(plan.user_id)));
  const alone = amounts.filter((row) => !planned.has(text(row.user_id)) && Number(row.goal_target_amount) > 0);
  const ids = [...planned, ...alone.map((row) => text(row.user_id))];
  if (!ids.length) return [];
  const currencies = alone.length ? await rows<Row>(client.from('profiles').select('id, base_currency').in('id', alone.map((row) => text(row.user_id)))) : [];
  const goals = [
    ...plans.map((row) => ({ userId: text(row.user_id), plan: planFromRow(row) })),
    ...alone.flatMap((row) => {
      const userId = text(row.user_id);
      const currency = text(currencies.find((profile) => profile.id === userId)?.base_currency).toUpperCase();
      // An amount in no known currency cannot be told.
      if (/^[A-Z]{3}$/.test(currency)) return [{ userId, plan: amountAlone(Number(row.goal_target_amount), currency, sydneyDay(nowMs)) }];
      leave(userId, 'no_currency');
      return [];
    }),
  ];
  const [prefs, profiles] = await Promise.all([
    rows<Row>(client.from('user_alert_preferences').select('*').in('user_id', ids)),
    rows<Row>(client.from('preference_profiles').select('user_id, profile').in('user_id', ids)),
  ]);

  const readers: GoalReader[] = [];
  for (const { userId, plan } of goals) {
    leave(userId, 'muted');
    const pref = prefs.find((row) => row.user_id === userId) ?? {};
    if (pref.telegram_enabled === false || pref.mute_all || pref.alert_mode === 'muted' || Date.parse(text(pref.muted_until)) > nowMs) continue;
    if (!goalMessageOf(profiles.find((row) => row.user_id === userId)?.profile).on) continue;
    const quiet = pref.quiet_hours_enabled !== false && isWithinQuietHours(new Date(nowMs), hhmm(pref.quiet_start, '22:00'), hhmm(pref.quiet_end, '07:00'), text(pref.timezone) || SYDNEY);
    if (quiet && !rehearsal) continue;
    leave(userId, 'no_chat');
    const mine = channels.filter((row) => row.user_id === userId && row.is_verified !== false) as Array<Row & { channel_type: string; destination: string }>;
    const proven = await readProvenChatIds(client, userId);
    if (!proven && mine.length) leave(userId, (await hadToday(client, userId, sydneyDay(nowMs))) ? 'sent_today' : 'chats_unread');
    const chats = mine.map((row) => String(row.destination)).filter((chatId) => proven?.has(chatId)).sort();
    if (!chats.length) continue;
    leftOut.delete(userId);
    readers.push({ userId, chats, plan, mutedSymbols: new Set(list(pref.muted_symbols)), mutedThemes: new Set(list(pref.muted_themes)) });
  }
  return readers;
}

/** The goal messages of the last four weeks: whether there were any, and the keys of what they showed with the day each went out. */
async function pastGoalMessages(client: SupabaseLike, userId: string, nowMs: number): Promise<{ any: boolean; keys: NonNullable<GoalNoteInput['past']> }> {
  const sent = await rows<{ created_at: string; payload: { editionKeys?: string[] } | null }>(
    client.from('notification_events').select('created_at,payload').eq('user_id', userId).eq('type', 'goal_message').gte('created_at', new Date(nowMs - (REPEAT_DAYS + 1) * DAY_MS).toISOString()).limit(100),
  );
  return { any: sent.length > 0, keys: sent.flatMap((event) => (event.payload?.editionKeys ?? []).map((key) => ({ key, on: sydneyDay(Date.parse(event.created_at)) }))) };
}

/** What the reads they had today already showed. */
async function shownToday(client: SupabaseLike, userId: string, nowMs: number, date: string): Promise<string[]> {
  const reads = await recentReads(client, userId, nowMs);
  return reads.filter((read) => read.created_at && sydneyDay(Date.parse(read.created_at)) === date).flatMap((read) => read.payload?.editionKeys ?? []);
}

/** The monthly amount to say once, or null. One that cannot be read is not said. */
async function owedDeposit(client: SupabaseLike, reader: GoalReader, date: string): Promise<DepositDue | null> {
  if (!reader.plan) return null;
  const kept = await orNull(rows(client.from('account_deposits').select(DEPOSIT_COLUMNS).eq('user_id', reader.userId)));
  const months = kept && monthsFromRows(kept);
  return months ? depositToAsk(reader.plan, months, date) : null;
}

/** Kept for their message history, and so that no later message shows the same company. Only after it arrived. */
async function keep(io: GoalSendIo, reader: GoalReader, date: string, html: string, note: { idea: string | null; keys: string[] }, nowMs: number): Promise<void> {
  const { data, error } = (await io.client
    .from('notification_events')
    .insert({
      user_id: reader.userId,
      type: 'goal_message',
      severity: 'low',
      title: 'Goal message',
      body: visibleText(html),
      trigger_reason: 'your goal, once a day',
      evidence_refs: [],
      symbol: note.idea,
      relevance_score: 100,
      url: new URL(GOAL_PATH, io.appUrl).href,
      payload: { editionKeys: note.keys },
      dedupe_key: `goal_message:${date}`,
      idempotency_key: randomUUID(),
      created_at: new Date(nowMs).toISOString(),
    })
    .select('id')
    .single()) as { data: { id?: string } | null; error: unknown };
  if (error || !data?.id) {
    console.warn(JSON.stringify({ at: 'goal_message', event: 'history_not_saved' }));
    return;
  }
  await io.client.from('notification_deliveries').insert({ event_id: data.id, user_id: reader.userId, channel: 'telegram', status: 'sent', idempotency_key: `${data.id}:telegram`, delivered_at: new Date(nowMs).toISOString() });
}

/** The last firing of the day is at 00:32 UTC (goal-message.yml), summer and winter. One that starts late still counts. */
const isLastFiring = (nowMs: number): boolean => {
  const at = new Date(nowMs);
  return at.getUTCHours() < 12 && at.getUTCHours() * 60 + at.getUTCMinutes() >= 32;
};

/**
 * Whether the scheduled job should page because somebody's message could not be made or sent: true at the day's last
 * firing, false while a later one tries again, and undefined when nothing went wrong. Only this reaches the job's log.
 */
export function goalPage(told: Pick<GoalSendResult, 'goalsUnclear' | 'chatsUnread' | 'why'>, nowMs: number): boolean | undefined {
  return told.goalsUnclear > 0 || told.chatsUnread > 0 || told.why === 'chats_unread' ? isLastFiring(nowMs) : undefined;
}

export async function sendGoalMessages(nowMs: number, io: GoalSendIo, options: { rehearsal?: boolean } = {}): Promise<GoalSendResult> {
  const rehearsal = options.rehearsal === true;
  const result: GoalSendResult = { status: 'off', rehearsal, recipients: 0, delivered: 0, failed: 0, blocked: 0, skipped: 0, ideas: 0, pictures: 0, ideasUnread: false, waiting: 0, goalsUnclear: 0, chatsUnread: 0 };
  if (!rehearsal && !goalSwitchOn()) return result;
  // While the rule stands the switch turns the daily message on for the owners alone, while it is tested: the
  // same accounts a rehearsal goes to. Nobody else gets one by any path, and no rehearsal runs.
  const ownersOnly = io.ruleStands ?? GOAL_RULE_STANDS;
  if (ownersOnly && rehearsal) return { ...result, status: 'rule_stands' };
  // A rehearsal works with the switch off and at any hour: it is how the owners see the message before anyone else does.
  if (!rehearsal) {
    const minutes = sydneyMinutes(nowMs);
    if (minutes < FROM) return { ...result, status: 'too_early' };
    if (minutes >= UNTIL) return { ...result, status: 'too_late' };
  }

  const leftOut = new Map<string, { why: NotDue; chats: string[] }>();
  const everyone = await loadGoalReaders(io.client, nowMs, rehearsal, leftOut);
  const clock = io.clock ?? Date.now;
  const startedAt = clock();
  // Only a confirmed chat is ever named as an account's own.
  const connected = (): Connected[] => [...everyone.map(({ userId, chats }) => ({ userId, chats })), ...[...leftOut].map(([userId, { why }]) => ({ userId, chats: [], notDue: why }))];
  const owners = rehearsal || ownersOnly ? new Set((await io.ownerIds(connected())).filter(Boolean)) : null;
  const due = everyone.flatMap((reader) => {
    const chatId = reader.chats.find((chat) => !owners || owners.has(chat));
    return chatId ? [{ ...reader, chatId }] : [];
  });
  result.chatsUnread = [...leftOut.values()].filter(({ why, chats }) => why === 'chats_unread' && (!owners || chats.some((chatId) => owners.has(chatId)))).length;
  result.goalsUnclear = due.filter(({ plan }) => !plan).length;
  if (result.goalsUnclear) result.why = 'goal_unclear';
  if (!due.length) {
    if (!ownersOnly) return { ...result, status: 'nobody_due' };
    const theirs = [...leftOut.values()].find(({ chats }) => chats.some((chatId) => owners!.has(chatId)));
    return { ...result, status: 'rule_stands', why: theirs?.why ?? (everyone.length || leftOut.size ? 'not_owner' : 'no_chat') };
  }

  const date = sydneyDay(nowMs);
  const shared = await io.ideaRows(nowMs, date);
  const ideas = goalIdeas(shared);
  // At a weekend no company is shown, so there is nothing to have failed to read.
  result.ideasUnread = ideas === null && !isWeekend(date);
  if (result.ideasUnread && !rehearsal && sydneyMinutes(nowMs) < LAST_WAIT) return { ...result, status: 'ideas_unreadable' };

  const sendTo = async (reader: (typeof due)[number], unsent: string[]) => {
    const { plan, userId, chatId } = reader;
    const names = (table: string) => rows<{ symbol: string | null }>(io.client.from(table).select('symbol').eq('user_id', userId).eq('is_active', true).limit(1000)).then((found) => found.flatMap((row) => row.symbol ?? []));
    const [held, watched, past, shown, standing, owed] = await Promise.all([
      orNull(names('portfolio_positions')),
      orNull(names('watchlist_items')),
      orNull(pastGoalMessages(io.client, userId, nowMs)),
      orNull(shownToday(io.client, userId, nowMs, date)),
      plan ? orNull(io.standing(userId, plan, date, shared.priceSource)) : null,
      owedDeposit(io.client, reader, date),
    ]);
    const allowed = (idea: Idea) => !reader.mutedSymbols.has(idea.symbol) && !themeOf(idea.symbol).some((theme) => reader.mutedThemes.has(theme));
    const input: GoalNoteInput = {
      date,
      goal: plan ? { state: 'set', kind: plan.kind, target: plan.targetValue, currency: plan.currency, by: plan.targetDate, standing } : { state: 'unread' },
      // Only people who set a goal are ever written to, so nobody is asked to set one.
      invited: null,
      own: held && watched && shared.companies ? ownCompanies(held, watched, shared.companies) : null,
      ideas: ideas?.filter(allowed) ?? null,
      past: past?.keys ?? null,
      shown,
    };
    const plainNote = composeGoalNote(input, io.appUrl, io.practice);
    if (!plainNote) {
      // A goal that makes no sense has its own count.
      if (plan) result.skipped += 1;
      return;
    }
    const claim = async (key: string, ttl: number) => {
      if (!(await io.claims.claimOnce(key, ttl))) return false;
      unsent.push(key);
      return true;
    };
    // By the person and not the chat: someone with two chats still gets one message.
    if (!rehearsal && !(await claim(`goal-message:${date}:${userId}`, ONCE_TTL))) {
      result.skipped += 1;
      return;
    }
    // When nobody can say whether it was said before, it is left out and the message still goes.
    const deposit = owed && (rehearsal || (await claim(`goal-deposit:${owed.month}:${userId}`, DEPOSIT_TTL).catch(() => false))) ? owed : null;
    const note = (deposit && composeGoalNote({ ...input, deposit }, io.appUrl, io.practice)) || plainNote;
    result.recipients += 1;

    const lead = rehearsal ? REHEARSAL : past?.any === false ? FIRST : '';
    const html = [lead, note.text].filter(Boolean).join('\n\n');
    const open = note.button?.url.startsWith('https://') ? [[note.button]] : [];
    const replyMarkup = { inline_keyboard: [...open, goalStopRow()] };
    // The words under a picture, when they fit under one with the line that leads them.
    const under = note.caption ? [lead, note.caption].filter(Boolean).join('\n\n') : null;
    const png = under && note.picture && io.picture && io.sendPhoto && visibleText(under).length <= CAPTION_LIMIT ? await io.picture(note.picture).catch(() => null) : null;
    // From here the message may have arrived, whatever goes wrong next.
    const claimed = unsent.splice(0);
    const photo = png ? await io.sendPhoto!(chatId, png, under!, { parseMode: 'HTML', replyMarkup, timeoutMs: PHOTO_WITHIN_MS }).catch((): PhotoOutcome => ({ status: 'unknown', errorMessage: 'telegram sendPhoto failed' })) : null;
    // A picture Telegram refused did not arrive, so the whole message goes as words. One with no clear answer may
    // have arrived, so nothing is sent after it.
    const sent: Pick<DeliveryRecord, 'status' | 'errorMessage' | 'failureKind'> =
      photo?.status === 'sent' ? { status: 'sent' }
      : photo?.status === 'unknown' ? { status: 'failed', failureKind: 'unknown', errorMessage: photo.errorMessage }
      : await io.send(chatId, html, `goal-message:${date}:${userId}${rehearsal ? `:${nowMs}` : ''}`, { userId, parseMode: 'HTML', replyMarkup });
    if (sent.status === 'sent' || sent.status === 'demo_logged') {
      result.delivered += 1;
      if (note.idea) result.ideas += 1;
      if (photo?.status === 'sent') result.pictures += 1;
      if (!rehearsal) {
        await io.count?.('accepted');
        await keep(io, reader, date, html, note, nowMs);
      }
    } else if (sent.status === 'suppressed') {
      result.skipped += 1;
    } else if (/sendMessage 403\b/.test(sent.errorMessage ?? '')) {
      // They blocked the bot. The claim is kept: trying again in half an hour helps nobody.
      result.blocked += 1;
      if (!rehearsal) await io.count?.('switched_off');
    } else {
      result.failed += 1;
      if (!rehearsal) {
        await io.count?.('failed');
        // No clear answer may be a message that arrived, so it is not sent again, with delivery recovery on or off.
        if ((sent.failureKind ?? 'unknown') !== 'unknown') for (const key of claimed) await io.claims.releaseOnce(key);
      }
    }
  };

  // One person's failure is theirs alone: everyone after them is still sent to.
  let failure: { error: unknown } | null = null;
  let stopped = 0;
  for (const reader of due) {
    if (clock() - startedAt > SENDS_WITHIN_MS) {
      result.waiting += 1;
      continue;
    }
    const unsent: string[] = [];
    try {
      await sendTo(reader, unsent);
    } catch (error) {
      failure ??= { error };
      stopped += 1;
      for (const key of unsent) await io.claims.releaseOnce(key).catch(() => undefined);
    }
  }
  if (failure) {
    // Counts only. The run still ends as an error, so the scheduled job goes red.
    console.warn(JSON.stringify({ at: 'goal_message', event: 'people_failed', people: stopped, ...result }));
    throw failure.error;
  }
  return { ...result, status: 'sent' };
}
