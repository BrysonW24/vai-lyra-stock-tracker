import { NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { rateLimitShared } from '@/lib/ratelimit';
import { readStoredWorldSnapshot, snapshotFreshUntil } from '@/lib/world/fetch';
import { readRecordedCloses } from '@/lib/world/stored';
import { recordedWorldCard, WORLD_CARD_INDEX_SYMBOLS, worldCard } from '@/lib/world/text';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * GET /api/updates/world - Home's World markets card, asked for only while the reader has the card
 * on. It hands back the world board the store already holds, cut to one index per region. The board
 * is kept for half an hour after someone opens Updates, so when none is stored it hands back each
 * region's recorded close instead (table world_sessions, written by the world-sessions job), each with
 * its own day. It never reads the market itself: no Yahoo call, no refill and no write, even when
 * nothing is stored. Public like the Updates page the board comes from, rate limited, and nothing
 * about any reader in it.
 *
 * Answers: `stored` (a board), `recorded` (closes only), `empty` (neither has anything), or 503 when a
 * read failed and nothing else could stand in for it.
 */
export async function GET(request: NextRequest) {
  const limited = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'updates_world', capacity: 30, windowMs: 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ ok: false, reason: 'rate_limited' }, { status: 429, headers: { ...NO_STORE, 'Retry-After': String(limited.retryAfterSec) } });
  }
  const stored = await readStoredWorldSnapshot();
  if (stored.status === 'stored') {
    return NextResponse.json({ ok: true, status: 'stored', card: worldCard(stored.snapshot, snapshotFreshUntil(stored.snapshot)) }, { headers: NO_STORE });
  }
  const recorded = await readRecordedCloses(WORLD_CARD_INDEX_SYMBOLS);
  if (recorded.status === 'ok') {
    const card = recordedWorldCard(recorded.series);
    if (card.rows.some((row) => row.index !== null)) return NextResponse.json({ ok: true, status: 'recorded', card }, { headers: NO_STORE });
  }
  // Nothing to show. Say so only when every read that could have held something worked.
  if (stored.status === 'failed' || recorded.status === 'failed') {
    return NextResponse.json({ ok: false, reason: 'store_unavailable' }, { status: 503, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true, status: 'empty' }, { headers: NO_STORE });
}
