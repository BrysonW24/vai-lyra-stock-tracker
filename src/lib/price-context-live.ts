/** Reads the newest stored price multiples of every scanned name, for priceContext. Stored rows only: no market call. */
import { cacheGet, cacheSet } from '@/lib/cache';
import { plainSourceName } from '@/lib/market/cap-currency';
import { priceContext, type PriceContext, type PriceRow } from '@/lib/price-context';
import { SCANNED_NAMES } from '@/lib/sec/names';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** v2: each row also carries the day it was stored and its source. */
const CACHE_KEY = 'fundamentals:price-multiples:v2';
/** The rows change once a night. */
const KEEP_SECONDS = 6 * 3_600;
/** A name whose snapshot is older than this has stopped being read, so it is not compared. */
const MAX_AGE_DAYS = 7;

const num = (value: unknown): number | null => {
  const n = value === null || value === undefined || value === '' ? NaN : Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Newest row per name out of rows sorted newest first. */
export function newestMultiples(rows: ReadonlyArray<{ symbol?: unknown; pe?: unknown; price_to_sales?: unknown; snapshot_date?: unknown; source_name?: unknown }>): PriceRow[] {
  const scanned = new Set(SCANNED_NAMES.map(([symbol]) => symbol));
  const newest = new Map<string, PriceRow>();
  for (const row of rows) {
    const symbol = String(row.symbol ?? '').toUpperCase();
    if (!scanned.has(symbol) || newest.has(symbol)) continue;
    const asOf = typeof row.snapshot_date === 'string' && /^\d{4}-\d\d-\d\d/.test(row.snapshot_date) ? row.snapshot_date.slice(0, 10) : null;
    const source = plainSourceName(row.source_name)?.slice(0, 80) ?? '';
    newest.set(symbol, { symbol, pe: num(row.pe), priceToSales: num(row.price_to_sales), ...(asOf ? { asOf } : {}), ...(source ? { source } : {}) });
  }
  return [...newest.values()];
}

/** Null for a name with no figures to compare, and when they could not be read. */
export async function getPriceContext(symbol: string, now = new Date()): Promise<PriceContext | null> {
  try {
    let rows = await cacheGet<PriceRow[]>(CACHE_KEY);
    if (!rows) {
      const db = await createSupabaseServerClient();
      if (!db) return null;
      const since = new Date(now.getTime() - MAX_AGE_DAYS * 86_400_000).toISOString().slice(0, 10);
      const { data, error } = await db
        .from('fundamental_snapshots')
        .select('symbol,pe,price_to_sales,snapshot_date,source_name')
        .gte('snapshot_date', since)
        .order('snapshot_date', { ascending: false })
        .limit(1000);
      if (error || !data) return null;
      rows = newestMultiples(data as Array<Record<string, unknown>>);
      if (rows.length) await cacheSet(CACHE_KEY, rows, KEEP_SECONDS);
    }
    return priceContext(symbol.toUpperCase(), rows);
  } catch {
    return null;
  }
}
