import 'server-only';
import { watchMoveSteps } from '@/lib/watchlist-rule';
import { WATCHLIST_ALERTS_SENT } from '@/lib/notifications/watchlist-sending';
import { BRIEFINGS_ONLY } from '@/lib/notifications/briefing-mode';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';
import { alertFactsFromRow, alertStatus, levelHold, type AlertStatusRow, type AlertStatusWord, type LevelHold } from '@/lib/alert-status';
import { withProvenTelegram } from '@/lib/notifications/chat-proof';
import { createSupabaseServerClient, createSupabaseServiceClient } from '@/lib/supabase/server';

export interface HomeAccount {
  /** An active, verified Telegram chat is linked to this account. Null when the channel is unknown. */
  telegramConnected: boolean | null;
  /** The switches already read with alert settings. A connection alone proves no schedule. */
  telegramSummary?: { daily: boolean; weekly: boolean; instant: boolean; muted: boolean; alerts?: AlertStatusWord };
  /**
   * The reader's alerts as the worker would send them now: switched off, muted, or on for this many
   * distinct names. Null when signed out or when any of it could not be read: no count is guessed.
   * `levels` is there while the scanner sends no moves: the count is then of price levels alone, and this
   * says why it is 0.
   */
  alerts: { state: 'off' } | { state: 'muted' } | { state: 'briefs' } | { state: 'on'; names: number; levels?: 'on' | 'none' | 'off' | 'muted' } | null;
}

const UNKNOWN: HomeAccount = { telegramConnected: null, alerts: null };

export interface WatchAlertRow {
  symbol: string;
  target_price: number | null;
  /** Null means the default steps, as the worker reads it (supabase_repo.load_watchlist_items). */
  movement_alert_pcts?: number[] | null;
  /** Steps the name was already past when its list widened; the worker drops them (migration 113). */
  move_steps_already_past?: number[] | null;
}

export interface AlertPrefsRow {
  alerts_enabled?: boolean | null;
  mute_all?: boolean | null;
  muted_until?: string | null;
  digest_enabled?: boolean | null;
  weekly_digest_enabled?: boolean | null;
  alert_mode?: string | null;
  frequency?: string | null;
  level_alerts?: boolean | null;
  watchlist_movement_alerts?: boolean | null;
  /**
   * The names the reader turned off, where the app and the Telegram buttons save them (migration 051,
   * /api/notifications, telegram-actions). The router drops every alert about one of these names.
   */
  muted_symbols?: string[] | null;
}

export interface NameMuteRow {
  symbol: string;
  is_muted?: boolean | null;
  muted_until?: string | null;
}

/**
 * The same gates the worker and the router apply before a watched name's level or move alert goes
 * out (workers/stock_scanner/alert_engine.should_send_alert_to_user, setup-status readAlertHealth):
 * alerts switched off, every alert muted, the level or move kind switched off, the name turned off
 * by the reader (`muted_symbols`, matched without regard to capitals, as the router does), or the name
 * muted until a later time in the older per-name table, which the worker still honours. Held names'
 * automatic alerts are not counted: they are not set by the reader. Nor is a name with only move steps
 * while the scanner sends no moves.
 */
export function alertsNow(rows: WatchAlertRow[], prefs: AlertPrefsRow | null, mutes: NameMuteRow[], now = new Date(), movesSent = WATCHLIST_ALERTS_SENT): NonNullable<HomeAccount['alerts']> {
  if (prefs?.alerts_enabled === false) return { state: 'off' };
  const snoozed = prefs?.muted_until && Date.parse(prefs.muted_until) > now.getTime();
  if (prefs?.mute_all || snoozed || prefs?.alert_mode === 'muted') return { state: 'muted' };
  // Briefs only stops every alert about a name, a level the reader set too.
  if (prefs?.frequency === BRIEFINGS_ONLY) return { state: 'briefs' };
  const levels = prefs?.level_alerts !== false;
  const moves = movesSent && prefs?.watchlist_movement_alerts !== false;
  const key = (symbol: string) => symbol.trim().toUpperCase();
  const muted = new Set([
    ...(Array.isArray(prefs?.muted_symbols) ? prefs.muted_symbols : []).filter((symbol): symbol is string => typeof symbol === 'string').map(key),
    ...mutes.filter((row) => row.is_muted && row.muted_until && Date.parse(row.muted_until) > now.getTime()).map((row) => key(row.symbol)),
  ]);
  const names = new Set(
    rows
      .filter((row) => !muted.has(key(row.symbol)) && ((levels && row.target_price !== null) || (moves && watchMoveSteps(row).length > 0)))
      .map((row) => row.symbol),
  );
  if (movesSent) return { state: 'on', names: names.size };
  const set = rows.some((row) => row.target_price !== null);
  return { state: 'on', names: names.size, levels: names.size ? 'on' : !set ? 'none' : levels ? 'muted' : 'off' };
}

type AccountClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

async function telegramConnected(supabase: AccountClient, userId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('notification_channels')
    .select('id').eq('user_id', userId).eq('channel_type', 'telegram').eq('is_active', true).eq('is_verified', true).limit(1);
  return error || !data ? null : data.length > 0;
}

/** Updates only needs the channel, so it never loads the reader's watchlist or preferences. */
export async function getTelegramConnected(): Promise<boolean | null> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data } = await supabase.auth.getUser();
    return data.user ? await telegramConnected(supabase, data.user.id) : null;
  } catch {
    return null;
  }
}

const NOT_KNOWN: { hold: LevelHold | null; off: string[] } = { hold: null, off: [] };

/**
 * Why a level this reader sets sends no alert, and the names whose alerts they turned off. `hold` is null when an
 * alert is sent, and when that could not be read. A place counts as connected as the sender counts it (dispatch.ts).
 */
export async function getLevelHold(): Promise<{ hold: LevelHold | null; off: string[] }> {
  try {
    const supabase = await createSupabaseServerClient();
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;
    if (!supabase || !user) return NOT_KNOWN;
    const [prefs, chats, phones] = await Promise.all([
      supabase.from('user_alert_preferences').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('notification_channels').select('channel_type, destination, is_verified').eq('user_id', user.id).eq('is_active', true),
      supabase.from('push_subscriptions').select('id').eq('user_id', user.id).eq('is_active', true).limit(1),
    ]);
    if (prefs.error) return NOT_KNOWN;
    const row = prefs.data as (AlertStatusRow & AlertPrefsRow) | null;
    const off = (row?.muted_symbols ?? []).map((symbol) => symbol.toUpperCase());
    const hold = levelHold(row, DEFAULT_NOTIFICATION_PREFERENCES);
    if (hold || chats.error || phones.error || phones.data?.length) return { hold, off };
    const usable = (chats.data ?? []).filter((chat) => chat.destination && chat.is_verified !== false);
    const reached = await withProvenTelegram(createSupabaseServiceClient(), user.id, usable);
    return { hold: reached.length ? null : 'nowhere', off };
  } catch {
    return NOT_KNOWN;
  }
}

/** Every read runs on the reader's own session, so row security scopes it; a failed read claims nothing. */
export async function getHomeAccount(): Promise<HomeAccount> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return UNKNOWN;
    const { data: auth } = await supabase.auth.getUser();
    const user = auth.user;
    if (!user) return UNKNOWN;
    const [channel, watched, prefs, mutes] = await Promise.all([
      telegramConnected(supabase, user.id),
      // Every column, as the worker reads it: a database without migration 113 still answers.
      supabase.from('watchlist_items').select('*').eq('user_id', user.id).eq('is_active', true),
      supabase.from('user_alert_preferences').select('*').eq('user_id', user.id).maybeSingle(),
      // Older, time-limited mutes. Nothing in the app writes this table now: a name turned off is in prefs.muted_symbols.
      supabase.from('ticker_alert_preferences').select('symbol, is_muted, muted_until').eq('user_id', user.id),
    ]);
    const unread = watched.error || prefs.error || mutes.error;
    const preferences = prefs.data as AlertPrefsRow | null;
    const alerts = unread ? null : alertsNow((watched.data ?? []) as WatchAlertRow[], preferences, (mutes.data ?? []) as NameMuteRow[]);
    const summary = channel && alerts ? {
      daily: preferences?.digest_enabled ?? DEFAULT_NOTIFICATION_PREFERENCES.dailyDigest,
      weekly: preferences?.weekly_digest_enabled ?? DEFAULT_NOTIFICATION_PREFERENCES.weeklyDigest,
      instant: preferences?.alerts_enabled ?? DEFAULT_NOTIFICATION_PREFERENCES.instantAlerts,
      muted: alerts.state === 'muted',
      // The header's and Notifications' word for the same row (src/lib/alert-status.ts).
      alerts: alertStatus(alertFactsFromRow(preferences as AlertStatusRow | null, DEFAULT_NOTIFICATION_PREFERENCES)).word,
    } : undefined;
    return { telegramConnected: channel, alerts, telegramSummary: summary };
  } catch {
    return UNKNOWN;
  }
}
