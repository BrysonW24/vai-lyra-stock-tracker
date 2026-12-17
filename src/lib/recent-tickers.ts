/**
 * The tickers a reader recently opened or searched, newest first and one line each - symbols only,
 * never typed words. With an account they are the ticker_open / ticker_search rows of
 * interaction_events, written only while the reader's "keep what you open and ask" switch is on and
 * pruned by the database (migration 111). On Solo they stay in this browser. Nothing goes to any
 * other service.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { captureOn } from './twin/consent';

export interface RecentTicker {
  symbol: string;
  how: 'viewed' | 'searched';
  at: string;
}

export const RECENT_EVENT_TYPES = ['ticker_open', 'ticker_search'] as const;
export const LOCAL_RECENT_KEY = 'lyra.recent.tickers.v1';
const LOCAL_KEEP = 30;
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;

const SYMBOL = /^[A-Z0-9][A-Z0-9.\-]{0,11}$/;
export const isTickerSymbol = (value: unknown): value is string => typeof value === 'string' && SYMBOL.test(value);

function latestEach(entries: RecentTicker[], limit: number): RecentTicker[] {
  const newest = [...entries].sort((a, b) => b.at.localeCompare(a.at));
  return newest.filter((entry, i) => newest.findIndex((other) => other.symbol === entry.symbol) === i).slice(0, limit);
}

/**
 * For the chat, with the reader's own session. An empty list when the switch is off or nothing was
 * kept; null when it could not be read, so a caller never says "you have looked at nothing".
 */
export async function recentTickers(client: SupabaseClient, userId: string, limit = 10, nowMs = Date.now()): Promise<RecentTicker[] | null> {
  const settings = await client.from('user_settings').select('twin_capture_enabled').eq('user_id', userId).maybeSingle();
  if (settings.error) return null;
  if (!captureOn(settings.data)) return [];
  const { data, error } = await client
    .from('interaction_events')
    .select('event_type, entity_id, created_at')
    .eq('user_id', userId)
    .eq('entity_type', 'ticker')
    .in('event_type', [...RECENT_EVENT_TYPES])
    .gt('created_at', new Date(nowMs - KEEP_MS).toISOString())
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) return null;
  const entries = (data ?? []).flatMap((row: Record<string, unknown>): RecentTicker[] =>
    isTickerSymbol(row.entity_id)
      ? [{ symbol: row.entity_id, how: row.event_type === 'ticker_search' ? 'searched' : 'viewed', at: String(row.created_at) }]
      : [],
  );
  return latestEach(entries, limit);
}

const LOCAL_OFF_KEY = 'lyra.recent.off';

/** Solo's own switch: on until the reader turns it off in this browser. */
export function localRecentOn(): boolean {
  try {
    return window.localStorage.getItem(LOCAL_OFF_KEY) !== '1';
  } catch {
    return false;
  }
}

export function setLocalRecentOn(on: boolean): void {
  try {
    if (on) window.localStorage.removeItem(LOCAL_OFF_KEY);
    else window.localStorage.setItem(LOCAL_OFF_KEY, '1');
  } catch {
    /* storage unavailable - nothing is kept anyway */
  }
}

export function clearLocalRecent(): void {
  try {
    window.localStorage.removeItem(LOCAL_RECENT_KEY);
  } catch {
    /* storage unavailable - nothing was kept */
  }
}

/** Solo: what this browser kept. */
export function loadLocalRecent(limit = 10, nowMs = Date.now()): RecentTicker[] {
  if (typeof window === 'undefined') return [];
  try {
    const held: unknown = JSON.parse(window.localStorage.getItem(LOCAL_RECENT_KEY) ?? '[]');
    if (!Array.isArray(held)) return [];
    const live = (held as RecentTicker[]).filter((entry) => isTickerSymbol(entry?.symbol) && nowMs - Date.parse(entry.at) < KEEP_MS);
    return latestEach(live, limit);
  } catch {
    return [];
  }
}

export function saveLocalRecent(symbol: string, how: RecentTicker['how'], nowMs = Date.now()): void {
  if (typeof window === 'undefined' || !isTickerSymbol(symbol) || !localRecentOn()) return;
  try {
    const next = latestEach([{ symbol, how, at: new Date(nowMs).toISOString() }, ...loadLocalRecent(LOCAL_KEEP, nowMs)], LOCAL_KEEP);
    window.localStorage.setItem(LOCAL_RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable - nothing is kept */
  }
}
