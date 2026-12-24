import { cacheGet, cacheSet } from '@/lib/cache';
import type { SignalHistory } from '@/lib/outcomes';
import { SCORE_CHANGED_ON, oncePerStretch, type ScoreTestRow } from '@/lib/score-test';
import { POSTGREST_PAGE_SIZE, SIGNAL_OUTCOMES_MAX_PAGES } from '@/lib/supabase/paging';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { WIN_THRESHOLD_PCT, newestSignalDate } from '@/lib/track-record';

/**
 * How past setups turned out, for the drawer, Plan a trade and Ask: one read, so the three can never disagree.
 *
 * A stock is flagged every hour it stays a setup, so counting flags could turn one stock on one day into "4 of 6".
 * Each stock counts once in a four-week stretch, at its first flag, exactly as the Track Record's score test counts
 * (src/lib/score-test.ts). The results are open to every reader, Look around included, so everyone gets the same count.
 *
 * Every way a read can fail (an error, no count, rows missing, a throw, no answer in time) is `unread`. It is never
 * nought, nothing ever stands in for it, and it is never kept in the cache.
 */
const READ_MS = 5_000;
const CACHE_KEY = 'setup-history:v1';
const CACHE_TTL_SECONDS = 300;
/** The only statuses the nightly job measures (LABELED_STATUSES in workers/stock_scanner/outcome_job.py). */
const MEASURED_STATUSES: readonly string[] = ['strong_setup', 'watchlist_setup'];
const COLUMNS = 'symbol, signal_status, signal_candle_time, return_20d';

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;
type Row = Pick<ScoreTestRow, 'symbol' | 'signal_status' | 'signal_candle_time' | 'return_20d'>;

/** Every labelled row, or null when any part of it could not be read. The pages after the first are read side by side. */
async function readRows(supabase: Client): Promise<Row[] | null> {
  const page = (from: number, options?: { count: 'exact' }) =>
    supabase.from('signal_outcomes').select(COLUMNS, options).order('id', { ascending: true }).range(from, from + POSTGREST_PAGE_SIZE - 1);
  const first = await page(0, { count: 'exact' });
  const total = first.count;
  if (first.error || !first.data || typeof total !== 'number' || total > SIGNAL_OUTCOMES_MAX_PAGES * POSTGREST_PAGE_SIZE) return null;
  const starts = Array.from({ length: Math.max(0, Math.ceil(total / POSTGREST_PAGE_SIZE) - 1) }, (_, i) => (i + 1) * POSTGREST_PAGE_SIZE);
  const rest = await Promise.all(starts.map((from) => page(from)));
  if (rest.some((reply) => reply.error || !reply.data)) return null;
  const rows = [first, ...rest].flatMap((reply) => (reply.data ?? []) as Row[]);
  return rows.length < total ? null : rows;
}

function summarise(rows: Row[]): Record<string, SignalHistory> {
  const timeOf = (row: Row) => Date.parse(row.signal_candle_time ?? '');
  const since = SCORE_CHANGED_ON ? Date.parse(SCORE_CHANGED_ON) : -Infinity;
  // The same rows and the same first day as testScore, so both count the same setups.
  const live = rows.filter((row) => row.symbol && timeOf(row) >= since);
  const start = live.reduce((earliest, row) => Math.min(earliest, timeOf(row)), Infinity);
  const setups = oncePerStretch(live as ScoreTestRow[], start).filter((row) => typeof row.return_20d === 'number');
  return Object.fromEntries(
    MEASURED_STATUSES.map((status): [string, SignalHistory] => {
      const of = setups.filter((row) => row.signal_status === status);
      if (!of.length) return [status, { state: 'none' }];
      const returns = of.map((row) => row.return_20d!).sort((a, b) => a - b);
      const mid = Math.floor(returns.length / 2);
      return [status, {
        state: 'counted',
        measured: of.length,
        rose: returns.filter((value) => value > WIN_THRESHOLD_PCT).length,
        median: returns.length % 2 ? returns[mid]! : (returns[mid - 1]! + returns[mid]!) / 2,
        mean: returns.reduce((sum, value) => sum + value, 0) / returns.length,
        newest: newestSignalDate(of),
      }];
    }),
  );
}

async function readAll(supabase: Client): Promise<Record<string, SignalHistory> | null> {
  const kept = await cacheGet<Record<string, SignalHistory>>(CACHE_KEY);
  if (kept) return kept;
  const rows = await readRows(supabase);
  if (!rows) return null;
  const all = summarise(rows);
  await cacheSet(CACHE_KEY, all, CACHE_TTL_SECONDS);
  return all;
}

export async function readSignalHistory(statuses: readonly string[], waitMs = READ_MS): Promise<Record<string, SignalHistory>> {
  const asked = [...new Set(statuses)];
  const answer = (of: (status: string) => SignalHistory) =>
    Object.fromEntries(asked.map((status) => [status, MEASURED_STATUSES.includes(status) ? of(status) : { state: 'not_counted' as const }]));
  if (!asked.some((status) => MEASURED_STATUSES.includes(status))) return answer(() => ({ state: 'unread' }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return answer(() => ({ state: 'not_kept' }));
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), waitMs);
    });
    const all = await Promise.race([readAll(supabase).catch(() => null), late]);
    return answer((status) => all?.[status] ?? { state: 'unread' });
  } catch {
    return answer(() => ({ state: 'unread' }));
  } finally {
    clearTimeout(timer);
  }
}
