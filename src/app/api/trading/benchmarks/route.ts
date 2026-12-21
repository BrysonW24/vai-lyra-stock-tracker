import { type NextRequest, NextResponse } from 'next/server';
import { cacheGet, cacheSet } from '@/lib/cache';

/**
 * Fetches 30-day daily closing prices for NASDAQ (^IXIC) and ASX200 (^AXJO)
 * from Yahoo Finance, then indexes them all to 100 at day 0 so the client
 * can overlay them against a similarly-indexed portfolio equity curve.
 */

interface YahooResult {
  meta: { symbol: string; regularMarketPrice: number };
  timestamp: number[];
  indicators: { quote: [{ close: (number | null)[] }] };
}

type Indexed = { label: string; symbol: string; points: number[]; fetchedAt: string };

/** A month of daily closes changes once a day, so an answer is kept an hour: by its own clock, then asked again. */
const KEEP_SECONDS = 3600;

async function fetchIndexed(symbol: string): Promise<Indexed | null> {
  const key = `benchmarks:${symbol}`;
  const kept = await cacheGet<Indexed>(key);
  if (kept) return kept;
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1mo&interval=1d`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      // Never Next's saved answer: after its window Next serves the old one once more, however old.
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { chart?: { result?: YahooResult[] } };
    const result = json?.chart?.result?.[0];
    if (!result) return null;

    const closes = result.indicators.quote[0].close;
    // Strip nulls (e.g. weekends) and grab the clean series
    const clean = closes.filter((c): c is number => c !== null && !isNaN(c));
    if (clean.length < 2) return null;

    // Index: first day = 100, every subsequent day = relative performance %
    const base = clean[0];
    const indexed = clean.map(c => parseFloat(((c / base) * 100).toFixed(3)));

    const label = symbol === '^IXIC' ? 'NASDAQ' : symbol === '^AXJO' ? 'ASX 200' : symbol;
    const answer: Indexed = { label, symbol, points: indexed, fetchedAt: new Date().toISOString() };
    // Only a real answer is kept: a failed read must not be pinned for an hour.
    await cacheSet(key, answer, KEEP_SECONDS);
    return answer;
  } catch {
    return null;
  }
}

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest) {
  const [nasdaq, asx] = await Promise.all([
    fetchIndexed('^IXIC'),
    fetchIndexed('^AXJO'),
  ]);

  const benchmarks = [nasdaq, asx].filter((b): b is Indexed => Boolean(b));
  // When the oldest series shown was read from the source, not when this reply was written.
  const generatedAt = benchmarks.map((b) => b.fetchedAt).sort()[0] ?? new Date().toISOString();
  return NextResponse.json({ benchmarks: benchmarks.map(({ label, symbol, points }) => ({ label, symbol, points })), generatedAt });
}
