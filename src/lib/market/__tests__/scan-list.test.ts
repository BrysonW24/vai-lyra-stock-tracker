/** The whole scan in one list. The database answers as Production's REST interface does, through the real client. */
import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignalRow } from '@/types/scanner';

const store = vi.hoisted(() => ({ cache: new Map<string, unknown>(), tables: {} as Record<string, unknown>, asked: [] as URL[], status: 200 }));
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.cache.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void store.cache.set(key, value),
}));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () =>
    createClient('https://example.supabase.co', 'anon', {
      auth: { persistSession: false },
      global: {
        fetch: async (input: RequestInfo | URL) => {
          const url = new URL(String(input));
          store.asked.push(url);
          return Response.json(store.status === 200 ? (store.tables[url.pathname.split('/').at(-1)!] ?? []) : { message: 'refused' }, { status: store.status });
        },
      },
    }),
}));

import { readScanList, threeMonthsBefore } from '@/lib/market/scan-list';

/** Thursday 24 December 2026, 12:00 UTC. */
const now = new Date(Date.UTC(2026, 11, 24, 12));
const signal = (symbol: string, close: number, priceChange1d = 1.5, more: Partial<SignalRow> = {}) => ({ symbol, companyName: `${symbol} Inc`, close, priceChange1d, ...more }) as SignalRow;
const rowOf = async (row: SignalRow) => (await readScanList([row], now))!.rows[0]!;

beforeEach(() => {
  store.cache.clear();
  store.asked = [];
  store.status = 200;
  store.tables = {
    stock_tickers: [
      { symbol: 'NVDA', newest: [{ close: 190 }], older: [{ close: 160 }] },
      { symbol: 'SNOW', newest: [{ close: '200.00' }], older: [{ close: '250.00' }] },
      { symbol: 'NEWCO', newest: [{ close: 30 }], older: [] },
      { symbol: 'TSM', newest: [{ close: 300 }], older: [{ close: 300 }] },
      { symbol: 'EMPTY', newest: [], older: [] },
    ],
  };
});

describe('the whole scan in one list', () => {
  it('gives each name its price, the day\'s move its row shows and its three-month move', async () => {
    const list = await readScanList([signal('NVDA', 192), signal('SNOW', 200), signal('TSM', 300)], now);
    expect(list!.since).toBe('2026-09-24');
    expect(list!.rows.map(({ symbol, companyName, price, dayMove }) => [symbol, companyName, price, dayMove])).toEqual([
      ['NVDA', 'NVDA Inc', 192, 1.5], ['SNOW', 'SNOW Inc', 200, 1.5], ['TSM', 'TSM Inc', 300, 1.5],
    ]);
    expect(list!.rows.map((row) => Math.round(row.threeMonthMove! * 1e6) / 1e6)).toEqual([20, -20, 0]);
  });

  it('gives each name its profit figure and company value from the filings last read, at the row\'s own price', async () => {
    store.tables.company_values = [
      {
        symbol: 'NVDA', read_at: '2026-12-23T22:30:00+00:00', price_at_read: 190, profit_usd: 1_920, profit_from: '2025-10-27', profit_to: '2026-10-25', no_profit_reason: null,
        diluted_shares: 1_000, cover_shares: 1_000, cover_on: '2026-11-13', no_value_reason: null,
      },
    ];
    expect(await rowOf(signal('NVDA', 192))).toMatchObject({
      pricePerDollarOfProfit: { value: 100, from: '2025-10-27', to: '2026-10-25', readAt: '2026-12-23T22:30:00+00:00' },
      companyValue: { value: 192_000, shares: { count: 1_000, date: '2026-11-13' } },
    });
    const none = { value: null, reason: 'not_read_yet' };
    expect(await rowOf(signal('SNOW', 200))).toMatchObject({ pricePerDollarOfProfit: none, companyValue: none });
  });

  it('gives null, never 0, for a move that is not known, and 0 for a flat day', async () => {
    expect(await rowOf(signal('NEWCO', 30, Number.NaN))).toMatchObject({ dayMove: null, threeMonthMove: null });
    expect(await rowOf(signal('NOTSTORED', 30))).toMatchObject({ price: 30, dayMove: 1.5, threeMonthMove: null });
    expect((await rowOf(signal('TSM', 300, 0))).dayMove).toBe(0);
  });

  it('gives no three-month move across a share split the stored prices have not caught up with', async () => {
    expect((await rowOf(signal('NVDA', 19))).threeMonthMove).toBeNull();
    expect((await rowOf(signal('NVDA', 1900))).threeMonthMove).toBeNull();
  });

  it('leaves out a sample row and a row with no price', async () => {
    const list = await readScanList([signal('NVDA', 192, 1, { sample: true }), signal('SNOW', Number.NaN), signal('TSM', 300)], now);
    expect(list!.rows.map((row) => row.symbol)).toEqual(['TSM']);
  });

  it('asks for the last bar by the close three months ago, no more than a week older, one bar a name', async () => {
    await readScanList([signal('NVDA', 192)], now);
    const query = store.asked[0]!.searchParams;
    expect(query.getAll('older.candle_time')).toEqual(['lte.2026-09-24T22:00:00.000Z', 'gte.2026-09-17T22:00:00.000Z']);
    expect([query.get('older.order'), query.get('older.limit'), query.get('newest.order'), query.get('newest.limit')]).toEqual(['candle_time.desc', '1', 'candle_time.desc', '1']);
    expect([query.get('older.timeframe'), query.get('newest.timeframe'), query.get('is_active')]).toEqual(['eq.1h', 'eq.1h', 'eq.true']);
    expect(store.asked.filter((url) => url.pathname.endsWith('/stock_tickers'))).toHaveLength(1);
  });

  it('keeps a good read for the next reader, and never a failed or empty one', async () => {
    store.status = 401;
    expect(await readScanList([signal('NVDA', 192)], now)).toBeNull();
    store.status = 200;
    const tickers = store.tables.stock_tickers;
    store.tables.stock_tickers = [];
    expect(await readScanList([signal('NVDA', 192)], now)).toBeNull();
    store.tables.stock_tickers = tickers;
    expect((await readScanList([signal('NVDA', 192)], now))!.rows).toHaveLength(1);
    const priceReads = () => store.asked.filter((url) => url.pathname.endsWith('/stock_tickers')).length;
    const before = priceReads();
    expect((await readScanList([signal('SNOW', 200)], now))!.rows[0]!.symbol).toBe('SNOW');
    expect(priceReads()).toBe(before);
  });
});

describe('the same date three months back', () => {
  it.each([
    ['2026-12-24T12:00:00Z', '2026-09-24'],
    ['2027-01-15T12:00:00Z', '2026-10-15'],
    ['2027-05-31T12:00:00Z', '2027-02-28'],
    // 02:00 UTC on the 1st is still the evening before in New York.
    ['2026-12-01T02:00:00Z', '2026-08-30'],
  ])('%s gives %s', (at, day) => {
    expect(threeMonthsBefore(new Date(at))).toBe(day);
  });
});
