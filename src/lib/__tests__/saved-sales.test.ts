import { describe, expect, it } from 'vitest';
import { soldLots, type FileSale } from '@/lib/true-return/sold-lots';
import { importsOf, savedSales, type SavedLot } from '@/lib/true-return/saved-sales';

const AT = '2026-12-25T03:14:00.654321+00:00';
/** Saved by the import's own code, then read back. */
const saved = (sale: Partial<FileSale>, savedAt = AT): SavedLot[] =>
  soldLots([{ symbol: 'ZZA.AX', currency: 'AUD', soldOn: '2026-05-04', shares: 10, price: 250, fee: 10, tradeNumber: null, pieces: [{ shares: sale.shares ?? 10, boughtOn: '2025-02-03', cost: 900 }], ...sale }])
    .map((lot, n) => ({ ...lot, id: `${lot.fingerprint} ${n}`, savedAt }));
const read = (sale: Partial<FileSale>) => savedSales(saved(sale))[0];

describe('a saved sale read back', () => {
  it('has the price and brokerage the file had', () => {
    expect(read({})).toMatchObject({ shares: 10, price: 250, brokerage: 10 });
    expect(read({ shares: 120000, price: 0.045, fee: 19.95 })).toMatchObject({ price: 0.045, brokerage: 19.95 });
    expect(read({ shares: 9, price: 20, fee: 9.5, pieces: [{ shares: 4, boughtOn: '2025-02-03', cost: 80 }, { shares: 5, boughtOn: '2025-03-03', cost: 90 }] }))
      .toMatchObject({ shares: 9, brokerage: 9.5 });
  });

  it('gives no brokerage where there was none, or where the rounded price makes it a guess', () => {
    expect(read({ fee: 0 }).brokerage).toBeNull();
    // 5,000 at 12.345678 is kept as 12.3457, which would read as 10.11 and is still in whole cents.
    expect(read({ shares: 5000, price: 12.345678, fee: 10 }).brokerage).toBeNull();
    expect(read({ shares: 50, price: 12.345678, fee: 10 }).brokerage).toBe(10);
    expect(read({ shares: 5000, price: 1.115, fee: 10 }).brokerage).toBe(10);
    expect(savedSales(saved({}).map((lot) => ({ ...lot, fingerprint: 'written another way' })))[0]).toMatchObject({ price: null, brokerage: null });
  });
});

describe('sales by import', () => {
  it('keeps one press of Save together, newest first, and names only the brokers it knows', () => {
    const earlier = '2026-12-19T22:05:00.1+00:00';
    const sales = savedSales([
      ...saved({ symbol: 'ZZC', tradeNumber: 'stake:1' }, earlier),
      ...saved({ tradeNumber: 'commsec:1' }), ...saved({ symbol: 'ZZB.AX', tradeNumber: 'stake:2' }), ...saved({ symbol: 'ZZD.AX', soldOn: '2026-05-05' }, '2026-12-18T01:00:00+00:00'),
    ]);
    expect(importsOf(sales).map(({ savedAt, brokers, sales: from }) => [savedAt, brokers, from.length])).toEqual([
      [AT, 'CommSec and Stake', 2], [earlier, 'Stake', 1], ['2026-12-18T01:00:00+00:00', null, 1],
    ]);
  });
});
