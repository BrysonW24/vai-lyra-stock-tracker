import { NextResponse } from 'next/server';
import { rateLimitShared } from '@/lib/ratelimit';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { readPretendTrade, type PretendTradeRead } from '@/lib/trading/pretend-trades';
import { readTradeSplits } from '@/lib/trading/trade-splits-read';

export const dynamic = 'force-dynamic';

/** One pretend trade for its own page. Its daily prices are read apart, at `prices` under this address. */
export type PretendTradeReply = PretendTradeRead | { state: 'signed_out' };

const answer = (body: PretendTradeReply, status = body.state === 'failed' ? 503 : 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One signed-in person's own pretend trade, never saved anywhere. The address holds the trade's id only: no
 * stock and no person. A sign-in that could not be checked is a failed read, never "nobody is signed in".
 * "No such trade of yours" answers 200 with its state, as the list's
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
    const limit = await rateLimitShared(`user:${data.user.id}`, { scope: 'pretend-trade', capacity: 60, windowMs: 60_000 });
    if (!limit.allowed) return answer({ state: 'failed' }, 429);
    return answer(await readPretendTrade(client, data.user.id, id, new Date(), readTradeSplits));
  } catch {
    return answer({ state: 'failed' });
  }
}
