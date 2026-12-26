import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { isSurelyUsd } from '@/lib/market/cap-currency';
import { asxFeedEnabled, canReadAsxFeed, readAsxDirectory } from '@/lib/market/eodhd-asx';
import { sizeOf, type CompanySize, type UsdRates } from '@/lib/company-size';
import { rankTickers, SEED_ASX_TICKERS, UNIVERSE_TICKERS, type UniverseTicker } from '@/lib/universe';

export const runtime = 'nodejs';

const LIMIT = 12;

interface Row {
  symbol: string;
  name: string;
  exchange: string | null;
  currency: string | null;
  country: string | null;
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
 * `?symbols=A,B` answers each symbol's size band (`tiers`, worked out in US dollars), for ordering a read by size.
 * `sizes` is the figure as the list holds it, in millions of the currency beside it there: never compare two of them.
 */
async function sizesFor(raw: string): Promise<NextResponse> {
  const symbols = [...new Set(raw.split(',').map((symbol) => clean(symbol).toUpperCase()).filter(Boolean))].slice(0, 40);
  const sizes: Record<string, number | null> = {};
  const currencies: Record<string, string | null> = {};
  const countries: Record<string, string | null> = {};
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
      const [caps, fx] = await Promise.all([
        supabase.from('reference_stocks').select('symbol,market_cap_m,currency,country').in('symbol', symbols),
        supabase.from('market_context_snapshots').select('payload').order('captured_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (!caps.error && caps.data) {
        for (const row of caps.data as Array<{ symbol: string; market_cap_m: number | null; currency: string | null; country: string | null }>) {
          if (row.market_cap_m === null) continue;
          sizes[row.symbol.toUpperCase()] = row.market_cap_m;
          currencies[row.symbol.toUpperCase()] = row.currency;
          countries[row.symbol.toUpperCase()] = row.country;
        }
      }
      const audusd = Number((fx.data?.payload as Record<string, unknown> | null)?.audusd_price);
      if (Number.isFinite(audusd) && audusd > 0) rates = { AUD: audusd };
    } catch {
      /* the starter list already answered what it could */
    }
  }
  // The size band per name: the cap is in the listing currency, so it is turned into US dollars first; a name with
  // no cap or no rate for its currency has no band (absent, never guessed). Nor has one whose currency is not certain:
  // only a US company marked USD, or an ASX listing in Australian dollars, is sized.
  const tiers: Record<string, CompanySize> = {};
  for (const [symbol, cap] of Object.entries(sizes)) {
    const certain = isSurelyUsd(currencies[symbol], countries[symbol]) || (symbol.endsWith('.AX') && currencies[symbol] === 'AUD');
    const size = certain ? sizeOf(cap, currencies[symbol], rates) : null;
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
    const read = () => supabase.from('reference_stocks').select('symbol,name,exchange,currency,country,market_cap_m,domain');
    const matches = () => read().or(`symbol.ilike.${q}%,name.ilike.%${q}%`).order('market_cap_m', { ascending: false, nullsFirst: false });
    // Asked for apart, so the big raw figures of a yen or rupiah company cannot use up the rows a US one needs, and
    // the exact symbol by itself, so a one letter symbol is found among the hundreds that start with that letter.
    const reads = await Promise.all([
      read().eq('symbol', q.toUpperCase()).limit(1),
      matches().eq('currency', 'USD').eq('country', 'US').limit(80),
      matches().or('currency.is.null,currency.neq.USD,country.is.null,country.neq.US').limit(40),
    ]);
    if (reads.some((answer) => answer.error)) return seed();
    const rows = reads.flatMap((answer) => (answer.data ?? []) as Row[]);
    if (rows.length === 0) return seed();
    const listed = rows.map((row): UniverseTicker => ({
      symbol: row.symbol, name: row.name, exchange: row.exchange, currency: row.currency, marketCapM: row.market_cap_m, domain: row.domain,
      marketCapUsdM: isSurelyUsd(row.currency, row.country) ? row.market_cap_m : null,
    }));
    // The rank puts the obvious pick first; a size known in US dollars breaks ties.
    const stocks = merge([...SEED_ASX_TICKERS.filter((seed) => !listed.some((row) => row.symbol === seed.symbol)), ...listed]);
    return NextResponse.json({ stocks, source: asxMatches.length ? 'reference+eodhd-asx' : 'reference' }, { headers: { 'cache-control': asxFeedEnabled() ? 'private, no-store' : 'public, s-maxage=3600, stale-while-revalidate=86400' } });
  } catch {
    return seed();
  }
}
