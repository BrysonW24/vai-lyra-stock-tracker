import { NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { readPublicCalendarRows } from '@/lib/calendar-live';
import { toPublicEvent } from '@/lib/calendar-public';
import { rateLimitShared } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * GET /api/calendar/public - the public event rows Solo reads (founder, 18 Dec: "Yes, show it"): earnings dates,
 * economic releases, IPOs and the like for [yesterday, +35 days], read with a cookieless client, so no session is
 * ever read and every caller gets the same answer. Each event carries its public fields only (calendar-public.ts):
 * nothing tied to an account, a watchlist or a holding, and nothing about who follows what.
 *
 * Rate limited per IP and cacheable for ten minutes. Never the sample set: a failed read is a 503, and a deploy with
 * no database (Solo, a local copy) serves nothing (404), so Solo never asks itself.
 */
export async function GET(request: NextRequest) {
  const limited = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'calendar_public', capacity: 30, windowMs: 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ ok: false, reason: 'rate_limited' }, { status: 429, headers: { ...NO_STORE, 'Retry-After': String(limited.retryAfterSec) } });
  }
  const read = await readPublicCalendarRows(new Date());
  if (!read) return NextResponse.json({ ok: false, reason: 'not_served' }, { status: 404, headers: NO_STORE });
  if (read.unavailable) return NextResponse.json({ ok: false, reason: 'unavailable' }, { status: 503, headers: NO_STORE });
  return NextResponse.json(
    { ok: true, updatedAt: read.updatedAt, events: read.events.map(toPublicEvent) },
    { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1800' } },
  );
}
