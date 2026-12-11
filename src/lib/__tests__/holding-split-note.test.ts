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

  it('the exact V9-S053 case: 12 shares at $100 on 1 May 2024 reads as today\'s shares and says so, not a bare $1,200', () => {
    // The restated close that day is about 87.7: a $100 price is today's shares, so nothing is converted.
    const real = { splits: actions.splits, closes: { '2024-05-01': 87.72 } };
    const split = holdingSplit({ purchaseDate: '2024-05-01', averagePrice: 100 }, real, '2026-12-11');
    expect(split?.state).toBe('after');
    const [row] = buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 12, averageBuyPrice: 100, purchaseDate: '2024-05-01' }], [signal], { NVDA: { price: 120, currency: 'USD', split } as never });
    expect(row.quantity).toBe(12);
    expect(row.averagePrice).toBe(100);
    expect(row.splitNote).toMatch(/after you bought\. The price you saved looks like today's shares/);
  });

  it('a holding bought after the split carries no note (no split concerns it)', () => {
    const split = holdingSplit({ purchaseDate: '2024-08-01', averagePrice: 120 }, actions, '2026-12-11');
    const [row] = buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 5, averageBuyPrice: 120, purchaseDate: '2024-08-01' }], [signal], { NVDA: { price: 120, currency: 'USD', split } as never });
    expect(row.splitNote).toBeUndefined();
  });

  it('the Lyra-check-a sequence on Solo: add NVDA 10 @100 with no date, then change to 12 @100 dated 2024-05-01', () => {
    const real = { splits: actions.splits, closes: { '2024-05-01': 87.72 } };
    // Step 1: no date. A split of any age may be missing, so only a price near today's price clears it.
    const undated = holdingSplit({ purchaseDate: null, averagePrice: 100 }, real, '2026-12-11', 120);
    expect(undated).toBeNull(); // $100 is near today's $120: already in today's shares
    // Step 2: changed to 12 shares at $100 on 1 May 2024.
    const split = holdingSplit({ purchaseDate: '2024-05-01', averagePrice: 100 }, real, '2026-12-11', 120);
    const [row] = buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 12, averageBuyPrice: 100, purchaseDate: '2024-05-01' }], [signal], { NVDA: { price: 120, currency: 'USD', split } as never });
    // Avg Price and Cost basis are the typed figures, and the row says why they are used as saved.
    expect(row.averagePrice).toBe(100);
    expect(row.quantity * row.averagePrice).toBe(1200);
    expect(row.unrealisedPnl).toBeCloseTo(12 * 120 - 1200);
    expect(row.splitNote).toContain("looks like today's shares");
    // The same sequence at $300 (neither old nor new shares): no value and no gain, with the reason.
    const unclear = holdingSplit({ purchaseDate: '2024-05-01', averagePrice: 300 }, real, '2026-12-11', 120);
    const [lost] = buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 12, averageBuyPrice: 300, purchaseDate: '2024-05-01' }], [signal], { NVDA: { price: 120, currency: 'USD', split: unclear } as never });
    expect(Number.isNaN(lost.unrealisedPnl)).toBe(true);
    expect(Number.isNaN(lost.marketValue)).toBe(true);
    expect(lost.splitNote).toContain('no value or gain is shown');
  });
});
