/** The saved trade log as an account's screens read it: a trade comes with its fee, so its figures add up. */
import { describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
/** Made-up trades. 10 sold at 20 with a 9.95 fee: 200 less 9.95 came in. 5 bought at 30 with no fee typed, saved as 0. */
const rows: Row[] = [
  { id: 'log-2', user_id: 'user-1', symbol: 'TST9', side: 'sell', notional_value: 200, quantity_delta: -10, fill_price: 20, cash_delta: 190.05, fee: 9.95, status: 'applied', source: 'chat', created_at: '2026-12-18T03:00:00Z', undone_at: null, currency: 'USD', traded_on: '2026-12-18' },
  { id: 'log-1', user_id: 'user-1', symbol: 'TST9', side: 'buy', notional_value: 150, quantity_delta: 5, fill_price: 30, cash_delta: -150, fee: 0, status: 'applied', source: 'chat', created_at: '2026-12-01T03:00:00Z', undone_at: null, currency: 'USD', traded_on: '2026-12-01' },
];

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    // As the database answers: only the columns asked for.
    from: () => ({
      select: (list: string) => ({
        order: () => ({
          limit: async () => ({ data: rows.map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => list.split(', ').includes(column)))), error: null }),
        }),
      }),
    }),
  }),
  createSupabaseServiceClient: () => null,
}));

import { GET } from '../route';

describe('GET /api/trades', () => {
  it('gives each trade its fee, so the shares, the fee and the cash agree', async () => {
    const { logs } = (await (await GET()).json()) as { logs: Array<{ side: string; notional_value: number; fee: number; cash_delta: number }> };
    expect(logs.map(({ side, fee }) => [side, fee])).toEqual([['sell', 9.95], ['buy', 0]]);
    for (const { side, notional_value, fee, cash_delta } of logs) {
      expect((side === 'sell' ? notional_value : -notional_value) - fee).toBeCloseTo(cash_delta, 9);
    }
  });
});
