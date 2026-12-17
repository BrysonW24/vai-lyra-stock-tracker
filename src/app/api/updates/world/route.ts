import { NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { rateLimitShared } from '@/lib/ratelimit';
import { readStoredWorldSnapshot, snapshotFreshUntil } from '@/lib/world/fetch';
import { worldCard } from '@/lib/world/text';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * GET /api/updates/world - Home's World markets card, asked for only while the reader has the card
 * on. It hands back the world board the store already holds, cut to one index per region. It never
 * reads the board itself: no Yahoo call, no refill and no write, even when nothing is stored. Public
 * like the Updates page the board comes from, rate limited, and nothing about any reader in it.
 */
export async function GET(request: NextRequest) {
  const limited = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'updates_world', capacity: 30, windowMs: 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ ok: false, reason: 'rate_limited' }, { status: 429, headers: { ...NO_STORE, 'Retry-After': String(limited.retryAfterSec) } });
  }
  const stored = await readStoredWorldSnapshot();
  if (stored.status === 'failed') return NextResponse.json({ ok: false, reason: 'store_unavailable' }, { status: 503, headers: NO_STORE });
  if (stored.status === 'empty') return NextResponse.json({ ok: true, status: 'empty' }, { headers: NO_STORE });
  return NextResponse.json({ ok: true, status: 'stored', card: worldCard(stored.snapshot, snapshotFreshUntil(stored.snapshot)) }, { headers: NO_STORE });
}
