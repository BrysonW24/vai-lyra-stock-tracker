import { NextResponse } from 'next/server';
import { cacheGet, cacheSet } from '@/lib/cache';
import { fxRate } from '@/lib/fx';
import { parseChart } from '@/lib/world/fetch';
import { FUND, type IndexSeries } from '@/lib/portfolio-frame';
import { parseAdjusted } from '@/lib/market/adjusted-closes';
import { keepSeconds, readDailyCloses } from '@/lib/market/daily-closes';

/**
 * Public market figures for the portfolio frame: the Australian dollar rate, today's and each day's, and five years of two
 * index closes and of two index funds with their dividends put back in. Takes nothing from the caller, so no holding ever leaves the browser for it.
 * Each is kept as long as a holding's own closes are, so an index cannot sit hours behind the shares it is set against.
 */

export const dynamic = 'force-dynamic';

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
    await cacheSet(key, series, keepSeconds(bars, Date.now() / 1000));
    return series;
  } catch {
    return null;
  }
}

async function fundSeries(symbol: string): Promise<IndexSeries | null> {
  const key = `portfolio:fund:${symbol}`;
  const kept = await cacheGet<IndexSeries>(key);
  if (kept) return kept;
  try {
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d&events=div%2Csplits&includeAdjustedClose=true`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(6_000),
    });
    const body: unknown = res.ok ? await res.json() : null;
    const series = parseAdjusted(body);
    const bars = parseChart(body);
    if (series && bars) await cacheSet(key, series, keepSeconds(bars, Date.now() / 1000));
    return series;
  } catch {
    return null;
  }
}

export async function GET() {
  const [rate, usd, aud, usdFund, audFund, rates] = await Promise.all([
    fxRate('USD', 'AUD').catch(() => null),
    indexSeries('^GSPC'),
    indexSeries('^AXJO'),
    fundSeries(FUND.USD.symbol),
    fundSeries(FUND.AUD.symbol),
    readDailyCloses('USDAUD=X', '5y'),
  ]);
  return NextResponse.json({
    audPerUsd: rate?.rate ?? null,
    rateSession: rate?.session ?? null,
    indices: { USD: usd, AUD: aud },
    funds: { USD: usdFund, AUD: audFund },
    // Australian dollars for one US dollar on each day, for a line over a book in both.
    rates: rates ? { dates: rates.dates, closes: rates.closes } : null,
  });
}
