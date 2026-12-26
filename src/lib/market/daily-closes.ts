/** Public daily closes for one ticker, for the lines Portfolio draws. Share splits are already taken out by the source; dividends are not put back in. */
import { cacheGet, cacheSet } from '@/lib/cache';
import { chartAddress } from '@/lib/market/chart-address';
import { chartIsForAnotherCompany } from '@/lib/market/same-company';
import { parseChart } from '@/lib/world/fetch';
import type { DailyBars } from '@/lib/world/compute';
import type { IndexSeries } from '@/lib/portfolio-frame';

/** A year covers the one month, six month and one year views. Five years is asked for only by the longest view. */
export const CLOSES_RANGES = ['1y', '5y'] as const;
export type ClosesRange = (typeof CLOSES_RANGES)[number];

/** Daily closes, with whether the last one is a finished day's. */
export interface DailyCloses extends IndexSeries {
  /**
   * False when the last day's session was still open, or only just shut, as this was read.
   * Its figure is then the latest trade and not yet that day's close, so a screen can say so.
   */
  lastDayFinished: boolean;
}

/** A finished day's close does not change, so it is kept for six hours. */
const KEEP_SECONDS = 6 * 3600;
/** A day still trading is kept only minutes, so its line cannot sit hours behind the price drawn beside it. */
const OPEN_KEEP_SECONDS = 5 * 60;
/** The closing auction, and the source writing the day's bar, come after the bell. */
const SETTLE_SECONDS = 30 * 60;

/**
 * Whether the last bar is a finished day's. The source says when the exchange's current session starts and ends.
 * A bar from that session's day is finished once the session has ended and settled. Without those times,
 * a bar dated today on the exchange's own clock is taken as still open.
 */
export function lastDayFinished(bars: DailyBars, day: Intl.DateTimeFormat, nowSeconds: number): boolean {
  const dayOf = (seconds: number) => day.format(new Date(seconds * 1000));
  const last = dayOf(bars.times[bars.times.length - 1]!);
  if (!bars.period) return last !== dayOf(nowSeconds);
  return last !== dayOf(bars.period.start) || nowSeconds >= bars.period.end + SETTLE_SECONDS;
}

/**
 * How long a read of daily figures may be kept, in seconds. Hours once the last session is over, but never past the
 * start of the next one: a read made before the bell would otherwise stand as the latest for hours of trading.
 * Minutes from the bell until the day has settled, whether or not the day's own bar has arrived yet.
 */
export function keepSeconds(bars: DailyBars, nowSeconds: number): number {
  if (!bars.period) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: bars.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
    return lastDayFinished(bars, day, nowSeconds) ? KEEP_SECONDS : OPEN_KEEP_SECONDS;
  }
  const { start, end } = bars.period;
  if (nowSeconds < start) return Math.min(KEEP_SECONDS, Math.max(60, Math.ceil(start - nowSeconds)));
  return nowSeconds < end + SETTLE_SECONDS ? OPEN_KEEP_SECONDS : KEEP_SECONDS;
}

/**
 * Null when the source did not answer, answered for another company, or had under two closes. A failed read is not kept, so it is tried again.
 * `now` is the clock in milliseconds, passed in by tests.
 */
export async function readDailyCloses(symbol: string, range: ClosesRange, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): Promise<DailyCloses | null> {
  const key = `holdings:closes:${range}:${symbol}`;
  const kept = await cacheGet<DailyCloses>(key);
  if (kept) return kept;
  try {
    const res = await fetchImpl(chartAddress(symbol, `range=${range}&interval=1d`), {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(6_000),
    });
    const body: unknown = res.ok ? await res.json() : null;
    const bars = (await chartIsForAnotherCompany(symbol, body)) ? null : parseChart(body);
    if (!bars || bars.closes.length < 2) return null;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: bars.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
    // Four decimal places is finer than any price is quoted, and keeps a book of thirty names small on a phone.
    const finished = lastDayFinished(bars, day, now() / 1000);
    const series: DailyCloses = {
      dates: bars.times.map((time) => day.format(new Date(time * 1000))),
      closes: bars.closes.map((close) => Number(close.toFixed(4))),
      lastDayFinished: finished,
    };
    await cacheSet(key, series, keepSeconds(bars, now() / 1000));
    return series;
  } catch {
    return null;
  }
}
