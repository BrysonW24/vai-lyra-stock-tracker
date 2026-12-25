import { cacheGet, cacheSet } from '@/lib/cache';
import { keepSeconds } from '@/lib/market/daily-closes';
import type { IndexSeries } from '@/lib/portfolio-frame';
import { parseChart } from '@/lib/world/fetch';

/** Five years of an index's daily closes from Yahoo Finance, on its own exchange's days, or null when it cannot be read. */
export async function indexSeries(symbol: string): Promise<IndexSeries | null> {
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
