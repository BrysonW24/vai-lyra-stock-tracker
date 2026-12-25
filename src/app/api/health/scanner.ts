import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { cacheGet, cacheSet } from '@/lib/cache';
import { POSTGREST_PAGE_SIZE } from '@/lib/supabase/paging';
import { assessScan, emptyScan, runFinishedAt, type ScanHealth } from '@/lib/scan-health';

export { assessScan, expectedScanBar, type ScanHealth } from '@/lib/scan-health';

// /api/health is the hosting healthcheck, called every few seconds. The list read is one row per
// enabled name, so a checked answer is reused for a minute. A failed read is never kept.
const CACHE_KEY = 'health:us-scan:v1';
const CACHE_SECONDS = 60;

export async function readScannerHealth(): Promise<ScanHealth> {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return emptyScan('sample', Date.now());
  const kept = await cacheGet<ScanHealth>(CACHE_KEY);
  if (kept) return kept;
  const scan = await readFresh(url, key);
  if (scan.status !== 'failed') await cacheSet(CACHE_KEY, scan, CACHE_SECONDS);
  return scan;
}

async function readFresh(url: string, key: string): Promise<ScanHealth> {
  try {
    const signal = AbortSignal.timeout(2500);
    const db = createClient(url, key, {
      auth: { persistSession: false },
      global: { fetch: (url, init) => fetch(url, { ...init, signal, cache: 'no-store' }) },
    });
    // Settled apart: a slow or refused list read must not lose the run's own finish time.
    const [run, roster] = await Promise.allSettled([
      db.from('stock_scanner_runs')
        .select('status,timeframe,started_at,finished_at,tickers_scanned,signals_created,payload')
        .eq('job_name', 'hourly_stock_scanner')
        .neq('status', 'skipped')
        .not('finished_at', 'is', null)
        .order('finished_at', { ascending: false })
        .limit(1).maybeSingle(),
      // Probe the two newest bars per symbol via the existing compound index.
      // One global LIMIT could silently omit names or hide duplicate latest keys.
      db.from('stock_tickers')
        .select('symbol,country,scan_timeframe,stock_signals(candle_time,signal_score)', { count: 'exact' })
        .eq('is_active', true).eq('scan_enabled', true)
        .eq('stock_signals.timeframe', '1h')
        .order('symbol', { ascending: true })
        .order('candle_time', { referencedTable: 'stock_signals', ascending: false })
        .limit(2, { referencedTable: 'stock_signals' })
        .limit(POSTGREST_PAGE_SIZE),
    ]);
    const now = Date.now();
    if (run.status !== 'fulfilled' || run.value.error) return emptyScan('failed', now);
    if (roster.status !== 'fulfilled' || roster.value.error) {
      return { ...emptyScan('failed', now), completedAt: runFinishedAt(run.value.data, now) };
    }
    return assessScan(run.value.data, roster.value.data ?? [], roster.value.count, now);
  } catch {
    return emptyScan('failed', Date.now());
  }
}
