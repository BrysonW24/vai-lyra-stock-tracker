import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { sizeOf, type CompanySize } from '@/lib/company-size';
import { rankTickers, SEED_ASX_TICKERS, UNIVERSE_TICKERS, type UniverseTicker } from '@/lib/universe';

export const runtime = 'nodejs';

const LIMIT = 12;

interface Row {
  symbol: string;
  name: string;
  exchange: string | null;
  currency: string | null;
  market_cap_m: number | null;
  domain: string | null;
}

/** Strips what a typed symbol may carry that the table does not. Letters, digits, dot, dash and space only. */
function clean(raw: string): string {
  return raw.trim().replace(/^\$/, '').replace(/[^A-Za-z0-9.\- ]/g, '').slice(0, 40);
}

/**
 * Type-ahead from the weekly reference list (`reference_stocks`, board row 442): symbol or name
 * match, biggest company first. Where the table is not applied, empty or unreadable, the bundled
 * starter list answers instead and says so in `source`.
 */
/**
 * Sizes for a list of symbols: `?symbols=NVDA,CBA.AX` -> { sizes: { NVDA: { tier, marketCapUsdM } } }.
 * A symbol the reference list does not hold, or holds with no market cap, is simply absent.
 */
async function sizes(symbolsParam: string): Promise<NextResponse> {
  const symbols = [...new Set(symbolsParam.split(',').map((s) => clean(s).toUpperCase()).filter(Boolean))].slice(0, 200);
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!symbols.length || !url || !key) return NextResponse.json({ sizes: {}, source: 'none' });
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const [caps, fx] = await Promise.all([
      supabase.from('reference_stocks').select('symbol,currency,market_cap_m').in('symbol', symbols),
      supabase.from('market_context_snapshots').select('payload').order('captured_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (caps.error || !caps.data) return NextResponse.json({ sizes: {}, source: 'none' });
    const audusd = Number((fx.data?.payload as Record<string, unknown> | null)?.audusd_price);
    const rates: Record<string, number> = Number.isFinite(audusd) && audusd > 0 ? { AUD: audusd } : {};
    const found: Record<string, CompanySize> = {};
    for (const row of caps.data as Array<{ symbol: string; currency: string | null; market_cap_m: number | null }>) {
      const size = sizeOf(row.market_cap_m, row.currency, rates);
      if (size) found[row.symbol] = size;
    }
    return NextResponse.json({ sizes: found, source: 'reference' }, { headers: { 'cache-control': 'public, s-maxage=3600, stale-while-revalidate=86400' } });
  } catch {
    return NextResponse.json({ sizes: {}, source: 'none' });
  }
}

export async function GET(request: NextRequest) {
  const symbolsParam = request.nextUrl.searchParams.get('symbols');
  if (symbolsParam) return sizes(symbolsParam);
  const q = clean(request.nextUrl.searchParams.get('q') ?? '');
  if (!q) return NextResponse.json({ stocks: [], source: 'none' });
  const seed = (): UniverseTicker[] => rankTickers([...UNIVERSE_TICKERS, ...SEED_ASX_TICKERS], q, LIMIT);
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ stocks: seed(), source: 'seed' });
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await supabase
      .from('reference_stocks')
      .select('symbol,name,exchange,currency,market_cap_m,domain')
      .or(`symbol.ilike.${q}%,name.ilike.%${q}%`)
      .order('market_cap_m', { ascending: false, nullsFirst: false })
      .limit(40);
    if (error || !data || data.length === 0) return NextResponse.json({ stocks: seed(), source: 'seed' });
    const listed = (data as Row[]).map(
      (row): UniverseTicker => ({ symbol: row.symbol, name: row.name, exchange: row.exchange, currency: row.currency, marketCapM: row.market_cap_m, domain: row.domain }),
    );
    // The rank puts the obvious pick first; size breaks ties, because the list arrives biggest first.
    const stocks = rankTickers(listed, q, LIMIT);
    return NextResponse.json({ stocks, source: 'reference' }, { headers: { 'cache-control': 'public, s-maxage=3600, stale-while-revalidate=86400' } });
  } catch {
    return NextResponse.json({ stocks: seed(), source: 'seed' });
  }
}
