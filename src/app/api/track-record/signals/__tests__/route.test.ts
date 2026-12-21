import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({ client: null as unknown }));
// A test can make one cache write fail or hang, and see which keys were written.
const store = vi.hoisted(() => ({ written: [] as string[], fault: null as null | ((key: string) => Promise<boolean> | null) }));
vi.mock('@/lib/cache', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/cache')>();
  return {
    ...real,
    cacheSet: (key: string, value: unknown, ttl: number) => {
      store.written.push(key);
      return store.fault?.(key) ?? real.cacheSet(key, value, ttl);
    },
  };
});
// after() needs a request scope; here its work is started at once and kept, so a test can see it and wait for it.
const afterwards = vi.hoisted(() => ({ work: [] as Promise<unknown>[] }));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (work: () => Promise<unknown>) => void afterwards.work.push(work()),
}));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => hoisted.client }));
vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true, remaining: 100, retryAfterSec: 0 }) }));

import { resetCacheForTests } from '@/lib/cache';
import { THEME_COMPANIES } from '@/lib/world-radar';
import { GET } from '../route';

const request = (query = '') => new NextRequest(`http://localhost/api/track-record/signals${query}`);

interface Row { id: string; symbol: string; signal_candle_time: string; signal_status: string; signal_score: number; return_1d: number | null; return_5d: number | null; return_20d: number | null; return_60d: number | null; entry_price?: number }

interface Name { symbol: string; company_name: string | null }
type NamesReply = Promise<{ data: Name[] | null; error: unknown }>;

/**
 * Behaves like PostgREST where it matters: serves .range(), never more than `cap` rows, filters .eq(), and fails a select that names a column the table lacks.
 * The tickers table holds `names`, or answers as the given function does.
 */
function client(rows: Row[], { cap = 1000, hasEntryPrice = true, names = [] }: { cap?: number; hasEntryPrice?: boolean; names?: Name[] | (() => NamesReply) } = {}) {
  const selects: string[] = [];
  const namesAsked: string[][] = [];
  const tickers = {
    select: () => ({
      in: (_column: string, symbols: string[]): NamesReply => {
        namesAsked.push(symbols);
        return typeof names === 'function' ? names() : Promise.resolve({ data: names.filter((name) => symbols.includes(name.symbol)), error: null });
      },
    }),
  };
  const build = (columns: string) => {
    let filtered = rows;
    const chain = {
      eq: (_c: string, v: string) => { filtered = filtered.filter((r) => r.signal_status === v); return chain; },
      order: () => chain,
      range: (from: number, to: number) => {
        selects.push(columns);
        if (!hasEntryPrice && columns.includes('entry_price')) return Promise.resolve({ data: null, error: { code: '42703', message: 'column signal_outcomes.entry_price does not exist' } });
        const served = filtered.slice(from, Math.min(to + 1, from + cap));
        // Like PostgREST, only the columns asked for come back.
        return Promise.resolve({ data: columns.includes('entry_price') ? served : served.map(({ entry_price: _dropped, ...rest }) => rest), error: null });
      },
    };
    return chain;
  };
  return { selects, namesAsked, from: (table: string) => (table === 'stock_tickers' ? tickers : { select: (columns: string) => build(columns) }) };
}

/** How many times the list itself was read. A page's company names are a separate, small read. */
const listReads = (from: { mock: { calls: unknown[][] } }) => from.mock.calls.filter(([table]) => table === 'signal_outcomes').length;

const mk = (n: number, status = 'strong_setup'): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `id${String(i).padStart(4, '0')}`, symbol: `T${i}`, signal_candle_time: new Date(Date.parse('2026-12-10T15:00:00Z') - i * 86_400_000).toISOString(),
    signal_status: status, signal_score: 70, return_1d: 1, return_5d: null, return_20d: null, return_60d: null, entry_price: 10,
  }));

