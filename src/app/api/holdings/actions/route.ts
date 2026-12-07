import { type NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { readHoldingActions } from '@/lib/market/corporate-actions';
import { rateLimitShared } from '@/lib/ratelimit';
import { normaliseSymbol } from '@/lib/symbols';

/**
 * Dividends and splits for the symbols a reader holds: `?h=NVDA@2023-05-01,MSFT`. Public market
 * data only - a symbol and, to read a record across a split, its purchase date. No quantity or price
 * is sent, so Solo's book stays in the browser.
 */
const MAX_HOLDINGS = 30;

export async function GET(request: NextRequest) {
  const rl = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'actions', capacity: 20, windowMs: 60_000 });
  if (!rl.allowed) return NextResponse.json({ error: 'Too many lookups - wait a moment.' }, { status: 429 });

  const holdings = (request.nextUrl.searchParams.get('h') ?? '')
    .split(',')
    .slice(0, MAX_HOLDINGS)
    .map((entry) => {
      const [raw = '', day = ''] = entry.split('@');
      return { symbol: normaliseSymbol(raw), purchaseDate: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null };
    })
    .filter((holding) => /^[A-Z0-9.\-]{1,12}$/.test(holding.symbol));

  return NextResponse.json({ actions: await readHoldingActions(holdings) });
}
