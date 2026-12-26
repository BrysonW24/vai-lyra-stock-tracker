/** "What could go wrong" on the stock page: only what is stored or read, each with where it is from. */
import { describe, expect, it } from 'vitest';
import { stockRisks, type StockRiskInput } from '@/components/tickers/stock-risks';
import type { DailyPriceSeries } from '@/lib/live-signals';
import type { PortfolioHolding } from '@/types/scanner';

const held = (symbol: string, weight: number, patch: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({
    symbol, quantity: 10, averagePrice: 100, currentPrice: 100, marketValue: weight * 100, unrealisedPnl: 0, unrealisedPnlPercent: 0, portfolioWeight: weight,
    currency: 'AUD', purchaseDate: '2026-03-02', riskState: 'neutral', priceAsOf: '2026-12-23T05:10:00Z', priceBarDay: '2026-12-23', scanned: true, ...patch,
  }) as PortfolioHolding;
const YEAR: DailyPriceSeries = {
  currency: 'AUD',
  points: [
    { date: '2025-12-24', value: 90 },
    { date: '2026-07-14', value: 100 },
    { date: '2026-10-09', value: 60 },
    { date: '2026-12-23', value: 80 },
  ],
};
const FALL = 'Its biggest fall in the past year was 40%, July to October';
const BOOK = [held('CBA.AX', 38), held('BHP.AX', 32), held('CSL.AX', 30)];
const risks = (patch: Partial<StockRiskInput> = {}) =>
  stockRisks({
    symbol: 'CBA.AX', holdings: BOOK, limits: { maxPositionPct: 20, riskComfort: null }, fx: null, baseCurrency: 'AUD',
    unavailable: false, prices: YEAR, now: new Date('2026-12-24T00:00:00Z'), ...patch,
  });
const facts = (patch?: Partial<StockRiskInput>) => risks(patch).map(({ fact }) => fact);

describe('what could go wrong with one share', () => {
  it('says the reader is past their own limit in it, then its biggest fall with both prices', () => {
    const [size, fall, ...more] = risks();
    expect(size!.fact).toBe('CBA.AX is 38% of your portfolio');
    expect(size!.from).toContain('Above your limit of 20% in one name');
    expect(size!.from).toContain('23 Dec');
    expect(fall!.fact).toBe(FALL);
    expect(fall!.from).toMatch(/^A\$100\.00 on 14 July? to A\$60\.00 on 9 Oct \(Yahoo\)\.$/);
    expect(more).toEqual([]);
  });

  it('says a loss line that was passed', () => {
    const lost = [held('CBA.AX', 10, { marketValue: 1000, unrealisedPnl: -1000, unrealisedPnlPercent: -50 }), held('BHP.AX', 90)];
    expect(facts({ holdings: lost })).toEqual(['CBA.AX is 50.0% below what you paid', FALL]);
  });

  it('never says a limit the reader did not set, nor another holding’s', () => {
    expect(facts({ limits: { maxPositionPct: null, riskComfort: null } })).toEqual([FALL]);
    expect(facts({ symbol: 'CSL.AX', limits: { maxPositionPct: 35, riskComfort: null } })).toEqual([FALL]);
  });

  it('says so when the limits could not be read, only to someone who holds it', () => {
    expect(facts({ limits: null })).toEqual(['Your own limits were not checked', FALL]);
    expect(facts({ limits: null, symbol: 'NVDA' })).toEqual([FALL]);
    expect(facts({ limits: null, unavailable: true })).toEqual([FALL]);
  });

  it('says whose loss line it is: the reader’s own, or Lyra’s', () => {
    const lost = [held('CBA.AX', 10, { marketValue: 1000, unrealisedPnl: -1000, unrealisedPnlPercent: -50 }), held('BHP.AX', 90)];
    const from = (riskComfort: string | null) => risks({ holdings: lost, limits: { maxPositionPct: null, riskComfort } })[0]!.from;
    expect(from(null)).toContain("Past the 8% loss line, by Lyra's default");
    expect(from('conservative')).toContain('Past the 5% loss line, from your own risk setting');
  });

  // Each stands alone for a name that is not held, and under a passed limit, which it must not contradict.
  const PASSED = 'CBA.AX is 38% of your portfolio';
  it('says only that the prices were not read, and never that nothing was checked or that there is no risk', () => {
    const unread = { fact: 'Its past prices could not be read just now', from: 'That does not mean there is no risk.' };
    expect(risks({ symbol: 'NVDA', prices: null })).toEqual([unread]);
    expect(risks({ prices: null })).toEqual([expect.objectContaining({ fact: PASSED }), unread]);
  });

  it('says only that it never closed lower, and never that no risk was found', () => {
    const rising: DailyPriceSeries = { currency: 'AUD', points: [{ date: '2026-11-02', value: 10 }, { date: '2026-12-23', value: 12 }] };
    const higher = { fact: 'It has not closed lower since 2 Nov', from: "By Yahoo's closes, but other risks can exist." };
    expect(risks({ symbol: 'NVDA', prices: rising })).toEqual([higher]);
    expect(risks({ prices: rising })).toEqual([expect.objectContaining({ fact: PASSED }), higher]);
  });
});
