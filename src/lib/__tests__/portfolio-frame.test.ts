/** The whole-portfolio frame: currencies are converted before adding, and only like is compared. */
import { describe, expect, it } from 'vitest';
import { compareWithIndex, gapWords, spread } from '@/lib/portfolio-frame';
import { parseAdjusted } from '@/lib/market/adjusted-closes';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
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

  it('names a share bought on several days once', () => {
    const twice = [held({}), held({ purchaseDate: '2026-03-05', marketValue: 300 }), held({ symbol: 'VOD.L', currency: 'GBP' }), held({ symbol: 'VOD.L', currency: 'GBP', purchaseDate: '2026-03-05' })];
    expect(spread(twice, 1.5).leftOut).toEqual(['VOD.L']);
    expect(spread(twice, 1.5).byName).toEqual([{ name: 'NVDA', percent: 100 }]);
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

  it('sets each purchase of a share against the index from its own day, and counts the share once', () => {
    const lots = [held({}), held({ purchaseDate: '2026-01-06' })];
    const [row] = compareWithIndex(lots, { USD: index });
    expect(row).toMatchObject({ counted: 1, skipped: 0 });
    expect(row!.indexPct).toBeCloseTo((120 / 100 + 120 / 105) * 50 - 100);
    const [left] = compareWithIndex([held({}), held({ symbol: 'AMD', purchaseDate: undefined }), held({ symbol: 'AMD', purchaseDate: null })], { USD: index });
    expect(left).toMatchObject({ counted: 1, skipped: 1 });
  });

  it('leaves out a holding with no date, or bought before the series starts', () => {
    const [row] = compareWithIndex([held({}), held({ symbol: 'AMD', purchaseDate: undefined }), held({ symbol: 'MU', purchaseDate: '2019-01-01' })], { USD: index });
    expect(row).toMatchObject({ counted: 1, skipped: 2 });
    expect(compareWithIndex([held({ purchaseDate: undefined })], { USD: index })).toEqual([]);
  });
});

describe('with dividends', () => {
  const index = { dates: ['2026-01-02', '2026-12-04'], closes: [100, 120] };
  const fund = { dates: ['2026-01-02', '2026-12-04'], closes: [100, 122] };
  const paid = (currency: string, ...dividends: Array<[string, number]>): ActionsBySymbol[string] =>
    ({ currency, dividends: dividends.map(([exDate, amount]) => ({ exDate, amount })), splits: [], readAt: '', closes: {} });

  it('adds only what the shares were due after they were bought, up to the fund\'s last day', () => {
    const actions = { NVDA: paid('USD', ['2025-12-01', 7], ['2026-01-05', 7], ['2026-03-01', 1], ['2026-09-01', 2], ['2026-12-20', 7]) };
    const [row] = compareWithIndex([held({})], { USD: index }, { USD: fund }, actions);
    expect(row).toMatchObject({ withDividends: true, dividends: 30, since: '2026-01-05', index: 'S&P 500 fund (SPY)' });
    expect(row!.yoursPct).toBeCloseTo(53);
    expect(row!.indexPct).toBeCloseTo(22);
    expect(row!.gapPts).toBeCloseTo(31);
  });

  it('goes back to price only on both sides when any counted holding\'s dividends are unknown or in another currency', () => {
    const two = [held({}), held({ symbol: 'AMD' })];
    for (const amd of [null, paid('EUR', ['2026-03-01', 1])]) {
      const [row] = compareWithIndex(two, { USD: index }, { USD: fund }, { NVDA: paid('USD', ['2026-03-01', 1]), AMD: amd });
      expect(row).toMatchObject({ withDividends: false, dividends: 0, index: 'S&P 500', counted: 2 });
      expect(row!.yoursPct).toBeCloseTo(50);
    }
  });

  it('says ahead, behind or about level', () => {
    const row = compareWithIndex([held({})], { USD: index })[0]!;
    expect(gapWords(row)).toBe('30.0 points ahead of the S&P 500');
    expect(gapWords({ ...row, gapPts: -2.14 })).toBe('2.1 points behind the S&P 500');
    expect(gapWords({ ...row, gapPts: -0.4 })).toBe('About level with the S&P 500');
  });

  it('reads the restated closes, skipping days without one', () => {
    const chart = (adjclose: unknown) => ({ chart: { result: [{ meta: { exchangeTimezoneName: 'America/New_York' }, timestamp: [1767364200, 1767623400, 1767709800], indicators: { adjclose: [{ adjclose }] } }] } });
    expect(parseAdjusted(chart([100, null, 101.5]))).toEqual({ dates: ['2026-01-02', '2026-01-06'], closes: [100, 101.5] });
    expect(parseAdjusted(chart(undefined))).toBeNull();
    expect(parseAdjusted({})).toBeNull();
  });
});
