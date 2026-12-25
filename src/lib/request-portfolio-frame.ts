/**
 * The browser's read of /api/portfolio/frame, shared by the pieces of a page: the Australian dollar rate, and the
 * index and index fund figures a return is set against. The route takes nothing from the reader, so nothing about
 * the holdings is sent.
 */
import type { DailyRates } from '@/lib/market/aud-per-usd';
import type { IndexSeries } from '@/lib/portfolio-frame';

export interface FrameMarket {
  audPerUsd: number | null;
  rateSession: string | null;
  /** Each day's rate, oldest first, with its source. Left out of a reply from before it was sent; null when not read. */
  rates?: DailyRates | null;
  indices: { USD: IndexSeries | null; AUD: IndexSeries | null };
  /** Index funds with dividends put back in. Left out of a reply from before they were read. */
  funds?: { USD: IndexSeries | null; AUD: IndexSeries | null };
}

const TTL_MS = 5 * 60_000;
let kept: { at: number; result: Promise<FrameMarket | null> } | null = null;

/** Null when the read failed; a failed read is not kept, so it is tried again. */
export function requestPortfolioFrame(): Promise<FrameMarket | null> {
  if (kept && Date.now() - kept.at < TTL_MS) return kept.result;
  const mine: { at: number; result: Promise<FrameMarket | null> } = { at: Date.now(), result: Promise.resolve(null) };
  mine.result = fetch('/api/portfolio/frame')
    .then(async (response) => (response.ok ? ((await response.json()) as FrameMarket) : null))
    .catch(() => null)
    .then((body) => {
      const read = body?.indices ? body : null;
      if (!read && kept === mine) kept = null;
      return read;
    });
  kept = mine;
  return mine.result;
}

/** Forget what was read, so the next ask reads again. */
export function forgetPortfolioFrame(): void {
  kept = null;
}
