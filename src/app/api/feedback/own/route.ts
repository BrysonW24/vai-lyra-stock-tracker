import { type NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { ownTickers, signedInReader } from '@/lib/feedback/mine';
import { rateLimitShared } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

/**
 * The tickers the signed-in reader holds or watches, for the feedback box to take out of a public post
 * before it shows it. Their own list, to their own browser: nothing is kept or logged. Solo and guests have
 * no account list (theirs is on the device), so the answer for them is an empty one. When the account's
 * lists could not be read the answer says so, and the box tells the reader it could not check.
 */
export async function GET(request: NextRequest) {
  const limit = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'feedback_own', capacity: 30, windowMs: 60_000 });
  if (!limit.allowed) return NextResponse.json({ ok: false }, { status: 429, headers: { ...PRIVATE, 'Retry-After': String(limit.retryAfterSec) } });

  const reader = await signedInReader();
  const own = reader ? await ownTickers(reader) : [];
  if (!own) return NextResponse.json({ ok: false }, { status: 500, headers: PRIVATE });
  return NextResponse.json({ ok: true, own }, { headers: PRIVATE });
}
