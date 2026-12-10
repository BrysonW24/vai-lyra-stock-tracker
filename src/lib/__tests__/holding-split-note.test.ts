import { describe, expect, it } from 'vitest';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { holdingSplit } from '@/lib/holding-splits';
import type { SignalRow } from '@/types/scanner';

const signal = { symbol: 'NVDA', close: 120, score: 50, scoreDelta: 0, status: 'no_signal' } as SignalRow;
const actions = { splits: [{ date: '2024-06-10', factor: 10, label: '10-for-1' }], closes: { '2024-05-01': 86.4 } };

describe('a buy before a split says on the holding whether its figures are split-adjusted (row 616)', () => {
  it('a record in old shares is counted in new shares and the holding carries the note saying so', () => {
    // 12 old shares bought 1 May 2024 at 864 (the close that day, which Yahoo now restates as 86.40), before the 10-for-1 on 10 Jun.
    const split = holdingSplit({ purchaseDate: '2024-05-01', averagePrice: 864 }, actions, '2026-12-11');
    expect(split?.state).toBe('before');
    const [row] = buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 12, averageBuyPrice: 864, purchaseDate: '2024-05-01' }], [signal], { NVDA: { price: 120, currency: 'USD', split } as never });
    expect(row.quantity).toBe(120);
    expect(row.averagePrice).toBeCloseTo(86.4);
    expect(row.splitNote).toMatch(/10-for-1 on 10 June 2024, after you bought/);
    expect(row.splitNote).toContain('counted as 120');
  });

  it('a record that cannot be told apart shows no value, and the note says why', () => {
    // $300 paid when the restated close that day was 86.40: neither old shares (864) nor new (86.40).
    const split = holdingSplit({ purchaseDate: '2024-05-01', averagePrice: 300 }, actions, '2026-12-11');
    expect(split?.state).toBe('unknown');
    const [row] = buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 12, averageBuyPrice: 300, purchaseDate: '2024-05-01' }], [signal], { NVDA: { price: 120, currency: 'USD', split } as never });
    expect(Number.isNaN(row.marketValue)).toBe(true);
    expect(row.splitNote).toContain('no value or gain is shown');
  });

  it('a record already in today\'s shares carries no note (nothing was changed)', () => {
    const split = holdingSplit({ purchaseDate: '2024-05-01', averagePrice: 86.4 }, actions, '2026-12-11');
    const [row] = buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 120, averageBuyPrice: 86.4, purchaseDate: '2024-05-01' }], [signal], { NVDA: { price: 120, currency: 'USD', split } as never });
    expect(row.splitNote).toBeUndefined();
  });
});
