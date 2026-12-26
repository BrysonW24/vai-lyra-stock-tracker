import 'server-only';
import { addDays } from '@/lib/goal';
import type { LoggedBuy } from '@/lib/goal-lots';
import { fetchAllRows } from '@/lib/supabase/paging';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type BuyRow = { id: string; symbol: string; currency: string | null; quantity_delta: number | string; fill_price: number | string; traded_on: string | null; created_at: string };

/**
 * The signed-in reader's purchases logged since a day, on their own session so row access holds them to their own rows.
 * Null when they could not all be read: never "none".
 */
export async function readBuysSince(since: string): Promise<LoggedBuy[] | null> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const userId = auth.user.id;
    // A purchase is logged on or after its day, so nothing logged before then is one made since.
    const loggedFrom = `${addDays(since, -1) ?? since}T00:00:00Z`;
    const logs = await fetchAllRows<BuyRow>((from, to) =>
      supabase.from('user_trade_logs').select('id, symbol, currency, quantity_delta, fill_price, traded_on, created_at').eq('user_id', userId).eq('status', 'applied').eq('side', 'buy').gte('created_at', loggedFrom).order('id').range(from, to),
    );
    if (!logs.complete) return null;
    // One with no currency or no day is left with its holding: nothing says what to count it from.
    return logs.rows.flatMap((row) => (row.currency && row.traded_on ? [{ symbol: row.symbol, currency: row.currency, day: row.traded_on.slice(0, 10), shares: Number(row.quantity_delta), price: Number(row.fill_price) }] : []));
  } catch {
    return null;
  }
}
