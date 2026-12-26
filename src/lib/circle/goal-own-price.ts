/**
 * The closing price of a holding a person added themselves. SERVER-ONLY.
 *
 * The scan prices such a name for its owner alone, in their own `portfolio_signal_overlay` rows, and it never enters
 * the shared price tables. So it is read for one account at a time, always by that account's id, and only where the
 * shared prices have none. The row is the bar's own close and time; its currency is the stock's saved one, which has
 * to be the currency it trades in, or there is no price.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildContextCard, defaultDeps, type ContextCard, type ContextCardDeps } from '@/lib/ai/context-card';
import { tradingCurrency } from '@/lib/fx';
import type { SupabaseLike } from '@/lib/subscribe-store';

export type OwnBar = { close: number; candle_time: string };

async function first<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T | null> {
  const { data, error } = await query;
  return !error && Array.isArray(data) ? ((data[0] as T | undefined) ?? null) : null;
}

/** The newest bar in this account's own rows, or the newest one before a time. Null when there is none to use. */
export async function ownBar(client: SupabaseLike, userId: string, symbol: string, before?: string): Promise<OwnBar | null> {
  const currency = tradingCurrency(symbol);
  if (!userId || !currency) return null;
  let bars = client.from('portfolio_signal_overlay').select('current_price,candle_time').eq('user_id', userId).eq('symbol', symbol);
  if (before) bars = bars.lt('candle_time', before);
  const [stock, bar] = await Promise.all([
    first<{ currency: string | null; scan_timeframe: string | null }>(client.from('stock_tickers').select('currency,scan_timeframe').eq('symbol', symbol).limit(1)),
    first<{ current_price: number | string | null; candle_time: string }>(bars.order('candle_time', { ascending: false }).limit(1)),
  ]);
  const close = Number(bar?.current_price ?? NaN);
  // A daily bar is stamped at its start, so its time does not say when its market closed.
  if (!bar || !(close > 0) || stock?.currency !== currency || stock?.scan_timeframe !== '1h') return null;
  return { close, candle_time: bar.candle_time };
}

/** Lyra's own card of an account for the goal's total, with that account's own prices where the shared ones have none. */
export function goalCard(client: SupabaseClient, userId: string, deps: ContextCardDeps = defaultDeps): Promise<ContextCard> {
  return buildContextCard(client, userId, { ...deps, ownPrice: (symbol) => ownBar(client, userId, symbol) });
}
