import { beforeEach, describe, expect, it, vi } from 'vitest';

const lookupMarketQuote = vi.fn();
const readHoldingActions = vi.fn();
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: (symbol: string) => lookupMarketQuote(symbol) }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: (...args: unknown[]) => readHoldingActions(...args) }));

import { holdingSplit, splitNote, type SplitActions } from '@/lib/holding-splits';
import { withSplits } from '@/lib/holding-splits-server';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import type { PortfolioHolding } from '@/types/scanner';

const NOW = Date.parse('2026-12-07T00:00:00Z');
const TODAY = '2026-12-07';
// A 10-for-1 split in June 2024; the restated close on the purchase date was $40 (it traded at $400).
const NVDA: SplitActions = { splits: [{ date: '2024-06-10', factor: 10, label: '10-for-1' }], closes: { '2023-05-01': 40 } };

const record = (averagePrice: number, purchaseDate: string | null = '2023-05-01') => ({ averagePrice, purchaseDate });

describe('holdingSplit', () => {
  it('tells an old-share record from a new-share one by the price paid', () => {
    expect(holdingSplit(record(405), NVDA, TODAY)).toMatchObject({ state: 'before', factor: 10 });
    expect(holdingSplit(record(41), NVDA, TODAY)).toMatchObject({ state: 'after' });
    expect(holdingSplit(record(130), NVDA, TODAY)).toMatchObject({ state: 'unknown' });
    expect(holdingSplit(record(405), { ...NVDA, closes: {} }, TODAY)).toMatchObject({ state: 'unknown' });
  });

  it('says nothing for a purchase after the split, a split ahead or a tiny stock dividend', () => {
    expect(holdingSplit(record(120, '2025-01-02'), NVDA, TODAY)).toBeNull();
    expect(holdingSplit(record(405), NVDA, '2024-06-01')).toBeNull();
    expect(holdingSplit(record(40), { splits: [{ date: '2024-06-10', factor: 1.05, label: '21-for-20' }], closes: {} }, TODAY)).toBeNull();
  });

  it('reads a reverse split the same way', () => {
    const reverse: SplitActions = { splits: [{ date: '2025-03-03', factor: 0.1, label: '1-for-10' }], closes: { '2024-01-05': 20 } };
    expect(holdingSplit(record(2.1, '2024-01-05'), reverse, TODAY)).toMatchObject({ state: 'before', factor: 0.1 });
  });

  it('without a purchase date speaks up only when the price looks like an old-share one', () => {
    const recent: SplitActions = { splits: [{ date: '2026-11-02', factor: 4, label: '4-for-1' }], closes: {} };
    expect(holdingSplit(record(400, null), recent, TODAY, 101)).toMatchObject({ state: 'unknown' });
    expect(holdingSplit(record(95, null), recent, TODAY, 101)).toBeNull();
  });

  it('an undated holding is checked against a split of any age', () => {
    const old: SplitActions = { splits: [{ date: '2024-07-15', factor: 10, label: '10-for-1' }], closes: {} };
    // Price paid 1400 against 350 today: neither near one nor near the ratio, so it cannot be told.
    expect(holdingSplit(record(1400, null), old, TODAY, 350)).toMatchObject({ state: 'unknown' });
    expect(holdingSplit(record(1400, null), old, TODAY)).toMatchObject({ state: 'unknown' });
    expect(holdingSplit(record(340, null), old, TODAY, 350)).toBeNull();
  });

  it('tells the reader what was counted', () => {
    expect(splitNote('NVDA', 10, holdingSplit(record(405), NVDA, TODAY))).toContain('Your 10 shares are counted as 100');
    expect(splitNote('NVDA', 10, holdingSplit(record(130), NVDA, TODAY))).toContain('no value or gain is shown');
  });
});

