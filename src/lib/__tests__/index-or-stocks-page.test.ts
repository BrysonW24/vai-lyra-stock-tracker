/** What the "Index fund or stocks" page shows. Made-up names and figures, worked by hand. */
import { describe, expect, it } from 'vitest';
import type { IndexSeries } from '@/lib/portfolio-frame';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import { averageDaysHeld, heldWords, indexOrStocksPage, placeBack, wholesThatAdd, type IndexOrStocksPage } from '@/lib/true-return/index-or-stocks-page';
import type { SoldParcel, SoldShares } from '@/lib/true-return/sold-shares';
import type { PortfolioHolding } from '@/types/scanner';

const series = (rows: Array<[string, number]>): IndexSeries => ({ dates: rows.map(([day]) => day), closes: rows.map(([, close]) => close) });
const closesOf = (rows: Array<[string, number]>) => ({ ...series(rows), lastDayFinished: true });
const held = (symbol: string, over: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ symbol, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', quantity: 10, averagePrice: 100, currentPrice: 150, marketValue: 1500, purchaseDate: '2026-01-05', ...over }) as PortfolioHolding;
const said = (kind: 'company' | 'fund' | undefined, dividends: Array<{ exDate: string; amount: number }> = [], currency = 'USD') => ({ currency, dividends, splits: [], closes: {}, readAt: 'now', ...(kind ? { kind } : {}) });
const sale = (symbol: string, over: Partial<SoldParcel> = {}): SoldParcel =>
  ({ symbol, currency: 'USD', shares: 10, sharesToday: 10, boughtOn: '2026-01-05', cost: 1000, soldOn: '2026-03-02', worth: 1300, tax: { twelveMonthsOn: '2027-01-05', heldOverTwelveMonths: false, taxYear: '2025-26' }, ...over });
const sold = (...parcels: SoldParcel[]): SoldShares => ({ parcels, leftOut: [], kept: {} });

const market = {
  indices: { USD: series([['2026-01-05', 100], ['2026-03-02', 110], ['2026-12-23', 150]]) },
  funds: { USD: series([['2026-01-05', 100], ['2026-03-02', 112], ['2026-12-23', 160]]) },
};
const actions: ActionsBySymbol = { UPPP: said('company', [{ exDate: '2026-02-02', amount: 1 }]), DOWN: said('company'), GLDX: said('fund'), ODDD: said(undefined), LOST: null };
const closes = {
  UPPP: closesOf([['2026-01-05', 105], ['2026-03-02', 120], ['2026-12-23', 150]]),
  DOWN: closesOf([['2026-01-05', 100], ['2026-03-02', 131], ['2026-12-23', 90]]),
  SPY: closesOf([['2026-01-05', 100], ['2026-03-02', 111], ['2026-12-23', 155]]),
};
const ask = (over: Partial<Parameters<typeof indexOrStocksPage>[0]> = {}) => indexOrStocksPage({ holdings: [held('UPPP')], sold: sold(), market, actions, closes, base: 'USD', ...over });
function compared(page: IndexOrStocksPage) {
  if (page.kind !== 'compared') throw new Error(`the page is ${page.kind}`);
  return page;
}

describe('company by company', () => {
  const page = compared(ask({ holdings: [held('UPPP'), held('DOWN', { averagePrice: 300, marketValue: 900, currentPrice: 90 })], sold: sold(sale('GONE')), actions: { ...actions, GONE: said('company') } }));

  it('gives each its own gain and the same money in the fund, the largest amount put in first', () => {
    // UPPP: 1000 is 1500 and paid 10. The fund turns 1000 into 1600, and into 1120 by the day GONE was sold.
    expect(page.companies).toEqual([
      { symbol: 'DOWN', cost: 3000, gain: -2100, indexGain: expect.closeTo(1800, 6), sold: false },
      { symbol: 'GONE', cost: 1000, gain: 300, indexGain: expect.closeTo(120, 6), sold: true },
      { symbol: 'UPPP', cost: 1000, gain: 510, indexGain: expect.closeTo(600, 6), sold: false },
    ]);
  });

  it('adds to the two figures at the top', () => {
    const sum = (key: 'gain' | 'indexGain') => page.companies.reduce((total, row) => total + row[key], 0);
    expect(sum('gain')).toBeCloseTo(page.row.total.gain, 6);
    expect(sum('indexGain')).toBeCloseTo(page.row.total.indexGain, 6);
  });

  it('leaves dividends off every row when they are off the whole', () => {
    const priceOnly = compared(ask({ market: { indices: market.indices } }));
    expect(priceOnly.row.withDividends).toBe(false);
    expect(priceOnly.companies).toEqual([{ symbol: 'UPPP', cost: 1000, gain: 500, indexGain: expect.closeTo(500, 6), sold: false }]);
  });
});

describe('an index that starts before the fund', () => {
  // UPPP was bought on the one day the index has and the fund does not.
  const page = compared(ask({
    holdings: [held('UPPP'), held('DOWN', { purchaseDate: '2026-03-02', marketValue: 900 }), held('SPY', { marketValue: 3600 })],
    market: { indices: market.indices, funds: { USD: series([['2026-01-06', 100], ['2026-03-02', 112], ['2026-12-23', 160]]) } },
  }));

  it('leaves the purchase out of the rows as it is out of the total', () => {
    expect(page.row.withDividends).toBe(true);
    // 1000 in the fund at 112 is worth 160/112 of it.
    expect(page.companies).toEqual([{ symbol: 'DOWN', cost: 1000, gain: -100, indexGain: expect.closeTo(428.571, 2), sold: false }]);
    expect(page.row.total).toMatchObject({ gain: -100, indexGain: expect.closeTo(428.571, 2) });
    expect(page.notCounted.map(({ symbol }) => symbol)).toEqual(['UPPP']);
    expect(page.part).toBe(true);
  });

  it('leaves it out of the line, the days held and the split too', () => {
    expect(page.line!.days).toEqual(['2026-03-02', '2026-12-23']);
    expect(page.line!.yours).toEqual([310, -100].map((value) => expect.closeTo(value, 6)));
    expect(page.line!.fund).toEqual([0, 428.571].map((value) => expect.closeTo(value, 2)));
    expect(page.heldDays).toBeCloseTo(296, 6);
    expect(page.split).toMatchObject({ indexFunds: 60, companies: 15, notCounted: 25 });
  });
});

describe('the figures as printed', () => {
  it('are whole numbers that add to the whole total', () => {
    expect(wholesThatAdd([33.4, 33.3, 33.3])).toEqual([34, 33, 33]);
    // 10.6 and 0.4 with -4.6 are 6.4, which is 6: the floors are 10, -5 and 0, and the largest part left over gets the one.
    expect(wholesThatAdd([10.6, -4.6, 0.4])).toEqual([11, -5, 0]);
    expect(wholesThatAdd([])).toEqual([]);
  });
});

describe('how long the money has been in', () => {
  it('counts a bigger purchase for more and stops at a sale', () => {
    const page = compared(ask({ sold: sold(sale('GONE', { cost: 3000 })), actions: { ...actions, GONE: said('company') } }));
    // UPPP: 1000 for the 352 days to 23 Dec. GONE: 3000 for the 56 days to its sale. 520,000 over 4000.
    expect(page.heldDays).toBeCloseTo(130, 6);
    expect(averageDaysHeld([], page.row, { currency: 'USD', market, actions, audPerUsd: null })).toBe(0);
  });

  it('is said in whole months by the calendar, or in days under one', () => {
    expect(heldWords(90, '2026-04-05')).toBe('Held 3 months on average');
    expect(heldWords(89.9, '2026-04-05')).toBe('Held 2 months on average');
    expect(heldWords(31, '2026-02-05')).toBe('Held 1 month on average');
    expect(heldWords(30.9, '2026-02-05')).toBe('Held 30 days on average');
    expect(heldWords(1, '2026-02-05')).toBe('Held 1 day on average');
    expect(heldWords(0.4, '2026-02-05')).toBe('Held under a day on average');
  });
});

describe('the line day by day', () => {
  it('is money made on both sides, and ends on the two figures at the top', () => {
    const { line, row } = compared(ask({ sold: sold(sale('GONE')), actions: { ...actions, GONE: said('company') }, closes: { ...closes, GONE: closesOf([['2026-01-05', 100], ['2026-03-02', 125], ['2026-12-23', 5]]) } }));
    expect(line!.days).toEqual(['2026-01-05', '2026-03-02', '2026-12-23']);
    // Day one: 10 at 105 on 1000. By 2 March: 200 and a dividend of 10, and GONE brought 1300 for 1000.
    expect(line!.yours).toEqual([50, 510, row.total.gain].map((value) => expect.closeTo(value, 6)));
    // The fund: 12% on each 1000 by 2 March. GONE's part then stands still at 120.
    expect(line!.fund).toEqual([0, 240, 720].map((value) => expect.closeTo(value, 6)));
    expect(line!.marks).toEqual([{ at: 0, kind: 'buy' }, { at: 1, kind: 'sell' }]);
  });

  it('is not drawn when a name has no close for the day it was bought', () => {
    expect(compared(ask({ closes: {} })).line).toBeNull();
    expect(compared(ask({ closes: null })).line).toBeNull();
    expect(compared(ask({ closes: { UPPP: closesOf([['2026-03-02', 120], ['2026-12-23', 150]]) } })).line).toBeNull();
  });

  it('puts both markets in the one currency, each day at its own rate', () => {
    const both = { indices: {}, funds: { ...market.funds, AUD: series([['2026-01-05', 50], ['2026-12-23', 55]]) }, rates: { dates: ['2026-01-05', '2026-03-02', '2026-12-23'], audPerUsd: [1.5, 1.4, 1.6], readOn: '2026-12-24' } };
    const page = compared(ask({
      holdings: [held('UPPP'), held('DIGG.AX', { marketValue: 1200 })],
      market: both as unknown as Parameters<typeof indexOrStocksPage>[0]['market'],
      actions: { UPPP: said('company'), 'DIGG.AX': said('company', [], 'AUD') },
      closes: { ...closes, 'DIGG.AX': closesOf([['2026-01-05', 100], ['2026-12-23', 120]]) },
      base: 'AUD',
    }));
    // UPPP on 2 March: 1200 x 1.4 less 1500. DIGG.AX keeps its last close: nought.
    expect(page.line!.yours).toEqual([75, 180, 1100].map((value) => expect.closeTo(value, 6)));
    expect(page.line!.fund).toEqual([0, 68, 1160].map((value) => expect.closeTo(value, 6)));
    expect(page.rateDay).toBe('2026-12-23');
  });

  it('finds where the last six months start, and nothing when the line is shorter', () => {
    const days = ['2026-01-05', '2026-06-22', '2026-06-24', '2026-12-23'];
    expect(placeBack(days, 6)).toBe(1);
    expect(placeBack(days, 12)).toBeNull();
    expect(placeBack([], 6)).toBeNull();
  });
});

describe('what is not counted, and what is held', () => {
  it('names each one and why, and says when a company is among them', () => {
    const page = compared(ask({ holdings: [held('UPPP'), held('GLDX'), held('ODDD'), held('LOST'), held('DOWN', { purchaseDate: undefined })] }));
    expect(page.notCounted).toEqual([
      { symbol: 'GLDX', why: 'Another fund', needsDate: false },
      { symbol: 'LOST', why: 'Could not be read just now', needsDate: false },
      { symbol: 'ODDD', why: 'A code Lyra does not know', needsDate: false },
      { symbol: 'DOWN', why: 'No purchase date saved', needsDate: true },
    ]);
    expect(page.part).toBe(true);
    expect(compared(ask({ holdings: [held('UPPP'), held('GLDX')] })).part).toBe(false);
  });

  it('splits what is held by worth, and gives the index funds their worth and no gain', () => {
    const page = compared(ask({ holdings: [held('UPPP'), held('SPY', { marketValue: 6000 }), held('GLDX', { marketValue: 2500 })] }));
    expect(page.split).toEqual({ indexFunds: 60, companies: 15, notCounted: 25, names: ['SPY'], worth: 6000 });
    expect(compared(ask()).split).toBeNull();
  });
});

describe('which page it is', () => {
  it('has nothing to show with no holding and no sale', () => {
    expect(ask({ holdings: [] })).toEqual({ kind: 'nothing' });
  });

  it('gives no figure when something it needs was not read', () => {
    expect(ask({ sold: null })).toEqual({ kind: 'failed', why: 'sales' });
    expect(ask({ market: null })).toEqual({ kind: 'failed', why: 'prices' });
    expect(ask({ actions: null })).toEqual({ kind: 'failed', why: 'prices' });
    expect(ask({ market: { indices: {} } })).toEqual({ kind: 'failed', why: 'prices' });
    expect(ask({ holdings: [held('UPPP'), held('DIGG.AX')] })).toEqual({ kind: 'failed', why: 'rates' });
  });

  it('waits for a second day of prices', () => {
    expect(ask({ holdings: [held('UPPP', { purchaseDate: '2026-12-23' })] })).toMatchObject({ kind: 'wait', names: ['UPPP'], day: '2026-12-23' });
  });

  it('says there is no company to compare when only other funds, or companies it cannot count, are held', () => {
    expect(ask({ holdings: [held('GLDX')] })).toMatchObject({ kind: 'none', notCounted: [{ symbol: 'GLDX' }] });
    expect(ask({ holdings: [held('UPPP', { purchaseDate: '2020-01-06' })] })).toMatchObject({ kind: 'none', notCounted: [{ symbol: 'UPPP', why: 'Bought before the index figures start' }] });
  });

  it('is unsure there is no company when a name was not read or is not known', () => {
    expect(ask({ holdings: [held('SPY'), held('LOST')] })).toMatchObject({ kind: 'funds', unsure: true, notCounted: [{ symbol: 'LOST' }] });
    expect(ask({ holdings: [held('SPY'), held('ODDD')] })).toMatchObject({ kind: 'funds', unsure: true });
    expect(ask({ holdings: [held('SPY'), held('GLDX')] })).toMatchObject({ kind: 'funds', unsure: false });
  });

  it('shows index funds alone against the money put in, with no comparison', () => {
    const page = ask({ holdings: [held('SPY', { marketValue: 1550 })] });
    expect(page).toMatchObject({ kind: 'funds', names: ['SPY'], worth: 1550, cost: 1000, gain: 550 });
    if (page.kind !== 'funds') throw new Error(page.kind);
    expect(page.line!.worth).toEqual([1000, 1110, 1550].map((value) => expect.closeTo(value, 6)));
    expect(page.line!.putIn).toEqual([1000, 1000, 1000]);
    // One with no day it was bought has a worth and no gain.
    expect(ask({ holdings: [held('SPY', { purchaseDate: undefined })] })).toMatchObject({ kind: 'funds', worth: 1500, gain: null, line: null });
  });
});
