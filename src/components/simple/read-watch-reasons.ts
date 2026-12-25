import { sourcedWatchReasons, sourcesOf, whatIsNew } from '@/components/tickers/what-is-new';
import { readSourcedReasons } from '@/lib/ingestion/sourced-reasons';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { onesToWatch, WATCH_SHOWN, type WatchReason } from '@/lib/watch-reasons';
import type { DashboardData } from '@/types/scanner';

/** Each listed name's contract and insider reasons, by symbol, and who they came from for Home's source line. */
export type HomeWatchReasons = { bySymbol: Record<string, WatchReason[]>; sources: string[] };

/** Home is drawn once this has answered, so nothing moves later. A slow answer is given up, never waited for. */
export const WATCH_REASONS_WAIT_MS = 800;

const NONE: HomeWatchReasons = { bySymbol: {}, sources: [] };

/**
 * The contract and the insider purchase behind the names Home lists under Ones to watch, in the stock page's own
 * words (what-is-new.ts). It adds reasons to names already listed and never adds a name: which names are ones to
 * watch is Home's rule and the stock page's (watch-reasons.ts). One read for them all, nothing stored, and it never
 * throws. A read that fails or is late gives none: the rows stand with the reasons from their prices, and each
 * name's own page reads its contracts and purchases again.
 */
export async function readHomeWatchReasons(data: DashboardData, waitMs = WATCH_REASONS_WAIT_MS): Promise<HomeWatchReasons> {
  // With no account there is no table to read, and the reader's own names are on their device.
  if (data.unavailable || data.mode === 'solo') return NONE;
  const mine = [...data.watchlist, ...data.portfolio].map((row) => row.symbol);
  const symbols = onesToWatch(data.signals, mine).ones.slice(0, WATCH_SHOWN).map(({ signal }) => signal.symbol);
  if (symbols.length === 0) return NONE;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
  // One of each kind is what a row says: the newest.
  const read = (async () => readSourcedReasons(await createSupabaseServerClient(), symbols, { perName: 1, eachKind: true }))().catch(() => null);
  const found = await Promise.race([read, late]);
  clearTimeout(timer);
  if (!found) return NONE;
  return {
    bySymbol: Object.fromEntries(Object.entries(found).map(([symbol, reasons]) => [symbol, sourcedWatchReasons(reasons)])),
    sources: sourcesOf(whatIsNew(Object.values(found).flat())),
  };
}
