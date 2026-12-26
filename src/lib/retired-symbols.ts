/**
 * Symbols nothing should price any more. A retired ticker can still return a quote - Yahoo serves a
 * different fund under ANSS - so asking the price source is not a safe way to find out.
 *
 * Two sources: the names checked and retired by hand (contracts/ended-listings.json, and all a copy with no
 * database has), and any ticker the database has switched off since.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { ENDED_SYMBOLS } from '@/lib/ended-listings';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

const CACHE_KEY = 'tickers:retired:v1';
const CACHE_SECONDS = 3600;

async function switchedOff(): Promise<string[]> {
  const hit = await cacheGet<string[]>(CACHE_KEY);
  if (hit) return hit;
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return [];
    const { data, error } = await admin.from('stock_tickers').select('symbol').eq('is_active', false).limit(1000);
    // A failed read is not cached: the next ask tries again.
    if (error || !data) return [];
    const symbols = data.map((row) => String(row.symbol).toUpperCase());
    await cacheSet(CACHE_KEY, symbols, CACHE_SECONDS);
    return symbols;
  } catch {
    return [];
  }
}

export async function isRetired(symbol: string): Promise<boolean> {
  const upper = symbol.trim().toUpperCase();
  return ENDED_SYMBOLS.includes(upper) || (await switchedOff()).includes(upper);
}

/** The same test for a page of names: the retired list is read once, not once a name, and not at all for no names. */
export async function retiredAmong(symbols: readonly string[]): Promise<Set<string>> {
  if (symbols.length === 0) return new Set();
  const off = new Set([...ENDED_SYMBOLS, ...(await switchedOff())]);
  return new Set(symbols.filter((symbol) => off.has(symbol.trim().toUpperCase())));
}