describe('GET /api/track-record/signals', () => {
  afterEach(() => { hoisted.client = null; store.fault = null; store.written.length = 0; resetCacheForTests(); });

  it('answers empty without Supabase (Solo), never made-up rows', async () => {
    const body = await (await GET(request())).json();
    expect(body).toMatchObject({ ok: true, provenance: 'empty', rows: [], nextCursor: null });
    expect(body.rule).toContain('first of the day');
  });

  it('reads past the 1000-row cap and pages newest first through the cursor', async () => {
    hoisted.client = client(mk(1500));
    const first = await (await GET(request('?limit=100'))).json();
    expect(first.total).toBe(1500);
    expect(first.rows).toHaveLength(100);
    expect(first.rows[0].id).toBe('id0000');
    const second = await (await GET(request(`?limit=100&cursor=${encodeURIComponent(first.nextCursor)}`))).json();
    expect(second.rows[0].id).toBe('id0100');
    expect(first.rows[0].periods[0]).toEqual({ horizon: '1d', returnPct: 1, win: true });
    expect(first.rows[0].periods[1]).toEqual({ horizon: '5d', returnPct: null, win: null });
  });

  it('filters to a band, and refuses a band that is not a plain word', async () => {
    hoisted.client = client([...mk(3, 'strong_setup'), ...mk(2, 'watchlist_setup').map((r, i) => ({ ...r, id: `w${i}`, symbol: `W${i}` }))]);
    const body = await (await GET(request('?band=watchlist_setup'))).json();
    expect(body.rows.map((r: { band: string }) => r.band)).toEqual(['watchlist_setup', 'watchlist_setup']);
    expect((await GET(request('?band=x;drop'))).status).toBe(400);
  });

  it('reduces to the first signal per name per band per exchange day, and says so', async () => {
    const rows = [
      { ...mk(1)[0], id: 'late', symbol: 'NVDA', signal_candle_time: '2026-12-10T19:00:00Z' },
      { ...mk(1)[0], id: 'early', symbol: 'NVDA', signal_candle_time: '2026-12-10T15:00:00Z' },
    ];
    hoisted.client = client(rows);
    const body = await (await GET(request())).json();
    expect(body.rows.map((r: { id: string }) => r.id)).toEqual(['early']);
    expect(body.rule).toContain('One signal per name per band per exchange trading day');
  });

  it('still answers when migration 121 is not applied: reads without entry_price, which is null', async () => {
    const c = client(mk(2), { hasEntryPrice: false });
    hoisted.client = c;
    const body = await (await GET(request())).json();
    expect(body.ok).toBe(true);
    expect(body.rows).toHaveLength(2);
    expect(body.rows[0].entryPrice).toBeNull();
    expect(c.selects.some((s) => !s.includes('entry_price'))).toBe(true);
  });

  it('answers 500, not an empty list, when the read fails outright', async () => {
    hoisted.client = { from: () => ({ select: () => { const chain = { eq: () => chain, order: () => chain, range: () => Promise.resolve({ data: null, error: { message: 'down' } }) }; return chain; } }) };
    expect((await GET(request())).status).toBe(500);
  });

  it('shows AMD twice unfiltered (watchlist then strong the same day) and once under the strong band', async () => {
    hoisted.client = client([
      { ...mk(1)[0], id: 's', symbol: 'AMD', signal_candle_time: '2026-12-10T17:30:00Z', signal_status: 'strong_setup' },
      { ...mk(1)[0], id: 'w', symbol: 'AMD', signal_candle_time: '2026-12-10T14:30:00Z', signal_status: 'watchlist_setup' },
    ]);
    expect((await (await GET(request())).json()).rows.map((r: { id: string }) => r.id)).toEqual(['s', 'w']);
    expect((await (await GET(request('?band=strong_setup'))).json()).rows.map((r: { id: string }) => r.id)).toEqual(['s']);
  });

  it('answers 500 when the first read fails for any reason but the missing column, without retrying', async () => {
    for (const error of [{ code: '57014', message: 'canceling statement due to statement timeout' }, { code: '42703', message: 'column signal_outcomes.signal_score does not exist' }]) {
      let calls = 0;
      hoisted.client = { from: () => ({ select: () => { const chain = { eq: () => chain, order: () => chain, range: () => { calls += 1; return Promise.resolve({ data: null, error }); } }; return chain; } }) };
      expect((await GET(request())).status).toBe(500);
      expect(calls).toBe(1);
    }
  });

  it('walks a list longer than a cached chunk through URL-safe cursors, from the cache, without skipping', async () => {
    const rows = mk(2300).map((r) => ({ ...r, signal_candle_time: r.signal_candle_time.replace('Z', '+00:00') }));
    const c = client(rows);
    const from = vi.spyOn(c, 'from');
    hoisted.client = c;
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const body: { rows: { id: string }[]; nextCursor: string | null; total: number } = await (await GET(request(`?limit=100${cursor ? `&cursor=${cursor}` : ''}`))).json();
      expect(body.total).toBe(2300);
      await Promise.all(afterwards.work);
      seen.push(...body.rows.map((r) => r.id));
      cursor = body.nextCursor;
    } while (cursor);
    expect(seen).toEqual(rows.map((r) => r.id));
    // Three pages of 1000 to build once; every later page view took the list out of the cache.
    expect(listReads(from)).toBe(3);
    // A page that straddles two chunks is whole.
    const first = await (await GET(request('?limit=50'))).json();
    expect(first.rows).toHaveLength(50);
  });

  it('sends total 0 on the empty reply', async () => {
    expect((await (await GET(request())).json()).total).toBe(0);
  });

  it('answers 400 for a cursor that does not decode to a time, never an empty page that looks like the end', async () => {
    hoisted.client = client(mk(3));
    for (const cursor of ['nonsense', ...['yesterday', '1', '0', '2026', '2026-12-10'].map((time) => Buffer.from(`${time}|id`, 'utf8').toString('base64url'))]) {
      expect((await GET(request(`?cursor=${cursor}`))).status).toBe(400);
    }
  });

  it('saves after the reply, and the next view comes out of the cache', async () => {
    const c = client(mk(1200));
    const from = vi.spyOn(c, 'from');
    hoisted.client = c;
    afterwards.work.length = 0;
    await GET(request());
    expect(afterwards.work).toHaveLength(1);
    await Promise.all(afterwards.work);
    await GET(request());
    expect(listReads(from)).toBe(2);
  });

  it.each([
    ['fails', () => Promise.resolve(false)],
    ['hangs', () => new Promise<boolean>(() => {})],
  ])('writes no index when a chunk %s', async (_what, fault) => {
    const c = client(mk(2300));
    const from = vi.spyOn(c, 'from');
    hoisted.client = c;
    afterwards.work.length = 0;
    store.fault = (key) => (key.endsWith(':1') ? fault() : null);
    await GET(request());
    await Promise.all(afterwards.work);
    expect(store.written).toHaveLength(3); // the three chunks and nothing after them
    await GET(request());
    expect(listReads(from)).toBe(6); // read again in full
  }, 15_000);

  describe('company names', () => {
    const themed = THEME_COMPANIES.find((company) => !['SPOT', 'APP', 'ZZZ'].includes(company.symbol))!;
    // As the route reads the theme list: the last entry for a ticker is its name.
    const themedName = new Map(THEME_COMPANIES.map((company) => [company.symbol, company.name])).get(themed.symbol)!;
    // Five signals on five days, newest first: SPOT twice, so the page has four names.
    const listed = ['SPOT', 'APP', themed.symbol, 'ZZZ', 'SPOT'].map((symbol, i) => ({ ...mk(5)[i], symbol }));
    const companies = async () => {
      const body: { ok: boolean; rows: { symbol: string; company: string | null }[] } = await (await GET(request())).json();
      return { ok: body.ok, count: body.rows.length, company: Object.fromEntries(body.rows.map((row) => [row.symbol, row.company])) };
    };

    it('come from the tickers table, in one read for the page, with the theme list filling what the table lacks', async () => {
      const c = client(listed, { names: [
        { symbol: 'SPOT', company_name: 'Spotify Technology' },
        { symbol: 'APP', company_name: 'AppLovin' },
        // A name that only repeats its ticker is no name.
        { symbol: 'ZZZ', company_name: 'ZZZ' },
      ] });
      hoisted.client = c;
      expect((await companies()).company).toEqual({ SPOT: 'Spotify Technology', APP: 'AppLovin', [themed.symbol]: themedName, ZZZ: null });
      // Asked once, for this page's names, each once.
      expect(c.namesAsked).toEqual([['SPOT', 'APP', themed.symbol, 'ZZZ']]);
    });

    it('take the table\'s name over the theme list\'s', async () => {
      hoisted.client = client(listed, { names: [{ symbol: themed.symbol, company_name: 'The table\'s name' }] });
      expect((await companies()).company[themed.symbol]).toBe('The table\'s name');
    });

    it.each([
      ['answers with an error', () => Promise.resolve({ data: null, error: { message: 'down' } })],
      ['throws', () => Promise.reject(new Error('down'))],
    ])('never hold up the list: when the tickers read %s, the rows keep what the theme list has', async (_what, names) => {
      hoisted.client = client(listed, { names });
      const reply = await companies();
      expect(reply).toMatchObject({ ok: true, count: 5 });
      expect(reply.company).toEqual({ SPOT: null, APP: null, [themed.symbol]: themedName, ZZZ: null });
    });
  });

  it('reads past 50,000 rows instead of answering 500', async () => {
    hoisted.client = client(mk(50_500));
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect((await response.json()).total).toBe(50_500);
  });
});
