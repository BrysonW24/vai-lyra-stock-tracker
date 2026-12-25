/** What Ask is told of the reader's logged trades: each amount in its own currency, and none guessed. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const stored = vi.hoisted(() => ({ rows: {} as Record<string, Record<string, unknown>[]> }));

/** Hands back only the columns that were asked for, as the database does. */
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    from: (table: string) => ({
      select: (columns: string) => {
        const asked = columns.split(',').map((column) => column.trim());
        const data = (stored.rows[table] ?? []).map((row) => Object.fromEntries(asked.map((column) => [column, row[column] ?? null])));
        const query = { order: () => query, limit: async () => ({ data, error: null }) };
        return query;
      },
    }),
  }),
}));

import { loadReaderHistory } from '@/lib/ai/reader-history';

const trade = (over: Row): Row => ({ symbol: 'NVDA', side: 'buy', notional_value: 1800, fill_price: 180, currency: 'USD', status: 'applied', created_at: '2026-12-20T01:00:00Z', ...over });
const told = async (...rows: Row[]) => {
  stored.rows.user_trade_logs = rows;
  return (await loadReaderHistory()).split('\n').filter((line) => line.startsWith('- '));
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
});
