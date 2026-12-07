import { NextResponse } from 'next/server';
import { cacheGet, cacheSet } from '@/lib/cache';
import { fxRate } from '@/lib/fx';
import { parseChart } from '@/lib/world/fetch';
import type { IndexSeries } from '@/lib/portfolio-frame';

/**
 * Public market figures for the portfolio frame: the Australian dollar rate and five years of two
 * index closes. Takes nothing from the caller, so no holding ever leaves the browser for it.
 */

export const dynamic = 'force-dynamic';

const KEEP_SECONDS = 6 * 3600;

async function indexSeries(symbol: string): Promise<IndexSeries | null> {
  const key = `portfolio:index:${symbol}`;
  const kept = await cacheGet<IndexSeries>(key);
  if (kept) return kept;
  try {
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(6_000),
    });
    const bars = res.ok ? parseChart(await res.json()) : null;
    if (!bars) return null;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: bars.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const series = { dates: bars.times.map((time) => day.format(new Date(time * 1000))), closes: bars.closes };
    await cacheSet(key, series, KEEP_SECONDS);
    return series;
  } catch {
    return null;
  }
}

export async function GET() {
  const [rate, usd, aud] = await Promise.all([fxRate('USD', 'AUD').catch(() => null), indexSeries('^GSPC'), indexSeries('^AXJO')]);
  return NextResponse.json({ audPerUsd: rate?.rate ?? null, rateSession: rate?.session ?? null, indices: { USD: usd, AUD: aud } });
}
