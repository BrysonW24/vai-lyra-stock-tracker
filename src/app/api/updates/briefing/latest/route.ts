import { NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { briefingCard } from '@/lib/briefing';
import { readLatestBriefing } from '@/lib/briefing-live';
import { rateLimitShared } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/**
 * GET /api/updates/briefing/latest - Home's Evening briefing card, asked for only while the reader
 * has the card on. It hands back the newest briefing already stored, read the way the Updates page
 * reads it (the same sources, under the reader's own session), cut to its first headlines. It never
 * writes a briefing, calls a model or sends anything. Rate limited, and nothing about any reader in it.
 */
export async function GET(request: NextRequest) {
  const limited = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'updates_briefing_latest', capacity: 30, windowMs: 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ ok: false, reason: 'rate_limited' }, { status: 429, headers: { ...NO_STORE, 'Retry-After': String(limited.retryAfterSec) } });
  }
  const latest = await readLatestBriefing();
  if (latest.status === 'failed') return NextResponse.json({ ok: false, reason: 'store_unavailable' }, { status: 503, headers: NO_STORE });
  if (latest.status === 'empty') return NextResponse.json({ ok: true, status: 'empty' }, { headers: NO_STORE });
  return NextResponse.json({ ok: true, status: 'stored', briefing: briefingCard(latest.briefing) }, { headers: NO_STORE });
}
