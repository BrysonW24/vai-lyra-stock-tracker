/**
 * Server-side IPO reads: the Supabase `ipos` table (filled nightly by
 * workers/events_worker from the Finnhub IPO calendar) with the static editorial
 * seed as demo fallback. Kept out of ipos.ts so that module stays importable from
 * client components - this one touches next/headers via the server client.
 *
 * Without Supabase the bundled sample is shown, labelled. With it, the list is only ever what the
 * sync wrote: demo rows are dropped, an old sync is 'stale', a failed read is 'unavailable'.
 */
import { isDemoIpoRow } from '@/lib/ipos-demo-rows';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  getIpos,
  getIpoBySymbol,
  hydrateIpoSeed,
  withEffectiveStatus,
  type IpoCategory,
  type IpoCompany,
  type IpoSeed,
  type IpoStatus,
} from '@/lib/ipos';

export type IpoSource = 'live' | 'stale' | 'sample' | 'unavailable';

/** The sync is nightly; this allows for a few missed runs. */
const STALE_AFTER_MS = 4 * 86_400_000;

export interface IpoDataset {
  ipos: IpoCompany[];
  /** 'live' = synced recently; 'stale' = not synced lately (or never); 'sample' = bundled seed. */
  source: IpoSource;
  /** When the rows were last synced (ISO), null when there are none. */
  updatedAt: string | null;
}

interface IpoRow {
  symbol?: string;
  company_name?: string;
  ipo_date?: string;
  exchange?: string;
  category?: string;
  status?: string;
  offer_price?: number | string;
  offer_price_high?: number | string | null;
  shares_offered_m?: number | string;
  proceeds_usd_m?: number | string;
  valuation_usd_m?: number | string;
  revenue_ttm_usd_m?: number | string | null;
  revenue_growth_pct?: number | string | null;
  gross_margin_pct?: number | string | null;
  net_income_usd_m?: number | string | null;
  profitable?: boolean | null;
  employees?: number | null;
  products?: unknown;
  notable_projects?: unknown;
  key_people?: unknown;
  description?: string | null;
  domain?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
  source_name?: string | null;
  source_url?: string | null;
  read_at?: string | null;
}

const STATUSES: ReadonlySet<string> = new Set(['upcoming', 'priced', 'recent', 'unconfirmed']);
const CATEGORIES: ReadonlySet<string> = new Set([
  'mega_cap_platform', 'ai_infrastructure', 'semiconductor', 'software',
  'cloud_data', 'cybersecurity', 'consumer_internet', 'fintech_tech',
]);

