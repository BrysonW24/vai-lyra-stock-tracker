/** Yahoo's dividend-adjusted closes from one daily chart, for a return that keeps dividends in. */
import type { IndexSeries } from '@/lib/portfolio-frame';

interface AdjustedChart {
  chart?: {
    result?: Array<{
      meta?: { exchangeTimezoneName?: string };
      timestamp?: Array<number | null>;
      indicators?: { adjclose?: Array<{ adjclose?: Array<number | null> }> };
    }>;
  };
}

/** Closes restated for every dividend since, so the change between two of them is the return with dividends kept in. */
export function parseAdjusted(json: unknown): IndexSeries | null {
  const result = (json as AdjustedChart | null)?.chart?.result?.[0];
  const stamps = result?.timestamp ?? [];
  const adjusted = result?.indicators?.adjclose?.[0]?.adjclose ?? [];
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: result?.meta?.exchangeTimezoneName || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
  const series: IndexSeries = { dates: [], closes: [] };
  for (let i = 0; i < Math.min(stamps.length, adjusted.length); i++) {
    const [stamp, close] = [stamps[i], adjusted[i]];
    if (typeof stamp !== 'number' || typeof close !== 'number' || !Number.isFinite(close) || close <= 0) continue;
    series.dates.push(day.format(new Date(stamp * 1000)));
    series.closes.push(close);
  }
  return series.closes.length > 1 ? series : null;
}
