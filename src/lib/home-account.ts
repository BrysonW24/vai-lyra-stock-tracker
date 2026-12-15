import 'server-only';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface HomeAccount {
  /** An active, verified Telegram chat is linked to this account. */
  telegramConnected: boolean;
  /**
   * The reader's alerts as the worker would send them now: switched off, muted, or on for this many
   * distinct names. Null when signed out or when any of it could not be read: no count is guessed.
   */
  alerts: { state: 'off' } | { state: 'muted' } | { state: 'on'; names: number } | null;
}

const UNKNOWN: HomeAccount = { telegramConnected: false, alerts: null };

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
  alert_mode?: string | null;
  level_alerts?: boolean | null;
  watchlist_movement_alerts?: boolean | null;
}

export interface NameMuteRow {
  symbol: string;
  is_muted?: boolean | null;
  muted_until?: string | null;
}

/** The worker's default move steps (migration default), used when a row has none saved. */
const DEFAULT_MOVE_STEPS = [-15, -10, -5, 5, 10, 15];

/**
 * The same gates the worker and the router apply before a watched name's level or move alert goes
 * out (workers/stock_scanner/alert_engine.should_send_alert_to_user, setup-status readAlertHealth):
 * alerts switched off, every alert muted, the level or move kind switched off, the name muted until
 * a later time. Held names' automatic alerts are not counted: they are not set by the reader.
 */
export function alertsNow(rows: WatchAlertRow[], prefs: AlertPrefsRow | null, mutes: NameMuteRow[], now = new Date()): NonNullable<HomeAccount['alerts']> {
  if (prefs?.alerts_enabled === false) return { state: 'off' };
  if (prefs?.mute_all || prefs?.alert_mode === 'muted') return { state: 'muted' };
  const levels = prefs?.level_alerts !== false;
  const moves = prefs?.watchlist_movement_alerts !== false;
  const muted = new Set(
    mutes.filter((row) => row.is_muted && row.muted_until && Date.parse(row.muted_until) > now.getTime()).map((row) => row.symbol),
  );
  const steps = (row: WatchAlertRow) =>
    (row.movement_alert_pcts ?? DEFAULT_MOVE_STEPS).filter((step) => !(row.move_steps_already_past ?? []).includes(step));
  const names = new Set(
    rows
      .filter((row) => !muted.has(row.symbol) && ((levels && row.target_price !== null) || (moves && steps(row).length > 0)))
      .map((row) => row.symbol),
  );
  return { state: 'on', names: names.size };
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
      supabase.from('notification_channels').select('id').eq('user_id', user.id).eq('channel_type', 'telegram').eq('is_active', true).eq('is_verified', true).limit(1),
      // Every column, as the worker reads it: a database without migration 113 still answers.
      supabase.from('watchlist_items').select('*').eq('user_id', user.id).eq('is_active', true),
      supabase.from('user_alert_preferences').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('ticker_alert_preferences').select('symbol, is_muted, muted_until').eq('user_id', user.id),
    ]);
    const unread = watched.error || prefs.error || mutes.error;
    return {
      telegramConnected: !channel.error && (channel.data?.length ?? 0) > 0,
      alerts: unread
        ? null
        : alertsNow((watched.data ?? []) as WatchAlertRow[], prefs.data as AlertPrefsRow | null, (mutes.data ?? []) as NameMuteRow[]),
    };
  } catch {
    return UNKNOWN;
  }
}
