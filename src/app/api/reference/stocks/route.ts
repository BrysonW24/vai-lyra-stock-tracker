import { NextResponse, type NextRequest } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { asxFeedEnabled, canReadAsxFeed, readAsxDirectory } from '@/lib/market/eodhd-asx';
import { sizeOf, toUsdM, type CompanySize, type UsdRates } from '@/lib/company-size';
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

/** US dollars for one Australian dollar, from the newest saved market read. Empty when there is none. */
async function usdRates(supabase: Pick<SupabaseClient, 'from'>): Promise<UsdRates> {
  const { data } = await supabase.from('market_context_snapshots').select('payload').order('captured_at', { ascending: false }).limit(1).maybeSingle();
  const audusd = Number((data?.payload as Record<string, unknown> | null)?.audusd_price);
  return Number.isFinite(audusd) && audusd > 0 ? { AUD: audusd } : {};
}

/**
 * Type-ahead from the weekly reference list (`reference_stocks`, board row 442): symbol or name
 * match, biggest company first. Where the table is not applied, empty or unreadable, the bundled
 * starter list answers instead and says so in `source`.
 */
/** `?symbols=A,B` answers each symbol's market value in US$ millions, for ordering a read by size. */
async function sizesFor(raw: string): Promise<NextResponse> {
  const symbols = [...new Set(raw.split(',').map((symbol) => clean(symbol).toUpperCase()).filter(Boolean))].slice(0, 40);
  const sizes: Record<string, number | null> = {};
  const currencies: Record<string, string | null> = {};
  for (const ticker of [...UNIVERSE_TICKERS, ...SEED_ASX_TICKERS]) {
    if (!symbols.includes(ticker.symbol.toUpperCase())) continue;
    sizes[ticker.symbol.toUpperCase()] = ticker.marketCapM ?? null;
    currencies[ticker.symbol.toUpperCase()] = ticker.currency ?? null;
  }
  let rates: UsdRates = {};
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && key && symbols.length > 0) {
    try {
      const supabase = createClient(url, key, { auth: { persistSession: false } });
      const [caps, read] = await Promise.all([
        supabase.from('reference_stocks').select('symbol,market_cap_m,currency').in('symbol', symbols),
        usdRates(supabase),
      ]);
      rates = read;
      if (!caps.error && caps.data) {
        for (const row of caps.data as Array<{ symbol: string; market_cap_m: number | null; currency: string | null }>) {
          if (row.market_cap_m === null) continue;
          sizes[row.symbol.toUpperCase()] = row.market_cap_m;
          currencies[row.symbol.toUpperCase()] = row.currency;
        }
      }
    } catch {
      /* the starter list already answered what it could */
    }
  }
  // The size band per name: the cap is in the listing currency, so it is turned into US dollars first; a name with
  // no cap or no rate for its currency has no band (absent, never guessed).
  const tiers: Record<string, CompanySize> = {};
  for (const [symbol, cap] of Object.entries(sizes)) {
    const size = sizeOf(cap, currencies[symbol], rates);
    if (size) tiers[symbol] = size;
  }
  return NextResponse.json({ sizes, tiers, usdPer: rates }, { headers: { 'cache-control': 'public, s-maxage=3600, stale-while-revalidate=86400' } });
}

export async function GET(request: NextRequest) {
  const symbolsParam = request.nextUrl.searchParams.get('symbols');
  if (symbolsParam !== null) return sizesFor(symbolsParam);
  const typed = request.nextUrl.searchParams.get('q') ?? '';
  const asxOnly = /^(ASX:)|\.(AX|ASX)$/i.test(typed.trim());
  const q = clean(typed.trim().replace(/^ASX:/i, '').replace(/\.ASX$/i, '.AX'));
  if (!q) return NextResponse.json({ stocks: [], source: 'none' });
  const asx = q.length >= 2 && await canReadAsxFeed() ? await readAsxDirectory() : [];
  const asxMatches = rankTickers(asx, q, LIMIT);
  const merge = (other: UniverseTicker[]): UniverseTicker[] => {
    const unique = new Map<string, UniverseTicker>();
    for (const row of [...other, ...asxMatches]) {
      if (asxOnly && !row.symbol.endsWith('.AX')) continue;
      unique.set(row.symbol, { ...unique.get(row.symbol), ...row });
    }
    return rankTickers([...unique.values()], q, LIMIT);
  };
  const seed = () => NextResponse.json({
    stocks: merge([...UNIVERSE_TICKERS, ...SEED_ASX_TICKERS]), source: asxMatches.length ? 'eodhd-asx' : 'seed',
  }, asxFeedEnabled() ? { headers: { 'cache-control': 'private, no-store' } } : undefined);
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return seed();
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const matches = () => supabase
      .from('reference_stocks')
      .select('symbol,name,exchange,currency,market_cap_m,domain')
      .or(`symbol.ilike.${q}%,name.ilike.%${q}%`);
    // Asked for apart, so the big raw figures of a yen or rupiah company cannot use up the rows a US one needs.
    const [near, far, rates] = await Promise.all([
      matches().in('currency', ['USD', 'AUD']).order('market_cap_m', { ascending: false, nullsFirst: false }).limit(80),
      matches().or('currency.is.null,currency.not.in.(USD,AUD)').order('market_cap_m', { ascending: false, nullsFirst: false }).limit(40),
      usdRates(supabase).catch((): UsdRates => ({})),
    ]);
    if (near.error || far.error) return seed();
    const rows = [...(near.data ?? []), ...(far.data ?? [])] as Row[];
    if (rows.length === 0) return seed();
    const listed = rows.map((row): UniverseTicker => ({
      symbol: row.symbol, name: row.name, exchange: row.exchange, currency: row.currency, marketCapM: row.market_cap_m, domain: row.domain,
      // Only an ASX listing's Australian dollars are turned over: elsewhere the label is not always the figure's currency.
      marketCapUsdM: toUsdM(row.market_cap_m, row.currency, row.symbol.toUpperCase().endsWith('.AX') ? rates : {}),
    }));
    // The rank puts the obvious pick first; a size in US dollars breaks ties.
    const stocks = merge([...SEED_ASX_TICKERS.filter((seed) => !listed.some((row) => row.symbol === seed.symbol)), ...listed]);
    return NextResponse.json({ stocks, source: asxMatches.length ? 'reference+eodhd-asx' : 'reference' }, { headers: { 'cache-control': asxFeedEnabled() ? 'private, no-store' : 'public, s-maxage=3600, stale-while-revalidate=86400' } });
  } catch {
    return seed();
  }
}