function num(v: number | string | null | undefined): number | undefined {
  if (v === null || v === undefined) return undefined;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** Map a snake_case table row to the frontend shape; null when required fields are missing. */
/** Positive value or NaN: the nightly worker writes literal 0.0 placeholders, and a
 *  zero raise/valuation/offer price is not a measurement - NaN renders '-' and is
 *  excluded from sums/rankings (2026-08-14 audit). */
function posNum(v: number | string | null | undefined): number {
  const n = num(v);
  return n !== undefined && n > 0 ? n : Number.NaN;
}

export function mapIpoRow(row: IpoRow): IpoCompany | null {
  if (!row.symbol || !row.company_name || !row.ipo_date) return null;
  // A status Lyra does not know (withdrawn, postponed, a listing the provider no longer names) is left out: it must never read as a listing that is still coming.
  if (row.status && !STATUSES.has(row.status)) return null;
  const offerPrice = posNum(row.offer_price);

  const seed: IpoSeed = {
    symbol: row.symbol,
    companyName: row.company_name,
    ipoDate: row.ipo_date,
    exchange: row.exchange ?? '-',
    // Unknown live categories (the worker writes 'pending' - Finnhub has no sector)
    // render honestly as uncategorised, never asserted as Software (2026-08-14 audit).
    category: (CATEGORIES.has(row.category ?? '') ? row.category : 'uncategorised') as IpoCategory,
    status: (STATUSES.has(row.status ?? '') ? row.status : 'upcoming') as IpoStatus,
    offerPrice,
    offerPriceHigh: (() => { const high = posNum(row.offer_price_high); return Number.isFinite(high) && high > offerPrice ? high : undefined; })(),
    sharesOfferedM: posNum(row.shares_offered_m),
    proceedsUsdM: posNum(row.proceeds_usd_m),
    valuationUsdM: posNum(row.valuation_usd_m),
    revenueTtmUsdM: num(row.revenue_ttm_usd_m),
    revenueGrowthPct: num(row.revenue_growth_pct),
    grossMarginPct: num(row.gross_margin_pct),
    netIncomeUsdM: num(row.net_income_usd_m),
    // The stored column defaults to false, so false alone means "not measured" unless net income says otherwise.
    profitable: row.profitable === true ? true : Number.isFinite(num(row.net_income_usd_m)) ? (num(row.net_income_usd_m) as number) > 0 : null,
    employees: row.employees ?? undefined,
    products: strArray(row.products),
    notableProjects: strArray(row.notable_projects),
    keyPeople: Array.isArray(row.key_people)
      ? (row.key_people as { name?: string; role?: string }[])
          .filter((p) => typeof p?.name === 'string' && typeof p?.role === 'string')
          .map((p) => ({ name: p.name as string, role: p.role as string }))
      : [],
    description: row.description ?? '',
    domain: row.domain ?? '',
    ...(row.source_name ? { source: { name: row.source_name, url: row.source_url ?? null, readAt: row.read_at ?? null } } : {}),
  };
  return hydrateIpoSeed(seed);
}

/** The worker upserts `created_at` on every sync and leaves `updated_at` at first insert. */
function syncedAt(row: IpoRow): string {
  return [row.created_at, row.updated_at].filter((v): v is string => Boolean(v)).sort().at(-1) ?? '';
}

/** All IPOs for the radar. */
export async function getIposLive(now: Date = new Date()): Promise<IpoDataset> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ipos: withEffectiveStatus(getIpos(), now), source: 'sample', updatedAt: null };

  const unavailable: IpoDataset = { ipos: [], source: 'unavailable', updatedAt: null };
  try {
    const { data, error } = await supabase.from('ipos').select('*').limit(300);
    if (error || !data) return unavailable;

    const rows = (data as IpoRow[]).filter((row) => !isDemoIpoRow(row));
    const mapped = rows.map(mapIpoRow).filter((i): i is IpoCompany => i !== null);
    const updatedAt = rows.map(syncedAt).filter(Boolean).sort().at(-1) ?? null;
    const fresh = updatedAt !== null && now.getTime() - Date.parse(updatedAt) <= STALE_AFTER_MS;

    return {
      ipos: withEffectiveStatus(mapped, now).sort((a, b) => b.valuationUsdM - a.valuationUsdM),
      source: fresh ? 'live' : 'stale',
      updatedAt,
    };
  } catch {
    return unavailable;
  }
}

/** Single IPO by symbol: live row when available, sample fallback, undefined when unknown, 'unavailable' when the read failed. */
export interface IpoLookup {
  ipo: IpoCompany;
  /** 'live' = row from the nightly sync; 'sample' = bundled editorial seed record. */
  source: 'live' | 'sample';
}

/** The read itself failed. It is not the sample and it is not "no such listing": the page says the calendar could not be read. */
export interface IpoLookupFailed {
  source: 'unavailable';
}

export async function getIpoBySymbolLive(symbol: string, now: Date = new Date()): Promise<IpoLookup | IpoLookupFailed | undefined> {
  const fallback = (): IpoLookup | undefined => {
    const ipo = getIpoBySymbol(symbol);
    return ipo ? { ipo: withEffectiveStatus([ipo], now)[0], source: 'sample' } : undefined;
  };
  const failed: IpoLookupFailed = { source: 'unavailable' };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return fallback();

  try {
    const { data, error } = await supabase.from('ipos').select('*').ilike('symbol', symbol).limit(1);
    // A read that failed says nothing about the listing: never the sample in its place, and never "not found".
    if (error || !data) return failed;
    if (data.length === 0 || isDemoIpoRow(data[0] as IpoRow)) return fallback();
    const mapped = mapIpoRow(data[0] as IpoRow);
    return mapped ? { ipo: withEffectiveStatus([mapped], now)[0], source: 'live' } : fallback();
  } catch {
    return failed;
  }
}
