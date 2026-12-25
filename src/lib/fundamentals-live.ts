/**
 * A name's company figures (board row 631): the newest row the nightly fundamentals worker wrote to
 * `fundamental_snapshots` (Finnhub company profile and basic financials), with where it came from and when.
 *
 * Read only, server side. Units are the worker's (workers/fundamentals_worker/fundamentals_provider.py):
 * market cap in billions of US dollars (left out when nothing says it is in dollars), growth and margins already in percent, ratios as plain numbers.
 * Nothing here is recomputed: the screen formats what was stored.
 */
import { checkedCap, listedCurrencies } from '@/lib/market/cap-currency';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface FundamentalsSource {
  name: string;
  url: string | null;
  readAt: string | null;
}

export interface TickerFundamentals {
  symbol: string;
  /** The day the snapshot is for (YYYY-MM-DD). */
  snapshotDate: string;
  marketCapBillions: number | null;
  /** Why the market cap is left out, in one sentence. Absent or null when nothing was left out. */
  marketCapNote?: string | null;
  revenueGrowthPct: number | null;
  grossMarginPct: number | null;
  operatingMarginPct: number | null;
  epsGrowthPct: number | null;
  pe: number | null;
  forwardPe: number | null;
  priceToSales: number | null;
  evToEbitda: number | null;
  source: FundamentalsSource | null;
}

export type FundamentalsRead =
  | { status: 'ok'; fundamentals: TickerFundamentals }
  /** The database answered and has no row for the name. */
  | { status: 'none' }
  /** The database could not be read just now. */
  | { status: 'unavailable' }
  /** This copy has no database (Solo): nothing is stored to show. */
  | { status: 'no_database' };

export interface FundamentalsRow {
  symbol?: string | null;
  snapshot_date?: string | null;
  market_cap?: number | string | null;
  revenue_growth_yoy?: number | string | null;
  gross_margin?: number | string | null;
  operating_margin?: number | string | null;
  eps_growth?: number | string | null;
  pe?: number | string | null;
  forward_pe?: number | string | null;
  price_to_sales?: number | string | null;
  ev_to_ebitda?: number | string | null;
  source_name?: string | null;
  source_url?: string | null;
  read_at?: string | null;
}

const COLUMNS =
  'symbol,snapshot_date,market_cap,revenue_growth_yoy,gross_margin,operating_margin,eps_growth,pe,forward_pe,price_to_sales,ev_to_ebitda,source_name,source_url,read_at';

/** numeric columns arrive as strings from PostgREST; anything not a finite number is "not read". */
function num(value: number | string | null | undefined): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** A link is only kept when it is an https address; a stored source name stands on its own otherwise. */
function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export function mapFundamentalsRow(row: FundamentalsRow, listed: Record<string, string> = {}): TickerFundamentals | null {
  if (!row.symbol || !row.snapshot_date) return null;
  const day = row.snapshot_date.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const cap = checkedCap(row, listed);
  const fundamentals: TickerFundamentals = {
    symbol: row.symbol.toUpperCase(),
    snapshotDate: day,
    marketCapBillions: num(cap.marketCap),
    marketCapNote: cap.note,
    revenueGrowthPct: num(row.revenue_growth_yoy),
    grossMarginPct: num(row.gross_margin),
    operatingMarginPct: num(row.operating_margin),
    epsGrowthPct: num(row.eps_growth),
    pe: num(row.pe),
    forwardPe: num(row.forward_pe),
    priceToSales: num(row.price_to_sales),
    evToEbitda: num(row.ev_to_ebitda),
    source: cap.sourceName ? { name: cap.sourceName, url: safeUrl(row.source_url), readAt: row.read_at ?? null } : null,
  };
  // A row of blanks is not a snapshot: say "none" rather than draw a panel of dashes.
  const figures = [
    fundamentals.marketCapBillions, fundamentals.revenueGrowthPct, fundamentals.grossMarginPct, fundamentals.operatingMarginPct,
    fundamentals.epsGrowthPct, fundamentals.pe, fundamentals.forwardPe, fundamentals.priceToSales, fundamentals.evToEbitda,
  ];
  return figures.some((value) => value !== null) ? fundamentals : null;
}

/** The newest stored snapshot for one name. Never throws: a failure is 'unavailable', never a blank page. */
export async function getTickerFundamentals(symbol: string): Promise<FundamentalsRead> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: 'no_database' };
  try {
    const { data, error } = await supabase
      .from('fundamental_snapshots')
      .select(COLUMNS)
      .eq('symbol', symbol.toUpperCase())
      .order('snapshot_date', { ascending: false })
      .limit(1);
    if (error) return { status: 'unavailable' };
    const row = (data as FundamentalsRow[] | null)?.[0];
    const fundamentals = row ? mapFundamentalsRow(row, await listedCurrencies(supabase, [row])) : null;
    return fundamentals ? { status: 'ok', fundamentals } : { status: 'none' };
  } catch {
    return { status: 'unavailable' };
  }
}
