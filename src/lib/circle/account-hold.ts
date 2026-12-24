/**
 * Whether a friends read is held back from a chat because the account linked to that chat said so.
 *
 * A friend's chat can also be the Telegram chat of a Lyra account. The friends read used to decide
 * from the friends list alone, and the account read leaves such a chat to the friends read, so an
 * account's stop reached neither. This asks the account, for one chat, at the moment of sending.
 *
 * - No account has this chat as its active Telegram link: nothing to ask, the friends list decides.
 * - The account stopped (Telegram off, everything muted, alerts muted, a timed mute still running,
 *   or the reads switched off, which is what the Stop button under a read does): held, `stopped`.
 * - The account is inside its quiet hours right now: held, `quiet`. A later firing sends it if the
 *   quiet hours have ended by then, as the account read waits for them to end.
 * - Any of it cannot be read: held, `unreadable`. A stop that cannot be read is not taken as "go".
 *
 * It can only make sends fewer.
 */
import { isWithinQuietHours } from '@/lib/notifications/router';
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
  return pref.telegram_enabled === false || pref.mute_all === true || pref.alert_mode === 'muted' || Date.parse(text(pref.muted_until)) > nowMs || !marketReadsOf(profile).on;
}

function quiet(pref: Row, nowMs: number): boolean {
  if (pref.quiet_hours_enabled === false) return false;
  return isWithinQuietHours(new Date(nowMs), hhmm(pref.quiet_start, '22:00'), hhmm(pref.quiet_end, '07:00'), text(pref.timezone) || 'Australia/Sydney');
}

export async function accountHold(client: SupabaseLike, chatId: string, nowMs: number): Promise<AccountHold | null> {
  try {
    const links = await rows(client.from('notification_channels').select('user_id').eq('channel_type', 'telegram').eq('is_active', true).eq('destination', chatId));
    const ids = [...new Set(links.map((row) => text(row.user_id)).filter(Boolean))];
    if (!ids.length) return null;
    const [prefs, profiles] = await Promise.all([
      rows(client.from('user_alert_preferences').select('user_id, telegram_enabled, mute_all, alert_mode, muted_until, quiet_hours_enabled, quiet_start, quiet_end, timezone').in('user_id', ids)),
      rows(client.from('preference_profiles').select('user_id, profile').in('user_id', ids)),
    ]);
    const of = (list: Row[], userId: string): Row => list.find((row) => row.user_id === userId) ?? {};
    // One stopped account is enough: the chat is theirs.
    if (ids.some((userId) => stopped(of(prefs, userId), of(profiles, userId).profile, nowMs))) return 'stopped';
    if (ids.some((userId) => quiet(of(prefs, userId), nowMs))) return 'quiet';
    return null;
  } catch {
    return 'unreadable';
  }
}
