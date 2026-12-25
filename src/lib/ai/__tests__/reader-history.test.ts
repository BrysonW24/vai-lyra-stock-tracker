/** What Ask is told of the reader's logged trades: each amount in its own currency and by its own day, and none guessed. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
interface Query {
  is: (column: string) => Query;
  not: (column: string) => Query;
  order: (column: string) => Query;
  limit: (count: number) => Promise<{ data: Row[]; error: null }>;
}
const stored = vi.hoisted(() => ({ rows: {} as Record<string, Record<string, unknown>[]> }));

/** Hands back only the rows and columns that were asked for, in the order asked for, as the database does. */
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    from: (table: string) => ({
      select: (columns: string) => {
        const asked = columns.split(',').map((column) => column.trim());
        let rows = [...(stored.rows[table] ?? [])];
        const orders: string[] = [];
        const query: Query = {
          is: (column) => { rows = rows.filter((row) => row[column] == null); return query; },
          not: (column) => { rows = rows.filter((row) => row[column] != null); return query; },
          order: (column) => { orders.push(column); return query; },
          limit: async (count) => {
            rows.sort((a, b) => orders.map((column) => String(b[column]).localeCompare(String(a[column]))).find((order) => order !== 0) ?? 0);
            return { data: rows.slice(0, count).map((row) => Object.fromEntries(asked.map((column) => [column, row[column] ?? null]))), error: null };
          },
        };
        return query;
      },
    }),
  }),
}));

import { loadReaderHistory } from '@/lib/ai/reader-history';

const trade = (over: Row): Row => ({ symbol: 'NVDA', side: 'buy', notional_value: 1800, fill_price: 180, currency: 'USD', status: 'applied', traded_on: '2026-12-20', created_at: '2026-12-26T01:00:00Z', ...over });
const told = async (...rows: Row[]) => {
  stored.rows.user_trade_logs = rows;
  return (await loadReaderHistory('Australia/Sydney')).split('\n').filter((line) => line.startsWith('- '));
};

describe('the logged trades Ask is given', () => {
  beforeEach(() => {
    stored.rows = {};
  });

  it('names Australian and US dollars side by side', async () => {
    expect(await told(trade({ symbol: 'BHP.AX', notional_value: 1500, fill_price: 45.1, currency: 'AUD' }), trade({}))).toEqual([
      '- 2026-12-20 buy BHP.AX A$1,500 at A$45.1',
      '- 2026-12-20 buy NVDA US$1,800 at US$180',
    ]);
  });

  it('names them on a sale and on a trade that was undone', async () => {
    expect(await told(trade({ symbol: 'CBA.AX', side: 'sell', notional_value: 990.5, fill_price: 99.05, currency: 'AUD', status: 'undone' }))).toEqual([
      '- 2026-12-20 sell CBA.AX A$990.5 at A$99.05 (undone)',
    ]);
  });

  it('takes the listing where no currency was saved', async () => {
    expect(await told(trade({ symbol: 'BHP.AX', currency: null }), trade({ currency: null }))).toEqual([
      '- 2026-12-20 buy BHP.AX A$1,800 at A$180',
      '- 2026-12-20 buy NVDA US$1,800 at US$180',
    ]);
  });

  it('says the currency is not known, and shows no sign, where it cannot tell', async () => {
    // The second is an older trade that named no currency: the database filled in US dollars for it.
    expect(await told(trade({ symbol: 'VOD.L', currency: null }), trade({ symbol: 'BHP.AX', currency: 'USD' }))).toEqual([
      '- 2026-12-20 buy VOD.L 1,800 at 180 (currency not known)',
      '- 2026-12-20 buy BHP.AX 1,800 at 180 (currency not known)',
    ]);
  });

  it('keeps a price under a cent, and leaves out what was not saved', async () => {
    expect(await told(trade({ symbol: 'XYZ.AX', notional_value: 500, fill_price: 0.0045, currency: 'AUD' }), trade({ notional_value: null, fill_price: null }))).toEqual([
      '- 2026-12-20 buy XYZ.AX A$500 at A$0.0045',
      '- 2026-12-20 buy NVDA',
    ]);
  });

  it('gives the day a trade was made, and lists by it: a 1 December buy logged later is not the newest', async () => {
    expect(await told(
      trade({ symbol: 'BHP.AX', currency: 'AUD', traded_on: '2026-12-01' }),
      trade({ traded_on: '2026-12-15', created_at: '2026-12-17T01:00:00Z' }),
    )).toEqual([
      '- 2026-12-15 buy NVDA US$1,800 at US$180',
      '- 2026-12-01 buy BHP.AX A$1,800 at A$180',
    ]);
  });

  it("says logged on, with the reader's own day, where the day it was made was not saved", async () => {
    // 9am on 20 December in Sydney, still the 19th in UTC.
    expect(await told(
      trade({ traded_on: '2026-12-19' }),
      trade({ symbol: 'AMD', traded_on: null, created_at: '2026-12-19T22:00:00Z' }),
    )).toEqual([
      '- logged on 2026-12-20: buy AMD US$1,800 at US$180',
      '- 2026-12-19 buy NVDA US$1,800 at US$180',
    ]);
  });

  it.each([
    ['summer, 11 hours ahead of UTC', '2026-12-20T12:59:59Z', '2026-12-20', '2026-12-20T13:00:00Z', '2026-12-21'],
    ['winter, 10 hours ahead of UTC', '2026-07-20T13:59:59Z', '2026-07-20', '2026-07-20T14:00:00Z', '2026-07-21'],
  ])('turns the logged day over at midnight in Sydney: %s', async (_season, before, dayBefore, after, dayAfter) => {
    // Given oldest first, so the order is the day's and not the order they were stored in.
    expect(await told(trade({ traded_on: null, created_at: before }), trade({ symbol: 'AMD', traded_on: null, created_at: after }))).toEqual([
      `- logged on ${dayAfter}: buy AMD US$1,800 at US$180`,
      `- logged on ${dayBefore}: buy NVDA US$1,800 at US$180`,
    ]);
  });

  it('says logged on where the saved day may only have been filled in, as the Trades page does', async () => {
    // Both logged just after 9am on 20 December in Sydney. The database fills in UTC's day, and the form the reader's.
    expect(await told(trade({ traded_on: '2026-12-19', created_at: '2026-12-19T22:02:00Z' }), trade({ symbol: 'AMD', side: 'sell', traded_on: '2026-12-20', created_at: '2026-12-19T22:01:00Z' }))).toEqual([
      '- logged on 2026-12-20: buy NVDA US$1,800 at US$180',
      '- logged on 2026-12-20: sell AMD US$1,800 at US$180',
    ]);
  });

  it('keeps the ten newest by that day, however many old trades were logged today', async () => {
    const old = Array.from({ length: 10 }, (_, i) => trade({ symbol: 'AMD', traded_on: `2026-11-${10 + i}` }));
    const lines = await told(...old, trade({ traded_on: '2026-12-15', created_at: '2026-12-17T01:00:00Z' }));
    expect(lines).toHaveLength(10);
    expect(lines[0]).toBe('- 2026-12-15 buy NVDA US$1,800 at US$180');
    expect(lines.join()).not.toContain('2026-11-10');
  });

  it("dates an alert by the reader's own day too", async () => {
    stored.rows.notification_events = [{ title: 'NVDA early turn', body: 'Score rose to 72.', created_at: '2026-12-19T22:00:00Z' }];
    expect(await told()).toEqual(['- 2026-12-20 NVDA early turn: Score rose to 72.']);
  });
});
