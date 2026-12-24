/**
 * Whether a friends read is held back from a chat because the account linked to that chat said so.
 *
 * A friend's chat can also be the Telegram chat of a Lyra account. The friends read used to decide
 * from the friends list alone, and the account read leaves such a chat to the friends read, so an
 * account's stop reached neither. This asks the account, for one chat, at the moment of sending.
 *
 * - The account is the one that confirmed the chat and still has it switched on (`pairedAccountForChat`:
 *   the proof first, then that account's active link). A signed-in person can write a link row with any
 *   chat id themselves, so a link with no proof says nothing about the chat.
 * - No such account: nothing to ask, the friends list decides.
 * - The account stopped (everything muted, alerts muted, a timed mute still running, or the reads
 *   switched off, which is what the Stop button under a read does): held, `stopped`. The stored
 *   Telegram flag is NOT read: false is only its default, and the person's own settings screen shows
 *   Telegram on whenever the link is active. The active link decides; a real disconnect removes it.
 * - The account is inside its quiet hours right now: held, `quiet`. A later firing sends it if the
 *   quiet hours have ended by then, as the account read waits for them to end.
 * - Any of it cannot be read: `unreadable`. `holdWithMemory` then answers from the last lookup
 *   that worked (kept three days in the shared store: which chats had stopped, nothing else), so a
 *   database fault does not cost every friend their read. Only with no such answer either is the
 *   copy held, and the caller makes that visible.
 *
 * It can only make sends fewer.
 */
import { isWithinQuietHours } from '@/lib/notifications/router';
import { pairedAccountForChat } from '@/lib/notifications/telegram-pairing';
import { marketReadsOf } from '@/lib/preferences/market-reads';
import type { SupabaseLike } from '@/lib/subscribe-store';

export type AccountHold = 'stopped' | 'quiet' | 'unreadable';

type Row = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const hhmm = (value: unknown, fallback: string): string => /^\d{2}:\d{2}/.exec(text(value))?.[0] ?? fallback;

async function rows(query: PromiseLike<unknown>): Promise<Row[]> {
  const { data, error } = (await query) as { data: Row[] | null; error: unknown };
  if (error) throw new Error('account_hold_unreadable');
  return data ?? [];
}

function stopped(pref: Row, profile: unknown, nowMs: number): boolean {
  return pref.mute_all === true || pref.alert_mode === 'muted' || Date.parse(text(pref.muted_until)) > nowMs || !marketReadsOf(profile).on;
}

function quiet(pref: Row, nowMs: number): boolean {
  if (pref.quiet_hours_enabled === false) return false;
  return isWithinQuietHours(new Date(nowMs), hhmm(pref.quiet_start, '22:00'), hhmm(pref.quiet_end, '07:00'), text(pref.timezone) || 'Australia/Sydney');
}

export async function accountHold(client: SupabaseLike, chatId: string, nowMs: number): Promise<AccountHold | null> {
  try {
    let unreadable = false;
    const account = await pairedAccountForChat(client, chatId, () => (unreadable = true));
    if (unreadable) return 'unreadable';
    if (!account) return null;
    const { userId } = account;
    const [prefs, profiles] = await Promise.all([
      rows(client.from('user_alert_preferences').select('user_id, mute_all, alert_mode, muted_until, quiet_hours_enabled, quiet_start, quiet_end, timezone').eq('user_id', userId)),
      rows(client.from('preference_profiles').select('user_id, profile').eq('user_id', userId)),
    ]);
    const pref = prefs[0] ?? {};
    if (stopped(pref, profiles[0]?.profile, nowMs)) return 'stopped';
    return quiet(pref, nowMs) ? 'quiet' : null;
  } catch {
    return 'unreadable';
  }
}

/** What the hold check needs of the shared store. CircleStore is one. */
export interface StopMemory {
  rememberStop(chatId: string, stopped: boolean): Promise<void>;
  lastKnownStop(chatId: string): Promise<boolean | null>;
}

/**
 * The hold check with a memory. A lookup that works is the answer, and is remembered. When the
 * database cannot be read, the last remembered answer stands in: a chat that had stopped is held, any
 * other chat is sent as before (quiet hours are not remembered). `unreadable` is answered only when
 * there is no remembered answer either.
 */
export function holdWithMemory(client: SupabaseLike, memory: StopMemory) {
  return async (chatId: string, nowMs: number): Promise<AccountHold | null> => {
    const hold = await accountHold(client, chatId, nowMs);
    if (hold !== 'unreadable') {
      await memory.rememberStop(chatId, hold === 'stopped').catch(() => undefined);
      return hold;
    }
    const known = await memory.lastKnownStop(chatId).catch(() => null);
    if (known === null) return 'unreadable';
    return known ? 'stopped' : null;
  };
}
