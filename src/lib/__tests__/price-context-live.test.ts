/** The stored read behind "price against other scanned names": each name's newest row, with the day it was stored and its source. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SCANNED_NAMES } from '@/lib/sec/names';

const db = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>>, selected: '' }));
vi.mock('@/lib/cache', () => ({ cacheGet: async () => null, cacheSet: async () => {} }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    from: () => ({
      select: (columns: string) => {
        db.selected = columns;
        return { gte: () => ({ order: () => ({ limit: async () => ({ data: db.rows, error: null }) }) }) };
      },
    }),
  }),
}));

import { getPriceContext, newestMultiples } from '@/lib/price-context-live';

const names = SCANNED_NAMES.map(([symbol]) => symbol);
const [own, ...rest] = names;

beforeEach(() => {
  // Newest first, as the read orders them: the name asked about has an older row too.
  db.rows = [
    { symbol: own, pe: 60, price_to_sales: 20, snapshot_date: '2026-12-19', source_name: ' Finnhub company profile and metrics ' },
    { symbol: own, pe: 55, price_to_sales: 18, snapshot_date: '2026-12-18', source_name: 'An older source' },
    ...rest.map((symbol, index) => ({ symbol, pe: 10 + index, price_to_sales: 1 + index, snapshot_date: '2026-12-17', source_name: 'Finnhub company profile and metrics' })),
  ];
});

describe('the stored price figures', () => {
  it("gives the comparison the name's newest figure, the day it was stored and its source", async () => {
    const context = await getPriceContext(own!, new Date('2026-12-21T01:00:00Z'));
    expect(context).toMatchObject({ measure: 'profit', value: 60, asOf: '2026-12-19', source: 'Finnhub company profile and metrics' });
    expect(db.selected.split(',')).toEqual(expect.arrayContaining(['snapshot_date', 'source_name']));
  });

  it('keeps a row whose date or source is missing, without inventing either', () => {
    const [row] = newestMultiples([{ symbol: own, pe: 60, price_to_sales: 20, snapshot_date: null, source_name: '  ' }]);
    expect(row).toEqual({ symbol: own, pe: 60, priceToSales: 20 });
    expect(newestMultiples([{ symbol: own, pe: 60, price_to_sales: 20, snapshot_date: '2026-12-19T00:00:00Z', source_name: 7 }])[0]).toEqual({ symbol: own, pe: 60, priceToSales: 20, asOf: '2026-12-19' });
    expect(newestMultiples([{ symbol: 'NOT-SCANNED', pe: 1, price_to_sales: 1, snapshot_date: '2026-12-19' }])).toEqual([]);
  });
});
