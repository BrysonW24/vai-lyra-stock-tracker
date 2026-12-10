import type { SignalRow } from '@/types/scanner';

/** US session hours per day, used to say how many trading days a run of hourly bars covers. */
const BARS_PER_DAY = 6.5;
const DAYS: Record<20 | 50 | 200, number> = { 20: Math.round(20 / BARS_PER_DAY), 50: Math.round(50 / BARS_PER_DAY), 200: Math.round(200 / BARS_PER_DAY) };

export const STORED_ROW_NOTE = 'Prices could not be re-read just now; this is the last hourly scan, so its averages are counted in hourly bars, not days.';

/**
 * A row is "stored" when it is the worker's last hourly scan: the daily recompute failed (scoredOn unset) on an
 * account. Solo never has one, and a sample row is not a scan at all. Everything else is recomputed on daily bars.
 */
export function isStoredRead(signal: Pick<SignalRow, 'scoredOn' | 'sample'>, solo = false): boolean {
  return !solo && signal.sample !== true && signal.scoredOn !== 'daily';
}

export function averageName(n: 20 | 50 | 200, stored: boolean): string {
  return stored ? `${n} bars (hourly)` : `${n}MA`;
}

export function averageTip(n: 20 | 50 | 200, stored: boolean, dayTip: string): string {
  return stored ? `Price distance from the ${n}-bar average of the scan timeframe (hourly bars), about ${DAYS[n]} trading days - not ${n} days.` : dayTip;
}

export const RSI_STORED_NAME = 'RSI 14 (hourly bars)';
export const RSI_STORED_TIP = 'RSI over the last 14 hourly bars of the stored scan, not 14 days.';
