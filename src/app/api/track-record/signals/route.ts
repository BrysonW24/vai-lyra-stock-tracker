import { type NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { rateLimitShared } from '@/lib/ratelimit';
import { clientIp } from '@/lib/api/ai-guard';
import { fetchAllRows } from '@/lib/supabase/paging';
import { cacheGet, cacheSet } from '@/lib/cache';
import { THEME_COMPANIES } from '@/lib/world-radar';
import { SIGNAL_LIST_RULE, firstPerNameDay, pageAfter, toListRow, type SignalOutcomeDbRow } from '@/lib/track-record-signals';

/**
 * Public, read-only list behind "Every signal and what happened" on /track-record: each labelled signal with
 * its band, score and what each period returned. Same data, rate limit and cache as the totals route
 * (global-read research data, no user scope). Without Supabase (Solo) the reply is empty, never made up.
 *
 * Rows are read in full through the paging helper (PostgREST returns at most 1000 per request), reduced to the
 * first signal per name per exchange trading day, kept for a few minutes, and handed out through a cursor.
 */

export const dynamic = 'force-dynamic';

const CACHE_TTL_SECONDS = 300;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const SELECT = 'id, symbol, signal_candle_time, signal_status, signal_score, return_1d, return_5d, return_20d, return_60d';
const BAND = /^[a-z0-9_]{1,40}$/;

const companyNames = new Map(THEME_COMPANIES.map((company) => [company.symbol, company.name]));

export async function GET(request: NextRequest) {
  const limited = await rateLimitShared(clientIp(request), { scope: 'track-record', capacity: 30, windowMs: 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ ok: false, error: 'Rate limit exceeded.' }, { status: 429, headers: { 'Retry-After': String(limited.retryAfterSec) } });
  }

  const params = request.nextUrl.searchParams;
  const bandParam = params.get('band');
  if (bandParam !== null && !BAND.test(bandParam)) return NextResponse.json({ ok: false, error: 'Unknown band.' }, { status: 400 });
  const requested = Number(params.get('limit') ?? DEFAULT_LIMIT);
  const limit = Number.isFinite(requested) && requested >= 1 ? Math.min(Math.floor(requested), MAX_LIMIT) : DEFAULT_LIMIT;
  const cursor = params.get('cursor');

  const empty = { ok: true, provenance: 'empty' as const, rule: SIGNAL_LIST_RULE, band: bandParam, rows: [], nextCursor: null };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ ...empty, demo: true });

  const key = `track-record:signals:v1:${bandParam ?? 'all'}`;
  let kept = await cacheGet<SignalOutcomeDbRow[]>(key);
  if (!kept) {
    try {
      // Newest first, `id` breaking ties so a page boundary never repeats or skips a row.
      const read = (columns: string) =>
        fetchAllRows<SignalOutcomeDbRow>((from, to) => {
          let query = supabase.from('signal_outcomes').select(columns);
          if (bandParam) query = query.eq('signal_status', bandParam);
          return query.order('signal_candle_time', { ascending: false }).order('id', { ascending: true }).range(from, to) as unknown as PromiseLike<{ data: SignalOutcomeDbRow[] | null; error: unknown }>;
        });
      // entry_price needs migration 121; until it is applied, read without it and say nothing is wrong.
      let result = await read(`${SELECT}, entry_price`);
      if (!result.complete) result = await read(SELECT);
      if (!result.complete) return NextResponse.json({ ok: false, error: 'The signal list could not be read in full.' }, { status: 500 });
      kept = firstPerNameDay(result.rows);
      if (kept.length) await cacheSet(key, kept, CACHE_TTL_SECONDS);
    } catch {
      return NextResponse.json({ ok: false, error: 'The signal list could not be read.' }, { status: 500 });
    }
  }

  if (!kept.length) return NextResponse.json(empty);
  const { page, nextCursor } = pageAfter(kept, cursor, limit);
  const rows = page.map((row) => ({ ...toListRow(row), company: companyNames.get(row.symbol) ?? null }));
  return NextResponse.json({ ok: true, provenance: 'measured', rule: SIGNAL_LIST_RULE, band: bandParam, total: kept.length, rows, nextCursor });
}
