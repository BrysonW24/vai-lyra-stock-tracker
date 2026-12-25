import { type NextRequest, NextResponse } from 'next/server';
import { readJsonCapped, SETTINGS_SAVE_BYTES } from '@/lib/api/body';
import { lookupMarketQuote } from '@/lib/market/quote';
import { normaliseSymbol } from '@/lib/symbols';
import { rateLimitShared } from '@/lib/ratelimit';
import { clientIp } from '@/lib/api/ai-guard';

/**
 * On-demand ticker lookup. Validates a symbol against Yahoo Finance and returns
 * its live name + price, so the watchlist / portfolio builders can accept ANY
 * ticker the user types (US or ASX) instead of a curated list. ASX support is
 * automatic: a bare symbol that misses is retried with the `.AX` listing, so
 * "CBA" resolves to "CBA.AX". Same source (Yahoo) that powers live signals.
 */

/** The app asks with POST, so no ticker from a reader's book sits in a web address. */
export async function POST(request: NextRequest) {
  const { body, tooLarge } = await readJsonCapped<{ symbol?: unknown }>(request, SETTINGS_SAVE_BYTES);
  if (tooLarge) return NextResponse.json({ valid: false, error: 'That is too long to be a ticker.' }, { status: 413 });
  return lookup(request, typeof body?.symbol === 'string' ? body.symbol : '');
}

export async function GET(request: NextRequest) {
  return lookup(request, request.nextUrl.searchParams.get('symbol') || '');
}

async function lookup(request: NextRequest, symbol: string) {
  // Unauthenticated Yahoo proxy - dampen abuse so it cannot be used as a fetch amplifier.
  const rl = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'lookup', capacity: 30, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json({ valid: false, error: 'Too many lookups - wait a moment.' }, { status: 429 });
  }
  const raw = normaliseSymbol(symbol);
  return NextResponse.json(await lookupMarketQuote(raw), { headers: { 'cache-control': 'private, no-store' } });
}
