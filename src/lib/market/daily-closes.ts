/** Public daily closes for one ticker, for the lines Portfolio draws. Share splits are already taken out by the source; dividends are not put back in. */
import { cacheGet, cacheSet } from '@/lib/cache';
import { parseChart } from '@/lib/world/fetch';
import type { IndexSeries } from '@/lib/portfolio-frame';

/** A year covers the one month, six month and one year views. Five years is asked for only by the longest view. */
export const CLOSES_RANGES = ['1y', '5y'] as const;
export type ClosesRange = (typeof CLOSES_RANGES)[number];

const KEEP_SECONDS = 6 * 3600;

/** Null when the source did not answer, or had under two closes. A failed read is not kept, so it is tried again. */
export async function readDailyCloses(symbol: string, range: ClosesRange, fetchImpl: typeof fetch = fetch): Promise<IndexSeries | null> {
  const key = `holdings:closes:${range}:${symbol}`;
  const kept = await cacheGet<IndexSeries>(key);
  if (kept) return kept;
  try {
    const res = await fetchImpl(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(6_000),
    });
    const bars = res.ok ? parseChart(await res.json()) : null;
    if (!bars || bars.closes.length < 2) return null;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: bars.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
    // Four decimal places is finer than any price is quoted, and keeps a book of thirty names small on a phone.
    const series: IndexSeries = { dates: bars.times.map((time) => day.format(new Date(time * 1000))), closes: bars.closes.map((close) => Number(close.toFixed(4))) };
    await cacheSet(key, series, KEEP_SECONDS);
    return series;
  } catch {
    return null;
  }
}
