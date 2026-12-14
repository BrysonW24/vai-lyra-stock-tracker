import 'server-only';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface HomeAccount {
  /** An active, verified Telegram chat is linked to this account. */
  telegramConnected: boolean;
  /** Distinct names with a level or a move step switched on; null when signed out or unread. */
  alertNames: number | null;
}

const UNKNOWN: HomeAccount = { telegramConnected: false, alertNames: null };

export interface WatchAlertRow {
  symbol: string;
  target_price: number | null;
  movement_alert_pcts: number[] | null;
  alert_enabled: boolean | null;
}

/** The names that can raise an alert now: the name's own switch on, and a level or a move step the reader has not turned off. */
export function alertNameCount(rows: WatchAlertRow[], prefs: { level_alerts?: boolean | null; watchlist_movement_alerts?: boolean | null } | null): number {
  const levels = prefs?.level_alerts !== false;
  const moves = prefs?.watchlist_movement_alerts !== false;
  return new Set(
    rows
      .filter((row) => row.alert_enabled !== false && ((levels && row.target_price !== null) || (moves && (row.movement_alert_pcts?.length ?? 0) > 0)))
      .map((row) => row.symbol),
  ).size;
}

/** Both reads run on the reader's own session, so row security scopes them; a failed read claims nothing. */
export async function getHomeAccount(): Promise<HomeAccount> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return UNKNOWN;
    const { data: auth } = await supabase.auth.getUser();
    const user = auth.user;
    if (!user) return UNKNOWN;
    const [channel, watched, prefs] = await Promise.all([
      supabase.from('notification_channels').select('id').eq('user_id', user.id).eq('channel_type', 'telegram').eq('is_active', true).eq('is_verified', true).limit(1),
      supabase.from('watchlist_items').select('symbol, target_price, movement_alert_pcts, alert_enabled').eq('user_id', user.id).eq('is_active', true),
      supabase.from('user_alert_preferences').select('*').eq('user_id', user.id).maybeSingle(),
    ]);
    return {
      telegramConnected: !channel.error && (channel.data?.length ?? 0) > 0,
      alertNames: watched.error || prefs.error ? null : alertNameCount((watched.data ?? []) as WatchAlertRow[], prefs.data),
    };
  } catch {
    return UNKNOWN;
  }
}
