import { describe, expect, it } from 'vitest';
import { buildLocalPortfolioHoldings, buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { demoDashboardData } from '@/lib/demo-data';

const scanned = { ...demoDashboardData.signals[0], sample: false, lastUpdated: '2026-12-09T21:00:00Z' };

describe('the stamp behind a price reaches the row (row 517)', () => {
  it('carries the newest bar time for a scanned holding and watched name', () => {
    const [holding] = buildLocalPortfolioHoldings([{ symbol: scanned.symbol, quantity: 1, averageBuyPrice: 10 }], [scanned]);
    expect(holding.priceAsOf).toBe('2026-12-09T21:00:00Z');
    const [row] = buildLocalWatchlistRows([{ symbol: scanned.symbol, targetBuyPrice: scanned.close / 1.05 }], [scanned]);
    expect(row.priceAsOf).toBe('2026-12-09T21:00:00Z');
  });
  it('carries a scored price bar day separately from the later read time', () => {
    const daily = { ...scanned, scoredOn: 'daily' as const, priceDay: '2026-12-10', priceFinal: true, lastUpdated: '2026-12-11T20:45:00Z' };
    const [holding] = buildLocalPortfolioHoldings([{ symbol: daily.symbol, quantity: 1, averageBuyPrice: 10 }], [daily]);
    const [watch] = buildLocalWatchlistRows([{ symbol: daily.symbol, targetBuyPrice: 10 }], [daily]);
    expect(holding.priceBarDay).toBe('2026-12-10');
    expect(watch.priceBarDay).toBe('2026-12-10');
  });

  it('carries the quote time for a name outside the scan, and none when there is none', () => {
    const [priced] = buildLocalPortfolioHoldings([{ symbol: 'ZZZZ', quantity: 1, averageBuyPrice: 10 }], [], { ZZZZ: { price: 12, currency: 'USD', asOf: '2026-12-10T20:00:00Z' } });
    expect(priced.priceAsOf).toBe('2026-12-10T20:00:00Z');
    const [unpriced] = buildLocalPortfolioHoldings([{ symbol: 'YYYY', quantity: 1, averageBuyPrice: 10 }], [], {});
    expect(unpriced.priceAsOf ?? null).toBeNull();
  });
});
