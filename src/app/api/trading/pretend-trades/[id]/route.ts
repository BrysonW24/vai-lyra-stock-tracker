import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { CLOSES_SOURCE, paidLines, type PaidLines } from '@/lib/trading/did-it-pay';
import { readPretendTrade, type PretendTradeRead } from '@/lib/trading/pretend-trades';
import { cleanBars } from '@/lib/world/compute';
import { fetchDailyBars } from '@/lib/world/fetch';

export const dynamic = 'force-dynamic';

/**
 * One pretend trade for its own page. `lines` are the share and its index fund, a change a trading day from the
 * day the price paid is from: null when the daily closes could not be read, and the page then says so.
 */
export type PretendTradeReply =
  | (Extract<PretendTradeRead, { state: 'ready' }> & { lines: PaidLines | null; source: string })
  | { state: 'not_found' | 'failed' | 'signed_out' };

const answer = (body: PretendTradeReply) =>
  NextResponse.json(body, { status: body.state === 'failed' ? 503 : 200, headers: { 'Cache-Control': 'private, no-store' } });

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const closesOf = async (symbol: string | null) => {
  if (!symbol) return null;
  const bars = await fetchDailyBars(symbol);
  return bars ? cleanBars(bars) : null;
};

/**
 * One signed-in person's own pretend trade, never saved anywhere. The address holds the trade's id only: no
 * stock and no person. A sign-in that could not be checked is a failed read, never "nobody is signed in".
 * The daily closes are read after the trade, for its own share and fund only, so nothing is fetched for a
 * visitor or for an id that is not theirs. "No such trade of yours" answers 200 with its state, as the list's
 * route does for "none": the page says it in words, and a browser logs no error for it.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!ID.test(id)) return answer({ state: 'not_found' });
    const client = await createSupabaseServerClient();
    if (!client) return answer({ state: 'signed_out' });
    const { data, error } = await client.auth.getUser();
    if (!data.user) return answer({ state: error && error.name !== 'AuthSessionMissingError' ? 'failed' : 'signed_out' });
    const read = await readPretendTrade(client, data.user.id, id, new Date());
    if (read.state !== 'ready') return answer(read);
    const [share, fund] = await Promise.all([closesOf(read.trade.symbol), closesOf(read.trade.indexSymbol)]).catch(() => [null, null]);
    return answer({ ...read, lines: paidLines(share, fund, read.trade.countedFrom), source: CLOSES_SOURCE });
  } catch {
    return answer({ state: 'failed' });
  }
}
