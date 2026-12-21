import { after, type NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { rateLimitShared } from '@/lib/ratelimit';
import { clientIp } from '@/lib/api/ai-guard';
import { SIGNAL_OUTCOMES_MAX_PAGES, fetchAllRows } from '@/lib/supabase/paging';
import { cacheGet, cacheSet } from '@/lib/cache';
import { THEME_COMPANIES } from '@/lib/world-radar';
import {
  CHUNK_ROWS, SIGNAL_LIST_RULE, chunkFor, firstPerNameDay, fromCompact, pageAfter, toCompact, toListRow, encodeCursor, decodeCursor,
  type CompactRow, type ListIndex, type SignalOutcomeDbRow,
} from '@/lib/track-record-signals';

/**
 * Public, read-only list behind "Every signal and what happened" on /track-record: each labelled signal with
 * its band, score and what each period returned. Same data, rate limit and cache as the totals route
 * (global-read research data, no user scope). Without Supabase (Solo) the reply is empty, never made up.
 *
 * Rows are read in full through the paging helper (PostgREST returns at most 1000 per request), reduced to the
 * first signal per name per band per exchange trading day, cached in chunks for an hour (outcomes change once a
 * night), and handed out through a cursor. A page view reads the small index and one chunk, two at an edge.
 * Each page's company names are one small read of the tickers table, for that page's names only.
 */

export const dynamic = 'force-dynamic';
// An uncached read of the whole table took 4 seconds at 20,000 rows; 60 leaves room for it to grow.
export const maxDuration = 60;

// The outcomes change once a night, so an hour is fresh enough and saves reading the whole table.
const CACHE_TTL_SECONDS = 3600;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const SELECT = 'id, symbol, signal_candle_time, signal_status, signal_score, return_1d, return_5d, return_20d, return_60d';
const BAND = /^[a-z0-9_]{1,40}$/;

const themeNames = new Map(THEME_COMPANIES.map((company) => [company.symbol, company.name]));

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

/**
 * Each name's company from the tickers table, where the rest of the app reads its names. The theme list
 * alone left most US names as a bare ticker (SPOT, APP, ABNB). A name that only repeats its ticker is no
 * name. A failed read leaves the rows with what the theme list has: the list never waits on a name.
 */
async function companiesFor(supabase: Client, symbols: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const unique = [...new Set(symbols)];
  if (!unique.length) return names;
  try {
    const { data } = await supabase.from('stock_tickers').select('symbol, company_name').in('symbol', unique);
    for (const row of (data ?? []) as Array<{ symbol: string; company_name: string | null }>) {
      if (row.company_name && row.company_name !== row.symbol) names.set(row.symbol, row.company_name);
    }
  } catch {
    // The rows keep the theme list's names.
  }
  return names;
}

/** Only the one case migration 121 explains: the column is not there yet. Any other failure is a failure. */
function entryPriceMissing(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return (code === '42703' || code === 'PGRST204') && String(message ?? '').includes('entry_price');
}

/** Newest first, `id` breaking ties so a page boundary never repeats or skips a row. */
async function readRows(supabase: Client, band: string | null): Promise<SignalOutcomeDbRow[] | null> {
  let failure: unknown = null;
  const read = (columns: string) =>
    fetchAllRows<SignalOutcomeDbRow>(async (from, to) => {
      let query = supabase.from('signal_outcomes').select(columns);
      if (band) query = query.eq('signal_status', band);
      const page = (await query.order('signal_candle_time', { ascending: false }).order('id', { ascending: true }).range(from, to)) as unknown as { data: SignalOutcomeDbRow[] | null; error: unknown };
      if (page.error) failure = page.error;
      return page;
    }, { maxPages: SIGNAL_OUTCOMES_MAX_PAGES });
  let result = await read(`${SELECT}, entry_price`);
  if (!result.complete && entryPriceMissing(failure)) result = await read(SELECT);
  return result.complete ? result.rows : null;
}

const indexKey = (band: string | null) => `track-record:signals:v2:${band ?? 'all'}`;
const chunkKey = (band: string | null, gen: string, i: number) => `${indexKey(band)}:${gen}:${i}`;

/** The rows from the cursor's chunk onwards, out of the cache; null when anything needed is not there. */
async function cachedSlice(band: string | null, cursor: string | null, limit: number): Promise<{ rows: SignalOutcomeDbRow[]; total: number; further: boolean } | null> {
  const index = await cacheGet<ListIndex>(indexKey(band));
  if (!index) return null;
  let chunk = chunkFor(index, cursor);
  const first = await cacheGet<CompactRow[]>(chunkKey(band, index.gen, chunk));
  if (!first) return null;
  let rows = first.map(fromCompact);
  if (pageAfter(rows, cursor, limit).page.length < limit && chunk + 1 < index.heads.length) {
    chunk += 1;
    const second = await cacheGet<CompactRow[]>(chunkKey(band, index.gen, chunk));
    if (!second) return null;
    rows = rows.concat(second.map(fromCompact));
  }
  return { rows, total: index.total, further: chunk + 1 < index.heads.length };
}

// One deadline for the whole save: each command has its own 1.5 seconds, and a hung store must not add them up.
const SAVE_DEADLINE_MS = 3_000;

/**
 * The chunks are written together, then the index, only when every chunk was stored, so an index never points at a
 * missing one. A failed chunk or the deadline leaves no index and the next reader rebuilds.
 */
async function keep(band: string | null, rows: SignalOutcomeDbRow[]): Promise<void> {
  const gen = Date.now().toString(36);
  const chunks: SignalOutcomeDbRow[][] = [];
  for (let i = 0; i * CHUNK_ROWS < rows.length; i++) chunks.push(rows.slice(i * CHUNK_ROWS, (i + 1) * CHUNK_ROWS));
  let late = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      late = true;
      resolve();
    }, SAVE_DEADLINE_MS);
  });
  const save = async () => {
    const saved = await Promise.all(chunks.map((chunk, i) => cacheSet(chunkKey(band, gen, i), chunk.map(toCompact), CACHE_TTL_SECONDS)));
    if (late || saved.includes(false)) return;
    const heads = chunks.map((chunk): [string, string] => [chunk[0].signal_candle_time, chunk[0].id]);
    await cacheSet<ListIndex>(indexKey(band), { gen, total: rows.length, heads }, CACHE_TTL_SECONDS);
  };
  await Promise.race([save(), deadline]);
  clearTimeout(timer);
}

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
  // A cursor that is not one of ours would read as the end of the list: say it is wrong instead.
  const time = cursor ? (decodeCursor(cursor)?.signal_candle_time ?? '') : '';
  // The full shape, because JavaScript also reads "1", "0" and "2026" as dates.
  if (cursor && (!/^\d{4}-\d{2}-\d{2}T/.test(time) || Number.isNaN(Date.parse(time)))) {
    return NextResponse.json({ ok: false, error: 'Unknown cursor.' }, { status: 400 });
  }

  const empty = { ok: true, provenance: 'empty' as const, rule: SIGNAL_LIST_RULE, band: bandParam, total: 0, rows: [], nextCursor: null };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ ...empty, demo: true });

  let slice = await cachedSlice(bandParam, cursor, limit);
  if (!slice) {
    try {
      const all = await readRows(supabase, bandParam);
      if (!all) return NextResponse.json({ ok: false, error: 'The signal list could not be read in full.' }, { status: 500 });
      const kept = firstPerNameDay(all);
      // Saved after the reply has gone: the reader who rebuilds the list never waits on the store.
      if (kept.length) after(() => keep(bandParam, kept));
      slice = { rows: kept, total: kept.length, further: false };
    } catch {
      return NextResponse.json({ ok: false, error: 'The signal list could not be read.' }, { status: 500 });
    }
  }

  if (!slice.total) return NextResponse.json(empty);
  const { page, nextCursor } = pageAfter(slice.rows, cursor, limit);
  const named = await companiesFor(supabase, page.map((row) => row.symbol));
  const rows = page.map((row) => ({ ...toListRow(row), company: named.get(row.symbol) ?? themeNames.get(row.symbol) ?? null }));
  // The slice may end where the cache's next chunk begins: the cursor carries on into it.
  const next = nextCursor ?? (slice.further && page.length ? encodeCursor(page[page.length - 1]) : null);
  return NextResponse.json({ ok: true, provenance: 'measured', rule: SIGNAL_LIST_RULE, band: bandParam, total: slice.total, rows, nextCursor: next });
}
