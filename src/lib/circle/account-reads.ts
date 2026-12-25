/**
 * The morning and evening reads for accounts that connected Telegram: the same read the circle gets,
 * at the times each person set (Message times), with their own names. SERVER-ONLY. Called by
 * POST /api/circle/broadcast with `audience: 'accounts'` (.github/workflows/account-reads.yml).
 *
 * OFF unless ACCOUNT_READS_ENABLED is exactly '1'.
 *
 * Who gets one: a chat the account confirmed and still has switched on, not muted or snoozed, whose
 * reads are on, at a slot that is due now (their days, their time zone, after quiet hours, never more
 * than three hours late). A chat that is in the circle is left to the circle, so nobody gets the same
 * read twice. Someone who connected before this was switched on is told once first, and their first
 * read is the next one.
 *
 * Once per chat, slot and date: claimed right before the send, given back if the send fails. A board
 * that cannot be read sends nothing and claims nothing, so a later firing tries again.
 *
 * The short reads (short-reads.ts, off unless SHORT_READS_ENABLED=1): when `io.short` is handed in,
 * each person's message is the short composer's, and everything above stays as it is. What a read
 * showed is kept on its history row, so the next one does not show it again. A person whose short
 * read cannot be made gets the older read.
 */
import { BRIEFINGS_ONLY } from '@/lib/notifications/briefing-mode';
import { randomUUID } from 'node:crypto';
import { actionKeyboard, readsStopRow } from '@/lib/notifications/telegram-actions';
import { withProvenTelegram } from '@/lib/notifications/chat-proof';
import { mayHaveArrived } from '@/lib/notifications/delivery-kind';
import type { SendTelegramOptions } from '@/lib/notifications/telegram';
import type { DeliveryRecord } from '@/lib/notifications/types';
import { accountReadsOn, marketReadsOf, saveMarketReads } from '@/lib/preferences/market-reads';
import type { ReadClaims } from './read-claims';
import { normaliseProfile } from '@/lib/preferences/profile';
import { dueSlots, type Due, type Slot } from '@/lib/preferences/schedule';
import { withQuietHours } from '@/lib/preferences/schedule-settings';
import type { SupabaseLike } from '@/lib/subscribe-store';
import type { InstrumentMove, WorldSnapshot } from '@/lib/world/compute';
import type { Headline, IpoListing } from '@/lib/world/news';
import { NOT_ADVICE } from './ui';
import { budgetedWriter } from './personal-budget';
import { delivered as reached, goalCompanyToday, recentReads } from './send-edition';
import { NEW_LOOK, withFullRead, type ShortReads, type ShortReadsIo } from './short-reads';
import { composeRead, hasOwnNote, namesBlocks, noteInputs, ownNoteWriter, personalise, poolNoteWriter, writeOwnNote, type ComposedRead, type NoteWriter } from './reads';
import type { CircleStore } from './store';

export const ANNOUNCEMENT =
  [
    'New: Lyra now sends a morning and an evening read here, at your message times, with your own names in it.',
    'The first one is your next message time.',
    'Turn them off with the button below, or under Settings > Notifications.',
    'Research, not advice.',
  ].join('\n');

export interface AccountReader {
  userId: string;
  chatId: string;
  slots: Due[];
  told: boolean;
  /** Held first, then watched, without the muted ones. */
  names: string[];
  held: string[];
  /** What they asked to hear nothing about, for the market part of a short read. */
  mutedSymbols: string[];
  mutedThemes: string[];
}

export interface AccountReadsIo {
  client: SupabaseLike;
  store: CircleStore;
  /** Where each read's claim is kept. Absent = the cache alone (`store`). See read-claims.ts. */
  claims?: ReadClaims;
  send: (chatId: string, text: string, key: string, options?: SendTelegramOptions) => Promise<DeliveryRecord>;
  snapshot: () => Promise<WorldSnapshot>;
  headlines: () => Promise<Headline[]>;
  ipos: () => Promise<IpoListing[]>;
  holdings: (symbols: string[]) => Promise<Array<InstrumentMove | null>>;
  writer?: NoteWriter;
  ownNoteWriter?: NoteWriter;
  clock?: () => number;
  updatesUrl: string | null;
  /** The app's address, for the link to Settings. */
  appUrl: string;
  count?: (metric: 'accepted' | 'failed' | 'switched_off') => Promise<unknown>;
  /** The short reads, when they are switched on. Absent = today's read for everyone. */
  short?: ShortReadsIo;
}

