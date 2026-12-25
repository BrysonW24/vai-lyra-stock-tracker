import { type NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { readTickerList } from '@/lib/api/ticker-list';
import { readHoldingActions } from '@/lib/market/corporate-actions';
import { rateLimitShared } from '@/lib/ratelimit';
import { isRetired } from '@/lib/retired-symbols';

/**
 * Dividends and splits by ticker: `POST { symbols: ["NVDA", "MSFT"] }`. Public market data only.
 * Symbols travel in the body, not the address, and nothing else is read from the request: no
 * account, quantity, price or date. The request is not stored. A retired symbol may now be another
 * company, so its history is never asked for.
 */
export async function POST(request: NextRequest) {
  const rl = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'actions', capacity: 20, windowMs: 60_000 });
  if (!rl.allowed) return NextResponse.json({ error: 'Too many lookups - wait a moment.' }, { status: 429 });

  const { tooLarge, symbols } = await readTickerList(request);
  if (tooLarge) return NextResponse.json({ error: 'That is too many names to look up at once.' }, { status: 413 });

  const retired = await Promise.all(symbols.map(isRetired));
  return NextResponse.json({ actions: await readHoldingActions(symbols.filter((_, index) => !retired[index])) }, { headers: { 'cache-control': 'private, no-store' } });
}
