import { type NextRequest, NextResponse } from 'next/server';
import { readJsonCapped, SETTINGS_SAVE_BYTES } from '@/lib/api/body';
import { tooLargeAnswer } from '@/lib/api/size-limit';
import { clientIp } from '@/lib/api/ai-guard';
import { accountRaised, readStates, signedInReader, takeOffAccount } from '@/lib/feedback/mine';
import { isIssueUrl, issueNumbers, type MineAnswer, type RaisedIssue } from '@/lib/feedback/raised';
import { rateLimitShared } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

async function tooMany(request: NextRequest): Promise<NextResponse | null> {
  const limit = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'feedback_mine', capacity: 30, windowMs: 60_000 });
  return limit.allowed ? null : NextResponse.json({ ok: false }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
}

/**
 * "Your feedback". A signed-in reader's own issues, and where they and the ones this device kept
 * (`?numbers=12,15`) stand on GitHub. Solo and guests have no account list: theirs is on the device.
 */
export async function GET(request: NextRequest) {
  const refused = await tooMany(request);
  if (refused) return refused;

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

/**
 * "Remove from this list": one of the reader's own issues leaves their account's list, by its link. The post
 * stays on GitHub, which is never asked. A guest's list is on their device, so there is nothing here to remove.
 */
export async function DELETE(request: NextRequest) {
  const refused = await tooMany(request);
  if (refused) return refused;

  const { body, tooLarge } = await readJsonCapped<{ url?: unknown }>(request, SETTINGS_SAVE_BYTES);
  if (tooLarge) return tooLargeAnswer('That is too much to read at once, so nothing was removed.');
  const url = body?.url;
  if (!isIssueUrl(url)) return NextResponse.json({ ok: false }, { status: 400 });
  const reader = await signedInReader();
  if (!reader) return NextResponse.json({ ok: false }, { status: 401 });
  const gone = await takeOffAccount(reader, url);
  return NextResponse.json({ ok: gone }, { status: gone ? 200 : 500 });
}
