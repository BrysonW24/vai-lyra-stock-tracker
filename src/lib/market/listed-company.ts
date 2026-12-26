import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

/**
 * The name of a company the weekly list (`reference_stocks`) holds by name alone: Finnhub lists it and has no profile
 * for it, so its size, industry and website are not known. Null for a company with any of the three, for a symbol the
 * list does not hold, and when the read fails: the page then claims nothing about it.
 */
export async function listedByNameOnly(symbol: string): Promise<string | null> {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await supabase
      .from('reference_stocks')
      .select('name,market_cap_m,industry,domain')
      .eq('symbol', symbol.trim().toUpperCase())
      .limit(1);
    const row = error ? null : data?.[0];
    if (!row?.name || row.market_cap_m !== null || row.industry !== null || row.domain !== null) return null;
    return String(row.name);
  } catch {
    return null;
  }
}
