import { NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { rateLimitShared } from '@/lib/ratelimit';
import { readRecordedCloses } from '@/lib/world/stored';
import { REGION_LINE_WINDOW_DAYS, regionLine, WORLD_CARD_INDEX_SYMBOLS, type RegionLine } from '@/lib/world/text';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
/** One index a region: Australia, Asia, Europe and the United States. */
const MOST = 4;

/**
 * GET /api/updates/world/lines?symbols=^AXJO,^N225 - the small line on Home's region tiles: the last
 * 30 recorded closes of the index each tile shows (table world_sessions, written by the world-sessions
 * job). Only an index the World markets card can show is answered for, four at most. It never reads
 * the market itself and never writes. Public like the card it sits beside, rate limited, and nothing
 * about any reader in it.
 *
 * Answers `ok` with a line or null for each symbol asked (null: fewer than two closes recorded),
 * `unconfigured` where there is no database to hold closes (Solo), or 503 when the read failed. A tile
 * with no line draws its figure alone: a line is never made up.
 */
export async function GET(request: NextRequest) {
  const limited = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'updates_world_lines', capacity: 30, windowMs: 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ ok: false, reason: 'rate_limited' }, { status: 429, headers: { ...NO_STORE, 'Retry-After': String(limited.retryAfterSec) } });
  }
  const asked = (request.nextUrl.searchParams.get('symbols') ?? '').split(',').map((symbol) => symbol.trim()).filter(Boolean);
  const symbols = [...new Set(asked)].filter((symbol) => WORLD_CARD_INDEX_SYMBOLS.includes(symbol)).sort();
  if (!symbols.length || symbols.length > MOST || symbols.length !== new Set(asked).size) {
    return NextResponse.json({ ok: false, reason: 'bad_symbols' }, { status: 400, headers: NO_STORE });
  }
  const recorded = await readRecordedCloses(symbols, Date.now(), fetch, undefined, undefined, REGION_LINE_WINDOW_DAYS);
  if (recorded.status === 'unconfigured') return NextResponse.json({ ok: true, status: 'unconfigured' }, { headers: NO_STORE });
  if (recorded.status === 'failed') return NextResponse.json({ ok: false, reason: 'store_unavailable' }, { status: 503, headers: NO_STORE });
  const lines: Record<string, RegionLine | null> = {};
  for (const symbol of symbols) lines[symbol] = regionLine(recorded.series, symbol);
  return NextResponse.json({ ok: true, status: 'ok', lines }, { headers: NO_STORE });
}