export interface AccountReadsResult {
  status: 'sent' | 'off' | 'nobody_due' | 'board_unreadable';
  rehearsal: boolean;
  recipients: number;
  delivered: number;
  failed: number;
  blocked: number;
  skipped: number;
  announced: number;
  ownNotes: number;
  /** How many of the delivered reads were the short read (0 while it is switched off). */
  short: number;
  /** Still due when the route ran out of time: a later firing sends them. */
  waiting: number;
}

/** A read claim outlives the slot's three hours of lateness and its date. */
const ONCE_TTL = 3 * 86_400;
/** The route has 60 seconds. */
const PERSONAL_NOTES_WITHIN_MS = 25_000;
const SENDS_WITHIN_MS = 45_000;
const MIN_BOARD = 15;
const MAX_NAMES = 12;

type Row = Record<string, unknown>;

async function rows(query: PromiseLike<unknown>): Promise<Row[]> {
  const { data, error } = (await query) as { data: Row[] | null; error: unknown };
  // A read that failed must not look like "nobody muted", "no names" or "nobody to send to".
  if (error) throw new Error('account_reads_unreadable');
  return data ?? [];
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const hhmm = (value: unknown, fallback: string): string => /^\d{2}:\d{2}/.exec(text(value))?.[0] ?? fallback;

/** Everyone a read could be due for at `nowMs`, with what is due. `forced` asks for one slot now. */
export async function loadAccountReaders(client: SupabaseLike, nowMs: number, forced?: Slot): Promise<AccountReader[]> {
  const channels = await rows(client.from('notification_channels').select('user_id, channel_type, destination, is_active, is_verified').eq('channel_type', 'telegram').eq('is_active', true));
  const ids = [...new Set(channels.map((row) => text(row.user_id)).filter(Boolean))];
  if (!ids.length) return [];
  const [prefs, profiles, positions, watched] = await Promise.all([
    rows(client.from('user_alert_preferences').select('*').in('user_id', ids)),
    rows(client.from('preference_profiles').select('user_id, profile').in('user_id', ids)),
    rows(client.from('portfolio_positions').select('user_id, symbol').eq('is_active', true).in('user_id', ids)),
    rows(client.from('watchlist_items').select('user_id, symbol').eq('is_active', true).in('user_id', ids)),
  ]);
  const byUser = (list: Row[], userId: string) => list.filter((row) => row.user_id === userId);

  const readers: AccountReader[] = [];
  for (const userId of ids) {
    const pref = byUser(prefs, userId)[0] ?? {};
    const until = Date.parse(text(pref.muted_until));
    if (pref.frequency === BRIEFINGS_ONLY || pref.telegram_enabled === false || pref.mute_all || pref.alert_mode === 'muted' || until > nowMs) continue;

    const stored = byUser(profiles, userId)[0]?.profile;
    const reads = marketReadsOf(stored);
    if (!reads.on) continue;

    const schedule = normaliseProfile(stored, nowMs).schedule;
    const ownTimes = Boolean(stored && typeof stored === 'object' && 'schedule' in stored);
    const timed = withQuietHours(
      { ...schedule, timezone: ownTimes ? schedule.timezone : text(pref.timezone) || schedule.timezone },
      { quietHoursEnabled: pref.quiet_hours_enabled !== false, quietStart: hhmm(pref.quiet_start, '22:00'), quietEnd: hhmm(pref.quiet_end, '07:00') },
    );
    const slots = forced ? [{ slot: forced, date: new Date(nowMs).toLocaleDateString('en-CA', { timeZone: timed.timezone }) }] : dueSlots(timed, nowMs);
    if (!slots.length) continue;

    const mine = channels.filter((row) => row.user_id === userId && row.is_verified !== false) as Array<Row & { channel_type: string; destination: string }>;
    const chat = (await withProvenTelegram(client, userId, mine))[0]?.destination;
    if (!chat) continue;

    const muted = new Set((Array.isArray(pref.muted_symbols) ? pref.muted_symbols : []).map(String));
    const symbols = (list: Row[]) => byUser(list, userId).map((row) => text(row.symbol).toUpperCase()).filter((symbol) => symbol && !muted.has(symbol));
    const held = [...new Set(symbols(positions))];
    const themes = (Array.isArray(pref.muted_themes) ? pref.muted_themes : []).map(String);
    readers.push({ userId, chatId: chat, slots, told: reads.toldAt !== null, held, names: [...new Set([...held, ...symbols(watched)])].slice(0, MAX_NAMES), mutedSymbols: [...muted], mutedThemes: themes });
  }
  return readers;
}

/** The read's footer for an account: a typed question is not answered in these chats, so none is invited. */
function accountFooter(updatesUrl: string | null): string {
  const open = updatesUrl ? `🔗 <a href="${updatesUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">Open in Lyra</a>\n` : '';
  return `${open}<i>${NOT_ADVICE}</i>`;
}

const plain = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** Kept for the message history (/account/messages). Only ever written after the message arrived. */
async function keep(client: SupabaseLike, reader: AccountReader, slot: Due, html: string, url: string | null, nowMs: number, shown?: string[]): Promise<void> {
  const key = `market_read:${slot.slot}:${slot.date}:${reader.userId}`;
  const { data, error } = (await client
    .from('notification_events')
    .insert({
      user_id: reader.userId,
      type: 'market_read',
      severity: 'low',
      title: slot.slot === 'morning' ? 'Morning read' : 'Evening read',
      body: plain(html),
      trigger_reason: 'your message times',
      evidence_refs: [],
      relevance_score: 100,
      url,
      // What a short read showed, so the next one does not show it again.
      payload: shown ? { editionKeys: shown } : {},
      dedupe_key: key,
      idempotency_key: randomUUID(),
      created_at: new Date(nowMs).toISOString(),
    })
    .select('id')
    .single()) as { data: { id?: string } | null; error: unknown };
  if (error || !data?.id) {
    console.warn(JSON.stringify({ at: 'account_reads', event: 'history_not_saved' }));
    return;
  }
  await client.from('notification_deliveries').insert({ event_id: data.id, user_id: reader.userId, channel: 'telegram', status: 'sent', idempotency_key: `${data.id}:telegram`, delivered_at: new Date(nowMs).toISOString() });
}

/** True when the reader's own guide already told them about this morning (reader_guide.py). */
async function hadGuide(client: SupabaseLike, userId: string, nowMs: number): Promise<boolean> {
  const recent = await rows(client.from('notification_events').select('dedupe_key').eq('user_id', userId).gte('created_at', new Date(nowMs - 20 * 3_600_000).toISOString()));
  return recent.some((row) => text(row.dedupe_key).startsWith('reader_guide:morning:'));
}

export async function sendAccountReads(nowMs: number, io: AccountReadsIo, options: { rehearsal?: Slot } = {}): Promise<AccountReadsResult> {
  const rehearsal = options.rehearsal;
  const result: AccountReadsResult = { status: 'off', rehearsal: Boolean(rehearsal), recipients: 0, delivered: 0, failed: 0, blocked: 0, skipped: 0, announced: 0, ownNotes: 0, short: 0, waiting: 0 };
  // A rehearsal works with the switch off: it is how the owners see the read before anyone else does.
  if (!rehearsal && !accountReadsOn()) return result;

  const claims: ReadClaims = io.claims ?? io.store;
  const circle = await io.store.members();
  const owners = new Set(await io.store.ownerIds());
  const inCircle = new Set(circle.map((member) => member.chatId));
  const everyone = await loadAccountReaders(io.client, nowMs, rehearsal);
  // Rehearsals go to the owners' own connected accounts, and nowhere else.
  const due = everyone.filter((reader) => (rehearsal ? owners.has(reader.chatId) : !inCircle.has(reader.chatId)));
  if (!due.length) return { ...result, status: 'nobody_due' };

  const clock = io.clock ?? Date.now;
  const startedAt = clock();
  const stopRow = readsStopRow();
  type Composed = { read: ComposedRead; snapshot: WorldSnapshot; headlines: Headline[]; ipos: IpoListing[]; short: ShortReads | null } | null;
  const makeRead = async (kind: Slot): Promise<Composed> => {
    const snapshot = await io.snapshot();
    if (snapshot.moves.length < MIN_BOARD) return null;
    const [headlines, ipos] = await Promise.all([io.headlines().catch(() => [] as Headline[]), kind === 'morning' ? io.ipos().catch(() => [] as IpoListing[]) : Promise.resolve([] as IpoListing[])]);
    const read = await composeRead({ kind, nowMs, snapshot, headlines, ipos, updatesUrl: io.updatesUrl }, io.writer ?? poolNoteWriter);
    // The short reads, when switched on: read what everyone shares, once. A failure here means today's read.
    const short = io.short ? await io.short.prepare(kind, nowMs, { snapshot, headlines }).catch(() => null) : null;
    return { read: { ...read, footer: accountFooter(io.updatesUrl) }, snapshot, headlines, ipos, short };
  };
  // One attempt per slot and firing, kept whether it worked or not: what everyone shares is never tried again for each person.
  const composed = new Map<Slot, Promise<Composed>>();
  const compose = (kind: Slot): Promise<Composed> => {
    const made = composed.get(kind) ?? makeRead(kind);
    composed.set(kind, made);
    return made;
  };

  let unreadableBoard = false;
  const symbols = [...new Set(due.flatMap((reader) => reader.names))];
  let priceOf: Map<string, InstrumentMove | null> | null = null;
  const prices = async () => {
    if (!priceOf) {
      const moves = symbols.length ? await io.holdings(symbols).catch(() => symbols.map(() => null)) : [];
      priceOf = new Map(symbols.map((symbol, index) => [symbol, moves[index] ?? null] as const));
    }
    return priceOf;
  };
  const own = budgetedWriter(io.ownNoteWriter ?? io.writer ?? ownNoteWriter, io.store, nowMs);

  // `copy.unsent` is the claim of a copy that has not been handed to Telegram yet, and null from the moment it is.
  const sendTo = async (reader: AccountReader, copy: { unsent: string | null }) => {
    for (const slot of reader.slots) {
      if (clock() - startedAt > SENDS_WITHIN_MS) {
        result.waiting += 1;
        continue;
      }
      const claim = `account-read:${slot.slot}:${slot.date}:${reader.chatId}`;
      const keySuffix = rehearsal ? `:${nowMs}` : '';

      if (!rehearsal && !reader.told) {
        // Claims the slot too, so the announcement is the only message about it.
        if (!(await claims.claimOnce(claim, ONCE_TTL))) continue;
        // No step stands between this claim and its send, so it is never one to give back.
        const told = await io.send(reader.chatId, ANNOUNCEMENT, `account-reads:told:${reader.userId}`, { userId: reader.userId, replyMarkup: { inline_keyboard: [stopRow] } });
        if (told.status === 'sent' || told.status === 'demo_logged') {
          result.announced += 1;
          reader.told = true;
          await saveMarketReads(io.client, reader.userId, { toldAt: new Date(nowMs).toISOString() });
        } else {
          result.failed += 1;
          if (!mayHaveArrived(told)) await claims.releaseOnce(claim);
        }
        // Their first read is the next slot, not this one.
        break;
      }
      if (!rehearsal && slot.slot === 'morning' && (await hadGuide(io.client, reader.userId, nowMs))) {
        result.skipped += 1;
        continue;
      }
      const ready = await compose(slot.slot);
      if (!ready) {
        unreadableBoard = true;
        continue;
      }
      if (!rehearsal && !(await claims.claimOnce(claim, ONCE_TTL))) {
        result.skipped += 1;
        continue;
      }
      if (!rehearsal) copy.unsent = claim;
      result.recipients += 1;
      const moveOf = await prices();
      const names = namesBlocks(reader.names, [], (symbol) => moveOf.get(symbol) ?? null);
      const holdings = reader.held.flatMap((symbol) => {
        const move = moveOf.get(symbol);
        return move ? [{ symbol, move }] : [];
      });
      // Their short read, from what their reads of the past week showed and when the last one went.
      const past = ready.short ? await recentReads(io.client, reader.userId, nowMs).catch(() => []) : [];
      const before = ready.short ? (await reached(io.client, past)).filter((read) => Date.parse(read.created_at ?? '') < nowMs) : [];
      const goalCompany = ready.short ? (await goalCompanyToday(io.client, reader.userId, nowMs)).filter((symbol) => !reader.names.includes(symbol)) : [];
      const mine =
        ready.short?.for({
          holdings: reader.held,
          watched: reader.names.filter((symbol) => !reader.held.includes(symbol)),
          mutedSymbols: [...reader.mutedSymbols, ...goalCompany],
          mutedThemes: reader.mutedThemes,
          previous: new Set(before.flatMap((read) => read.payload?.editionKeys ?? [])),
          lastRead: before.length ? Date.parse(before[0]!.created_at!) : null,
        }) ?? null;
      let note: string | null = null;
      if (!mine && hasOwnNote({ topics: [], holdings }) && clock() - startedAt <= PERSONAL_NOTES_WITHIN_MS) {
        note = (await writeOwnNote(slot.slot, noteInputs(ready.snapshot, ready.headlines, ready.ipos), { topics: [], holdings }, own).catch(() => null))?.text ?? null;
      }
      if (note) result.ownNotes += 1;
      const label = rehearsal ? '🧪 <b>Rehearsal</b> - only owners see this.\n\n' : '';
      // Said once, to a person whose earlier reads were the older ones.
      const first = mine && before.length && !before.some((read) => read.payload?.editionKeys) ? `${NEW_LOOK}\n\n` : '';
      const html = label + (mine ? first + mine.html : personalise(note ? { ...ready.read, note } : ready.read, { topics: [] }, names));
      const keyboard = mine && ready.short ? withFullRead(actionKeyboard(null), ready.short.fullReadUrl) : actionKeyboard(io.updatesUrl);
      copy.unsent = null;
      const sent = await io.send(reader.chatId, html, `account-read:${slot.slot}:${slot.date}:${reader.userId}${keySuffix}`, {
        userId: reader.userId,
        parseMode: 'HTML',
        replyMarkup: { inline_keyboard: [...keyboard.inline_keyboard, stopRow] },
      });
      if (sent.status === 'sent' || sent.status === 'demo_logged') {
        result.delivered += 1;
        if (mine) result.short += 1;
        if (!rehearsal) {
          await io.count?.('accepted');
          await keep(io.client, reader, slot, html, mine && ready.short ? ready.short.fullReadUrl : io.updatesUrl, nowMs, mine?.keys);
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
          // A read that may have arrived keeps its claim: the next firing must not send it again.
          if (!mayHaveArrived(sent)) await claims.releaseOnce(claim);
        }
      }
    }
  };

  // One person's failure is theirs alone: everyone after them is still sent to. What was handed to Telegram
  // keeps its claim, so no later firing sends it again; a copy that failed before that is given back.
  let failure: { error: unknown } | null = null;
  let stopped = 0;
  for (const reader of due) {
    const copy: { unsent: string | null } = { unsent: null };
    try {
      await sendTo(reader, copy);
    } catch (error) {
      failure ??= { error };
      stopped += 1;
      if (copy.unsent) await claims.releaseOnce(copy.unsent).catch(() => undefined);
    }
  }
  if (failure) {
    // Counts only. The run still ends as an error, so the scheduled job goes red.
    console.warn(JSON.stringify({ at: 'account_reads', event: 'people_failed', people: stopped, ...result }));
    throw failure.error;
  }
  return { ...result, status: unreadableBoard && !result.delivered && !result.announced ? 'board_unreadable' : 'sent' };
}