describe('a split never reads as a loss', () => {
  it('in the on-device book', () => {
    const split = holdingSplit(record(400), NVDA, TODAY)!;
    const [row] = buildLocalPortfolioHoldings(
      [{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 400, purchaseDate: '2023-05-01' }],
      [],
      { NVDA: { price: 120, currency: 'USD', split } },
    );
    expect(row).toMatchObject({ quantity: 100, averagePrice: 40, marketValue: 12000, unrealisedPnl: 8000, unrealisedPnlPercent: 200 });
  });

  it('shows no gain at all when the record cannot be read', () => {
    const split = holdingSplit(record(130), NVDA, TODAY)!;
    const [row] = buildLocalPortfolioHoldings([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 130 }], [], { NVDA: { price: 120, currency: 'USD', split } });
    expect(row!.unrealisedPnl).toBeNaN();
    expect(row!.marketValue).toBeNaN();
  });

  describe('in the account book', () => {
    const holding = {
      symbol: 'NVDA',
      quantity: 10,
      averagePrice: 400,
      currentPrice: 120,
      marketValue: 1200,
      unrealisedPnl: -2800,
      unrealisedPnlPercent: -70,
      purchaseDate: '2023-05-01',
      currency: 'USD',
    } as PortfolioHolding;

    beforeEach(() => {
      lookupMarketQuote.mockReset();
      readHoldingActions.mockReset().mockResolvedValue({ NVDA });
    });

    it('is counted in new shares', async () => {
      const [row] = await withSplits([holding], new Set(), NOW);
      expect(row).toMatchObject({ quantity: 100, averagePrice: 40, marketValue: 12000, unrealisedPnl: 8000 });
      expect(row!.splitNote).toContain('10-for-1');
    });

    it('takes a fresh price just after a split, not the saved one', async () => {
      readHoldingActions.mockResolvedValue({ NVDA: { ...NVDA, splits: [{ date: '2026-12-04', factor: 10, label: '10-for-1' }] } });
      lookupMarketQuote.mockResolvedValue({ valid: true, price: 41 });
      const [row] = await withSplits([{ ...holding, currentPrice: 400 }], new Set(), NOW);
      expect(row).toMatchObject({ currentPrice: 41, marketValue: 4100, unrealisedPnl: 100 });
    });

    it('never asks about a retired symbol, even just after a split under those letters', async () => {
      const recent = { ...NVDA, splits: [{ date: '2026-12-04', factor: 10, label: '10-for-1' }] };
      readHoldingActions.mockResolvedValue({ NVDA: recent });
      lookupMarketQuote.mockResolvedValue({ valid: true, price: 41 });
      const gone = { ...holding, currentPrice: Number.NaN, marketValue: Number.NaN };
      expect(await withSplits([gone], new Set(['NVDA']), NOW)).toEqual([gone]);
      expect(readHoldingActions).not.toHaveBeenCalled();
      expect(lookupMarketQuote).not.toHaveBeenCalled();

      // Beside a name that did split: only that one is asked about, and the retired row keeps its figures.
      readHoldingActions.mockResolvedValue({ MSFT: NVDA });
      const [other, kept] = await withSplits([{ ...holding, id: 'b', symbol: 'MSFT' }, gone], new Set(['NVDA']), NOW);
      expect(readHoldingActions).toHaveBeenCalledWith(['MSFT'], NOW);
      expect(other).toMatchObject({ quantity: 100 });
      expect(kept).toMatchObject({ quantity: holding.quantity, currentPrice: Number.NaN });
      expect(kept!.splitNote).toBeUndefined();
    });

    it('keeps its figures, marked unchecked, when the history cannot be read', async () => {
      readHoldingActions.mockRejectedValue(new Error('down'));
      expect(await withSplits([holding], new Set(), NOW)).toMatchObject([{ ...holding, splitCheck: 'failed' }]);
    });
  });
});

describe('a weight waits for the split check', () => {
  it('says so instead of showing a percentage from a pre-split value', async () => {
    const { weightText } = await import('@/lib/portfolio-totals');
    const base = { portfolioWeight: 40, currencyWeight: undefined, currency: 'USD' };
    expect(weightText({ ...base, splitCheck: 'pending' })).toBe('Checking splits');
    expect(weightText({ ...base, splitCheck: 'failed' })).toBe('split unchecked');
    expect(weightText(base)).toBe('40.0%');
  });
});
