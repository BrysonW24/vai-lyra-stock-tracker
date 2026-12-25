import { type NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { readTickerList } from '@/lib/api/ticker-list';
import { CLOSES_RANGES, readDailyCloses, type ClosesRange } from '@/lib/market/daily-closes';
import { rateLimitShared } from '@/lib/ratelimit';
import { isRetired } from '@/lib/retired-symbols';

/**
 * Daily closes by ticker, for Portfolio's lines: `POST { symbols: ["NVDA", "BHP.AX"], range: "1y" }`.
 * Public market data only. Symbols travel in the body, not the address, and nothing else is read from
 * the request: no account, quantity, price or date. The request is not stored. A retired symbol may
 * now be another company, so its closes are never asked for. A ticker the source did not answer for is null.
 */
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const rl = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'holding-closes', capacity: 20, windowMs: 60_000 });
  if (!rl.allowed) return NextResponse.json({ error: 'Too many lookups - wait a moment.' }, { status: 429 });

  const { tooLarge, symbols, range: wanted } = await readTickerList(request);
  if (tooLarge) return NextResponse.json({ error: 'That is too many names to look up at once.' }, { status: 413 });
  const range: ClosesRange = CLOSES_RANGES.find((known) => known === wanted) ?? '1y';

  const retired = await Promise.all(symbols.map(isRetired));
  const asked = symbols.filter((_, index) => !retired[index]);
  const series = await Promise.all(asked.map((symbol) => readDailyCloses(symbol, range)));
  return NextResponse.json({ closes: Object.fromEntries(asked.map((symbol, index) => [symbol, series[index] ?? null])) }, { headers: { 'cache-control': 'private, no-store' } });
}
