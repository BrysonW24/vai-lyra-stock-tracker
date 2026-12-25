import { NextResponse } from 'next/server';
import { rateLimitShared } from '@/lib/ratelimit';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { readTradePrices, type TradePricesReply } from '@/lib/trading/did-it-pay-prices';
import { readPretendTrade } from '@/lib/trading/pretend-trades';

export const dynamic = 'force-dynamic';

const TRADE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const answer = (body: TradePricesReply, status = body.state === 'failed' ? 503 : 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/**
 * The daily prices of one signed-in person's own pretend trade, its share and its index fund since the buy, for the
 * picture on "Did it pay?". The address holds the trade's id and never the name. Somebody else's trade is not found,
 * the same as one that does not exist, and no price is read for it. Not found answers 200, as the trade's own route
 * does. A sign-in that could not be checked is a failed read, never "nobody is signed in".
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const client = await createSupabaseServerClient();
    if (!client) return answer({ state: 'signed_out' });
    const { data, error } = await client.auth.getUser();
    if (!data.user) return answer({ state: error && error.name !== 'AuthSessionMissingError' ? 'failed' : 'signed_out' });
    if (!TRADE_ID.test(id)) return answer({ state: 'not_found' });
    const limit = await rateLimitShared(`user:${data.user.id}`, { scope: 'did-it-pay', capacity: 30, windowMs: 60_000 });
    if (!limit.allowed) return answer({ state: 'failed' }, 429);

    const now = new Date();
    const read = await readPretendTrade(client, data.user.id, id, now);
    if (read.state !== 'ready') return answer({ state: read.state });
    return answer({ state: 'ready', ...(await readTradePrices(read.trade, read.indexPrice, now)) });
  } catch {
    return answer({ state: 'failed' });
  }
}
