import { NextResponse } from 'next/server';
import { cacheGet, cacheSet } from '@/lib/cache';
import { getDashboardData } from '@/lib/data';
import { fetchAllRows, POSTGREST_PAGE_SIZE } from '@/lib/supabase/paging';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { ScannerRun } from '@/types/scanner';

/**
 * How many names Lyra has a score for right now - the same count the ticker page states for a name
 * it does not scan - with the names themselves and the same names by stored category. Null when there
 * is no live read, so a page never prints a sample or a zero.
 */
export const dynamic = 'force-dynamic';

// Anyone can call this and the read behind it is the whole dashboard, so one count serves everyone for
// an hour (the scan is hourly). Only a real count is kept.
const KEY = 'names-scored:with-coverage-v1';
const KEEP_SECONDS = 3600;

interface Scored {
  count: number;
  categories: Record<string, number>;
  symbols: string[];
  coverage: ScannerRun['coverage'] | null;
}

/** Current scan switch, separate from a name's last stored score. Never cache it with the hourly count. */
async function activeScanSymbols(): Promise<string[] | null> {
  const client = await createSupabaseServerClient();
  if (!client) return null;
  const { rows, complete } = await fetchAllRows<{ symbol: string }>((from, to) => {
    const query = client.from('stock_tickers').select('symbol').eq('is_active', true).eq('scan_enabled', true).order('symbol');
    return from === 0 ? query.limit(POSTGREST_PAGE_SIZE) : query.range(from, to);
  });
  // Part of the list is not the active set: do not claim to know it.
  return complete ? rows.map((row) => row.symbol) : null;
}

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get('active') === '1') {
    const activeSymbols = await activeScanSymbols().catch(() => null);
    return NextResponse.json({ ok: true, activeSymbols }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
  const nothing = () => NextResponse.json({ ok: true, count: null, categories: null, symbols: null, coverage: null });
  try {
    const kept = await cacheGet<Scored>(KEY);
    if (kept) return NextResponse.json({ ok: true, ...kept });
    const data = await getDashboardData();
    if (data.mode !== 'supabase') return nothing();
    if (data.signals.length === 0 && !data.latestRun?.coverage) return nothing();
    const categoryOf = new Map(data.tickers.map((ticker) => [ticker.symbol, ticker.category]));
    const categories: Record<string, number> = {};
    for (const { symbol } of data.signals) {
      const category = categoryOf.get(symbol) ?? 'unknown';
      categories[category] = (categories[category] ?? 0) + 1;
    }
    const scored: Scored = { count: data.signals.length, categories, symbols: data.signals.map((signal) => signal.symbol), coverage: data.latestRun?.coverage ?? null };
    await cacheSet(KEY, scored, KEEP_SECONDS);
    return NextResponse.json({ ok: true, ...scored });
  } catch {
    return nothing();
  }
}
