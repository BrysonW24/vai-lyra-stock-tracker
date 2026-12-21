import { after, NextResponse } from 'next/server';
import { resolveGovAwards } from '@/lib/ingestion/usaspending';
import { storeLiveAwards } from '@/lib/ingestion/store-awards';
import { fetchNewContracts, storeNewContracts, type Company } from '@/lib/ingestion/new-contracts';
import { cacheGet, cacheSet } from '@/lib/cache';
import { THEME_COMPANIES } from '@/lib/world-radar';
import { createSupabaseServiceClient } from '@/lib/supabase/server';

// Node runtime (uses the shared cache + resilience helpers); revalidated by the 6h cache inside
// resolveGovAwards, so this route is cheap even under frequent polling.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// The new-contract read runs after the reply and can take over 20 seconds.
export const maxDuration = 60;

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

const NEW_KEY = 'ingestion:gov-awards:new-contracts:v2';
const KEPT_SECONDS = 6 * 60 * 60;
// A failed read is remembered only briefly, so one timeout cannot cost the once-a-day cron its list.
const FAILED_SECONDS = 5 * 60;

/** This week's new contracts (all departments): read and kept at most every 6 hours. Logs counts only. */
async function keepNewContracts(): Promise<void> {
  const db = createSupabaseServiceClient();
  if (!db || (await cacheGet<boolean>(NEW_KEY)) !== null) return;
  const names = await db.from('stock_tickers').select('symbol, company_name').eq('is_active', true).limit(2000);
  const companies: Company[] = [
    ...THEME_COMPANIES.map((c) => ({ symbol: c.symbol, name: c.name })),
    ...(names.data ?? []).flatMap((r) => (r.company_name ? [{ symbol: String(r.symbol), name: String(r.company_name) }] : [])),
  ];
  const read = names.error ? { ok: false as const } : await fetchNewContracts(companies);
  const stored = read.ok ? await storeNewContracts(db, read.contracts, new Date().toISOString()) : null;
  if (stored === null) {
    console.warn(read.ok ? '[gov-awards] new contracts not saved (is migration 122 applied?)' : '[gov-awards] new contracts not read');
    await cacheSet(NEW_KEY, false, FAILED_SECONDS);
    return;
  }
  console.info(`[gov-awards] new contracts kept: ${stored}`);
  await cacheSet(NEW_KEY, true, KEPT_SECONDS);
}

export async function GET() {
  const resolved = await resolveGovAwards();
  // Keep what was read, with its source link (migration 095; a no-op until it is applied).
  let stored = 0;
  if (resolved.fetchedAt !== lastKeptFetchAt) {
    lastKeptFetchAt = resolved.fetchedAt;
    stored = await storeLiveAwards(createSupabaseServiceClient(), resolved.awards, resolved.fetchedAt);
  }
  // After the reply: the source can take 20 seconds and the card reading this route gives up at 8.
  after(() => keepNewContracts().catch(() => console.warn('[gov-awards] new contracts failed')));
  return NextResponse.json(
    {
      ok: true,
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
