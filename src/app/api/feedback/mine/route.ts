import { type NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { accountRaised, readStates, signedInReader } from '@/lib/feedback/mine';
import { issueNumbers, type MineAnswer, type RaisedIssue } from '@/lib/feedback/raised';
import { rateLimitShared } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

/**
 * "Your feedback". A signed-in reader's own issues, and where they and the ones this device kept
 * (`?numbers=12,15`) stand on GitHub. Solo and guests have no account list: theirs is on the device.
 */
export async function GET(request: NextRequest) {
  const limit = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'feedback_mine', capacity: 30, windowMs: 60_000 });
  if (!limit.allowed) return NextResponse.json({ ok: false }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });

  const reader = await signedInReader();
  let raised: RaisedIssue[] = [];
  try {
    if (reader) raised = await accountRaised(reader);
  } catch (error) {
    console.warn('[feedback] could not read the account list:', error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  const onDevice = (request.nextUrl.searchParams.get('numbers') ?? '').split(',');
  const read = await readStates(issueNumbers([...raised.map((issue) => issue.number), ...onDevice]));
  const answer: MineAnswer = { ok: true, raised, states: read?.states ?? {}, readAt: read?.readAt ?? null };
  return NextResponse.json(answer, { headers: { 'Cache-Control': 'private, no-store' } });
}
