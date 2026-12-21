import { type NextRequest, NextResponse } from 'next/server';
import { coerceFeedbackType, deliverFeedback, feedbackChannel } from '@/lib/feedback';
import { plainWords } from '@/lib/feedback/issue';
import { rateLimitShared } from '@/lib/ratelimit';
import { clientIp } from '@/lib/api/ai-guard';

/**
 * In-app feedback intake. The point: a non-technical user types one box and hits
 * send - and it lands where the maintainer actually looks. Delivery fans out to
 * every configured sink (GitHub issue, Slack message - see src/lib/feedback.ts
 * for the env vars); with nothing configured it logs so nothing is lost.
 *
 * GET says where feedback goes on this copy, so the box can show the reader the public issue before
 * anything is sent. POST files that issue only when the request says they saw it (`agreedPublic`).
 *
 * Anyone on the internet can say that and change address, and every issue goes up from the account that runs
 * Lyra. So public issues have one daily ceiling for everyone together, on both sites.
 */

export const dynamic = 'force-dynamic';
// Longer than every wait below it put together: GitHub, one look after no answer, then Slack.
export const maxDuration = 30;

const DAY_MS = 86_400_000;
const PUBLIC_A_DAY = 60;

export function GET() {
  return NextResponse.json({ ok: true, ...feedbackChannel() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  // Each submission can open a GitHub issue + post to Slack - dampen drive-by spam.
  const rl = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'feedback', capacity: 5, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many submissions - wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }
  // And a daily ceiling: at 5 a minute one address could still open 7,200 issues a day.
  const daily = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'feedback_day', capacity: 20, windowMs: DAY_MS });
  if (!daily.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Daily feedback limit reached - thank you, please try again tomorrow.' },
      { status: 429, headers: { 'Retry-After': String(daily.retryAfterSec) } },
    );
  }

  let body: { type?: unknown; message?: unknown; email?: unknown; agreedPublic?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request.' }, { status: 400 });
  }
  // A JSON body can be `null`, and its fields can be anything: check before treating as text.
  if (!body || typeof body !== 'object') return NextResponse.json({ ok: false, error: 'Invalid request.' }, { status: 400 });

  const message = typeof body.message === 'string' ? plainWords(body.message) : '';
  if (!message) return NextResponse.json({ ok: false, error: 'Please enter a message.' }, { status: 400 });
  if (message.length > 4000) return NextResponse.json({ ok: false, error: 'Message too long.' }, { status: 400 });

  const type = coerceFeedbackType(body.type);
  const email = typeof body.email === 'string' ? body.email.trim().slice(0, 200) : '';

  // Another website can make a visitor's browser post here, but not as JSON without asking first, and
  // this route never says yes. So nothing public is filed from a page that is not Lyra's.
  const json = request.headers.get('content-type')?.toLowerCase().startsWith('application/json') ?? false;
  const agreedPublic = body.agreedPublic === true && json;

  if (agreedPublic && feedbackChannel().publicRepo !== null) {
    const everyone = await rateLimitShared('everyone', { scope: 'feedback_public_day', capacity: PUBLIC_A_DAY, windowMs: DAY_MS });
    if (!everyone.allowed) {
      return NextResponse.json(
        { ok: false, error: 'Lyra has posted as many as it can today, so please try again tomorrow.' },
        { status: 429, headers: { 'Retry-After': String(everyone.retryAfterSec) } },
      );
    }
  }

  const { filed, issue, unsure } = await deliverFeedback({ type, message, email, agreedPublic });
  if (agreedPublic && !issue) {
    const error = unsure ? "GitHub did not answer, so Lyra can't tell whether it was posted." : 'GitHub did not take it, so nothing was posted.';
    return NextResponse.json({ ok: false, filed, issue: null, unsure, error }, { status: 502 });
  }
  return NextResponse.json({ ok: true, filed, url: issue?.url ?? null, issue });
}
