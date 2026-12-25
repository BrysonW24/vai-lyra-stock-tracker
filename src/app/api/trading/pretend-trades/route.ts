import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { readPretendTrades, type PretendTradesRead } from '@/lib/trading/pretend-trades';
import { readTradeSplits } from '@/lib/trading/trade-splits-read';

export const dynamic = 'force-dynamic';

/** What the page is given. A visitor has no pretend trades to read, so nothing is drawn for them. */
export type PretendTradesReply = PretendTradesRead | { state: 'signed_out' };

const answer = (body: PretendTradesReply) =>
  NextResponse.json(body, { status: body.state === 'failed' ? 503 : 200, headers: { 'Cache-Control': 'private, no-store' } });

/**
 * One signed-in person's own pretend trades, for Track Record. Kept apart from /api/track-record, whose reply
 * is saved and the same for everyone: this one is never saved anywhere. A sign-in that could not be checked is
 * a failed read, never "nobody is signed in".
 */
export async function GET() {
  try {
    const client = await createSupabaseServerClient();
    if (!client) return answer({ state: 'signed_out' });
    const { data, error } = await client.auth.getUser();
    if (data.user) return answer(await readPretendTrades(client, data.user.id, new Date(), readTradeSplits));
    return answer({ state: error && error.name !== 'AuthSessionMissingError' ? 'failed' : 'signed_out' });
  } catch {
    return answer({ state: 'failed' });
  }
}
