import { type NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { ownTickers, signedInReader } from '@/lib/feedback/mine';
import { rateLimitShared } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

/**
 * The tickers the signed-in reader holds or watches, for the feedback box to take out of a public post
 * before it shows it. Their own list, to their own browser: nothing is kept or logged. The box asks only when
 * it holds a sign-in (a guest's list is on the device), so no reader here means the sign-in could not be read,
 * never an empty list. Then, and when the lists could not be read, the answer says so and the box posts nothing.
 */
export async function GET(request: NextRequest) {
  const limit = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'feedback_own', capacity: 30, windowMs: 60_000 });
  if (!limit.allowed) return NextResponse.json({ ok: false }, { status: 429, headers: { ...PRIVATE, 'Retry-After': String(limit.retryAfterSec) } });

  const reader = await signedInReader();
  if (!reader) return NextResponse.json({ ok: false }, { status: 401, headers: PRIVATE });
  const own = await ownTickers(reader);
  if (!own) return NextResponse.json({ ok: false }, { status: 500, headers: PRIVATE });
  return NextResponse.json({ ok: true, own }, { headers: PRIVATE });
}
