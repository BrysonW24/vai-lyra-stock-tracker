import { type NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { CLOSES_RANGES, readDailyCloses, type ClosesRange } from '@/lib/market/daily-closes';
import { rateLimitShared } from '@/lib/ratelimit';
import { isRetired } from '@/lib/retired-symbols';
import { normaliseSymbol } from '@/lib/symbols';

/**
 * Daily closes by ticker, for Portfolio's lines: `POST { symbols: ["NVDA", "BHP.AX"], range: "1y" }`.
 * Public market data only. Symbols travel in the body, not the address, and nothing else is read from
 * the request: no account, quantity, price or date. The request is not stored. A retired symbol may
 * now be another company, so its closes are never asked for. A ticker the source did not answer for is null.
 */
export const dynamic = 'force-dynamic';

const MAX_SYMBOLS = 30;

export async function POST(request: NextRequest) {
  const rl = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'holding-closes', capacity: 20, windowMs: 60_000 });
  if (!rl.allowed) return NextResponse.json({ error: 'Too many lookups - wait a moment.' }, { status: 429 });

  const body = (await request.json().catch(() => null)) as { symbols?: unknown; range?: unknown } | null;
  const range: ClosesRange = CLOSES_RANGES.find((known) => known === body?.range) ?? '1y';
  const symbols = [
    ...new Set(
      (Array.isArray(body?.symbols) ? body.symbols : [])
        .slice(0, MAX_SYMBOLS)
        .map((raw) => normaliseSymbol(typeof raw === 'string' ? raw : ''))
        .filter((symbol) => /^[A-Z0-9.\-]{1,12}$/.test(symbol)),
    ),
  ];

  const retired = await Promise.all(symbols.map(isRetired));
  const asked = symbols.filter((_, index) => !retired[index]);
  const series = await Promise.all(asked.map((symbol) => readDailyCloses(symbol, range)));
  return NextResponse.json({ closes: Object.fromEntries(asked.map((symbol, index) => [symbol, series[index] ?? null])) }, { headers: { 'cache-control': 'private, no-store' } });
}
