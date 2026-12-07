/** The whole-portfolio frame: currencies are converted before adding, and only like is compared. */
import { describe, expect, it } from 'vitest';
import { compareWithIndex, spread } from '@/lib/portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, marketValue: 1500, currency: 'USD', purchaseDate: '2026-01-05', ...patch }) as PortfolioHolding;

describe('how the book is spread', () => {
  const book = [held({}), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 750 }), held({ symbol: 'VOD.L', currency: 'GBP' })];

  it('converts US dollars before taking shares, and names what it leaves out', () => {
    const result = spread(book, 1.5);
    expect(result.totalAud).toBe(3000);
    expect(result.byCurrency).toEqual([{ name: 'USD', percent: 75 }, { name: 'AUD', percent: 25 }]);
    expect(result.byName[0]).toEqual({ name: 'NVDA', percent: 75 });
    expect(result.byTheme).toEqual(expect.arrayContaining([{ name: 'AI', percent: 75 }, { name: 'Chips', percent: 75 }, { name: 'No theme listed', percent: 25 }]));
    expect(result.leftOut).toEqual(['VOD.L']);
  });

  it('adds no US dollar value when there is no rate', () => {
    expect(spread(book, null).totalAud).toBe(750);
    expect(spread(book, null).leftOut).toEqual(['NVDA', 'VOD.L']);
  });
});

describe('the same money in an index', () => {
  const index = { dates: ['2026-01-02', '2026-01-06', '2026-12-04'], closes: [100, 105, 120] };

  it('uses the last close on or before the purchase date', () => {
    const [row] = compareWithIndex([held({})], { USD: index });
    expect(row).toMatchObject({ index: 'S&P 500', counted: 1, skipped: 0 });
    expect(row!.yoursPct).toBeCloseTo(50);
    expect(row!.indexPct).toBeCloseTo(20);
  });

  it('leaves out a holding with no date, or bought before the series starts', () => {
    const [row] = compareWithIndex([held({}), held({ symbol: 'AMD', purchaseDate: undefined }), held({ symbol: 'MU', purchaseDate: '2019-01-01' })], { USD: index });
    expect(row).toMatchObject({ counted: 1, skipped: 2 });
    expect(compareWithIndex([held({ purchaseDate: undefined })], { USD: index })).toEqual([]);
  });
});
