import { after, NextResponse } from 'next/server';
import { resolveGovAwards, type ResolvedGovAwards } from '@/lib/ingestion/usaspending';
import { storeLiveAwards } from '@/lib/ingestion/store-awards';
import { fetchNewContracts, storeNewContracts, type Company } from '@/lib/ingestion/new-contracts';
import { cacheGet, cacheSet } from '@/lib/cache';
import { THEME_COMPANIES } from '@/lib/world-radar';
import { createSupabaseServiceClient } from '@/lib/supabase/server';

// Node runtime (uses the shared cache + resilience helpers). resolveGovAwards asks for each company at most
// every six hours, so this route is cheap even under frequent polling.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// The rest of the companies and the new-contract read run after the reply: up to 40 and over 20 seconds, side by side.
export const maxDuration = 60;

/**
 * Live government-award ingestion endpoint. GET returns the real USAspending federal contract awards for the
 * small-cap watchlist ('live', or 'none' with none). The source is slow, so what is held is returned at once
 * and the companies still due are read after the reply: safe on the request path, and safe to warm from a cron tick.
 * A read nobody answered is `ok: false`, never an empty list that reads as "no contracts".
 *
 * Public GET: federal award data is public and no secret is involved. It also stores the live awards it
 * read (migration 095), but only when something newer has been read since the last store, so polling the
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

/** Home gives this route eight seconds, so with nothing held it answers inside them. */
const ROUTE_WAIT_MS = 6_000;

/** Store what was read, each award with its source link and its own read time (migration 095). */
async function keep(read: ResolvedGovAwards): Promise<number> {
  if (!read.lastReadAt || read.lastReadAt === lastKeptFetchAt) return 0;
  lastKeptFetchAt = read.lastReadAt;
  return storeLiveAwards(createSupabaseServiceClient(), read.awards, read.fetchedAt);
}

export async function GET() {
  const resolved = await resolveGovAwards({ waitMs: ROUTE_WAIT_MS });
  const stored = await keep(resolved);
  const { rest } = resolved;
  if (rest) after(async () => void (await keep(await rest)));
  // After the reply: the source can take 20 seconds and the card reading this route gives up at 8.
  after(() => keepNewContracts().catch(() => console.warn('[gov-awards] new contracts failed')));
  const failed = resolved.readStatus === 'failed';
  return NextResponse.json(
    {
      ok: !failed,
      source: resolved.source,
      /** 'partial': some companies have no answer yet, so the awards here are not all of them. */
      readStatus: resolved.readStatus,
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
    // Only a whole answer may be held for the next reader: a part would be handed on after the rest was read.
    { headers: { 'cache-control': resolved.readStatus === 'complete' ? 'public, max-age=0, s-maxage=1800, stale-while-revalidate=21600' : 'no-store' } },
  );
}
