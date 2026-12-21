import { NextResponse } from 'next/server';
import { resolveGovAwards } from '@/lib/ingestion/usaspending';
import { storeLiveAwards } from '@/lib/ingestion/store-awards';
import { fetchNewContracts, storeNewContracts, type Company } from '@/lib/ingestion/new-contracts';
import { cached } from '@/lib/cache';
import { THEME_COMPANIES } from '@/lib/world-radar';
import { createSupabaseServiceClient } from '@/lib/supabase/server';

// Node runtime (uses the shared cache + resilience helpers); revalidated by the 6h cache inside
// resolveGovAwards, so this route is cheap even under frequent polling.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Live government-award ingestion endpoint - the continuous-fetch proof. GET returns the flagship
 * gov-award set: real USAspending federal contract awards for the small-cap watchlist, merged over
 * the curated sample, with explicit provenance ('live' | 'mixed' | 'sample') so the caller can
 * disclose staleness. The underlying pull is cached 6h and degrades to the sample on any failure, so
 * this is safe to call on the request path and safe to warm from a cron tick.
 *
 * Public GET: federal award data is public and no secret is involved. It also keeps the live awards it
 * read (migration 095), but only when the 6h cache has refreshed since the last keep, so polling the
 * route cannot drive writes.
 */
let lastKeptFetchAt = '';
let lastKeptNewAt = '';

/** This week's new contracts (all departments), read at most every 6 hours and kept once per read. */
async function keepNewContracts() {
  const db = createSupabaseServiceClient();
  if (!db) return { status: 'unavailable' as const, stored: 0 };
  const read = await cached('ingestion:gov-awards:new-contracts:v1', 6 * 60 * 60, async () => {
    const names = await db.from('stock_tickers').select('symbol, company_name').eq('is_active', true).limit(2000);
    const companies: Company[] = [
      ...THEME_COMPANIES.map((c) => ({ symbol: c.symbol, name: c.name })),
      ...(names.data ?? []).flatMap((r) => (r.company_name ? [{ symbol: String(r.symbol), name: String(r.company_name) }] : [])),
    ];
    return { ...(await fetchNewContracts(companies)), fetchedAt: new Date().toISOString() };
  });
  if (!read.ok) return { status: 'unavailable' as const, stored: 0 };
  if (read.fetchedAt === lastKeptNewAt) return { status: 'ok' as const, stored: 0 };
  const stored = await storeNewContracts(db, read.contracts, read.fetchedAt);
  if (stored === null) {
    console.warn('[gov-awards] new contracts not saved (is migration 122 applied?)');
    return { status: 'not_saved' as const, stored: 0 };
  }
  lastKeptNewAt = read.fetchedAt;
  return { status: 'ok' as const, stored };
}

export async function GET() {
  const resolved = await resolveGovAwards();
  // Keep what was read, with its source link (migration 095; a no-op until it is applied).
  let stored = 0;
  if (resolved.fetchedAt !== lastKeptFetchAt) {
    lastKeptFetchAt = resolved.fetchedAt;
    stored = await storeLiveAwards(createSupabaseServiceClient(), resolved.awards, resolved.fetchedAt);
  }
  // Never fails the awards answer: its own status says what happened.
  const newContracts = await keepNewContracts().catch(() => ({ status: 'unavailable' as const, stored: 0 }));
  return NextResponse.json(
    {
      ok: true,
      newContracts,
      source: resolved.source,
      fetchedAt: resolved.fetchedAt,
      counts: {
        total: resolved.awards.length,
        live: resolved.liveAwardCount,
        recipientsQueried: resolved.recipientsQueried,
        recipientsWithAwards: resolved.recipientsWithAwards,
        stored,
      },
      awards: resolved.awards,
    },
    { headers: { 'cache-control': 'public, max-age=0, s-maxage=1800, stale-while-revalidate=21600' } },
  );
}
