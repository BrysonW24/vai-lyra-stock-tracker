import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { assessScan, emptyScan, type ScanHealth } from '@/lib/scan-health';

export { assessScan, expectedScanBar, type ScanHealth } from '@/lib/scan-health';

export async function readScannerHealth(): Promise<ScanHealth> {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return emptyScan('sample', Date.now());
  try {
    const signal = AbortSignal.timeout(2500);
    const db = createClient(url, key, {
      auth: { persistSession: false },
      global: { fetch: (url, init) => fetch(url, { ...init, signal, cache: 'no-store' }) },
    });
    const [run, roster] = await Promise.all([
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
        .limit(500),
    ]);
    if (run.error || roster.error) return emptyScan('failed', Date.now());
    return assessScan(run.data, roster.data ?? [], roster.count, Date.now());
  } catch {
    return emptyScan('failed', Date.now());
  }
}
