import 'server-only';
import { limitFromRow } from '@/lib/fall-limit';
import { monthWords } from '@/lib/goal-chart';
import { marketPictures, type MarketPictures } from '@/lib/goal-pictures';
import { readUsMarketHistory } from '@/lib/market/us-market-history';
import { nobodySignedIn } from '@/lib/auth/sign-in-check';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** The last month a history holds, as YYYY-MM-01. */
function lastMonthOf(firstMonth: string, count: number): string {
  const months = Number(firstMonth.slice(0, 4)) * 12 + Number(firstMonth.slice(5, 7)) - 1 + count - 1;
  return `${Math.floor(months / 12)}-${String((months % 12) + 1).padStart(2, '0')}-01`;
}

/**
 * What cards 5 and 6 say, with the last month the history holds ("Oct 2026"), or null when the market history has
 * never been read. Only worked-out years leave here: the months stay on the server (see us-market-history.ts).
 */
export async function readMarketPictures(): Promise<{ market: MarketPictures; lastMonth: string } | null> {
  const history = await readUsMarketHistory();
  const market = history ? marketPictures(history) : null;
  return history && market ? { market, lastMonth: monthWords(lastMonthOf(history.firstMonth, history.moves.length)) } : null;
}

export type FallLimitRead = { state: 'set'; pct: number } | { state: 'none' | 'unread' };

/**
 * The signed-in reader's own fall limit (account_fall_limits), on their own session so row access holds it to their
 * row. `unread` is a read that failed or a row that makes no sense: never "none set", and never a guessed figure.
 */
export async function readFallLimit(): Promise<FallLimitRead> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { state: 'none' };
    const { data: session, error: sessionError } = await supabase.auth.getUser();
    if (!session.user) return { state: nobodySignedIn(sessionError) ? 'none' : 'unread' };
    const { data, error } = await supabase.from('account_fall_limits').select('limit_pct').eq('user_id', session.user.id).maybeSingle();
    if (error) return { state: 'unread' };
    if (!data) return { state: 'none' };
    const pct = limitFromRow(data);
    return pct === null ? { state: 'unread' } : { state: 'set', pct };
  } catch {
    return { state: 'unread' };
  }
}
