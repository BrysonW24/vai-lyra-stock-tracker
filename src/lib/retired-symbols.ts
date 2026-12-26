/**
 * Symbols nothing should price any more. A retired ticker can still return a quote - Yahoo serves a
 * different fund under ANSS - so asking the price source is not a safe way to find out.
 *
 * Two sources: the names checked and retired by hand (contracts/ended-listings.json, and all a copy with no
 * database has), and any ticker the database has switched off since.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { ENDED_SYMBOLS } from '@/lib/ended-listings';
import { createHold } from '@/lib/server-hold';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

const CACHE_KEY = 'tickers:retired:v1';
const CACHE_SECONDS = 3600;

/** How long this server answers from its own memory. A name switched off shows as retired at most this much later. */
const HELD_SECONDS = 60;
const held = createHold<string[]>();
let asking: Promise<string[]> | null = null;

/** Null when the list could not be read: that answer is not held, so the next ask tries again. */
async function readSwitchedOff(): Promise<string[] | null> {
  try {
    const admin = createSupabaseAdminClient();
    // With no database nothing is ever switched off, so the store is not asked either.
    if (!admin) return [];
    const hit = await cacheGet<string[]>(CACHE_KEY);
    if (hit) return hit;
    const { data, error } = await admin.from('stock_tickers').select('symbol').eq('is_active', false).limit(1000);
    if (error || !data) return null;
    const symbols = data.map((row) => String(row.symbol).toUpperCase());
    await cacheSet(CACHE_KEY, symbols, CACHE_SECONDS);
    return symbols;
  } catch {
    return null;
  }
}

/** One page asks about every scanned name, so questions that arrive together share one read. */
async function switchedOff(): Promise<string[]> {
  const kept = held.get(CACHE_KEY);
  if (kept) return kept;
  asking ??= readSwitchedOff()
    .then((symbols) => {
      if (symbols) held.set(CACHE_KEY, symbols, HELD_SECONDS);
      return symbols ?? [];
    })
    .finally(() => { asking = null; });
  return asking;
}

export async function isRetired(symbol: string): Promise<boolean> {
  const upper = symbol.trim().toUpperCase();
  return ENDED_SYMBOLS.includes(upper) || (await switchedOff()).includes(upper);
}
