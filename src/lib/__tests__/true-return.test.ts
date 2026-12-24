/** The return on all the money put in, sold shares included, against the same money in an index fund. Figures worked by hand. */
import { describe, expect, it } from 'vitest';
import { compareWithIndex, type IndexSeries } from '@/lib/portfolio-frame';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { SoldParcel, SoldShares } from '@/lib/true-return/sold-shares';
import { parcelsOf, trueReturn, trueReturnInAud, type Parcel } from '@/lib/true-return/true-return';
import type { PortfolioHolding } from '@/types/scanner';

const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, marketValue: 1500, currency: 'USD', purchaseDate: '2026-01-05', ...patch }) as PortfolioHolding;
const gone = (patch: Partial<SoldParcel>): SoldParcel => ({
  symbol: 'AMD', currency: 'USD', shares: 10, sharesToday: 10, boughtOn: '2026-01-05', cost: 1000, soldOn: '2026-03-02', worth: 1300,
  tax: { twelveMonthsOn: '2027-01-05', heldOverTwelveMonths: false, taxYear: '2025-26' }, ...patch,
});
const none: SoldShares = { parcels: [], leftOut: [], kept: {} };
const sold = (...parcels: SoldParcel[]): SoldShares => ({ ...none, parcels });
const series = (rows: Array<[string, number]>): IndexSeries => ({ dates: rows.map(([day]) => day), closes: rows.map(([, close]) => close) });
const paid = (dividends: Array<[string, number]>, currency = 'USD') => ({ currency, dividends: dividends.map(([exDate, amount]) => ({ exDate, amount })), splits: [], closes: {}, readAt: '2026-12-23T00:00:00Z' });

const index = series([['2026-01-05', 100], ['2026-03-02', 110], ['2026-12-23', 150]]);
const fund = series([['2026-01-05', 100], ['2026-03-02', 112], ['2026-12-23', 160]]);
const bare = { indices: { USD: index } };
const market = { indices: { USD: index }, funds: { USD: fund } };

describe('the return with sold shares counted', () => {
  it('takes the money out of the index on the day the shares were sold', () => {
    const row = trueReturn(parcelsOf([held({})], sold(gone({}))), 'USD', bare, null)!;
    // Held: 1000 is 1500, and 1500 in the index. Sold: 1000 brought 1300, and was 1100 in the index that day.
    expect(row.held).toMatchObject({ cost: 1000, gain: 500 });
    expect(row.held.indexGain).toBeCloseTo(500, 9);
    expect(row.sold).toMatchObject({ cost: 1000, gain: 300 });
    expect(row.sold.indexGain).toBeCloseTo(100, 9);
    expect(row.yoursPct).toBeCloseTo(40, 9);
    expect(row.indexPct).toBeCloseTo(30, 9);
    expect(row.gapPts).toBeCloseTo(10, 9);
    expect(row).toMatchObject({ indices: ['S&P 500'], withDividends: false, since: '2026-01-05', indexDate: '2026-12-23', counted: ['AMD', 'NVDA'], leftOut: [] });
  });

  it('gives a return when everything has been sold', () => {
    const row = trueReturn(parcelsOf([], sold(gone({ worth: 900 }))), 'USD', bare, null)!;
    expect(row.yoursPct).toBeCloseTo(-10, 9);
    expect(row.held.cost).toBe(0);
  });

  it('is the figure Portfolio has now for holdings with nothing sold, dividends on both sides or on neither', () => {
    const book = [held({}), held({ symbol: 'MSFT', quantity: 3, averagePrice: 400, marketValue: 1000, brokerageFee: 5, purchaseDate: '2026-03-02' }), held({ symbol: 'TSM', purchaseDate: null })];
    const actions: ActionsBySymbol = { NVDA: paid([['2026-02-02', 1]]), MSFT: paid([['2026-06-01', 2]]), TSM: paid([]) };
    for (const known of [actions, null]) {
      const [now] = compareWithIndex(book, market.indices, market.funds, known);
      const row = trueReturn(parcelsOf(book, none), 'USD', market, known)!;
      expect(row.yoursPct).toBeCloseTo(now!.yoursPct, 9);
      expect(row.indexPct).toBeCloseTo(now!.indexPct, 9);
      expect(row).toMatchObject({ indices: [now!.index], withDividends: now!.withDividends, since: now!.since });
      expect(row.leftOut).toEqual([{ symbol: 'TSM', currency: 'USD', soldOn: null, reason: 'date' }]);
    }
  });
});

describe('dividends', () => {
  const dates = paid([['2026-01-05', 1], ['2026-02-02', 1], ['2026-03-02', 1], ['2026-03-03', 1]]);

  it('count from the day after the purchase to the day of the sale, in today\'s shares', () => {
    const row = trueReturn(parcelsOf([], sold(gone({ sharesToday: 40 }))), 'USD', market, { AMD: dates })!;
    expect(row.sold.dividends).toBe(80);
    expect(row.sold).toMatchObject({ price: 300, gain: 380 });
    expect(row.sold.indexGain).toBeCloseTo(120, 9);
    expect(row).toMatchObject({ withDividends: true, indices: ['S&P 500 fund (SPY)'] });
  });

  it('end at the fund\'s last day when the shares were sold after it', () => {
    const late = paid([['2026-12-23', 1], ['2026-12-24', 1]]);
    const row = trueReturn(parcelsOf([], sold(gone({ soldOn: '2026-12-24' }))), 'USD', market, { AMD: late })!;
    expect(row.sold.dividends).toBe(10);
    expect(row.sold.indexGain).toBeCloseTo(600, 9);
  });

  it('count on neither side when one sold share\'s are not known, or are in another currency', () => {
    for (const AMD of [null, paid([['2026-02-02', 1]], 'EUR')]) {
      const row = trueReturn(parcelsOf([held({})], sold(gone({}))), 'USD', market, { NVDA: dates, AMD })!;
      expect(row).toMatchObject({ withDividends: false, indices: ['S&P 500'] });
      expect(row.total.dividends).toBe(0);
      expect(row.indexPct).toBeCloseTo(30, 9);
    }
  });
});

describe('what is counted', () => {
  it('counts what is left of a holding purchase by purchase, so it adds up with what was sold', () => {
    // 10 at 100 and 10 at 200, the first 10 sold. The holding says 10 at the average of 150.
    const book = parcelsOf([held({ symbol: 'AMD', averagePrice: 150, marketValue: 2500 })], { ...sold(gone({})), kept: { AMD: [{ boughtOn: '2026-03-02', shares: 10, cost: 2000 }] } });
    const row = trueReturn(book, 'USD', bare, null)!;
    expect(row.total).toMatchObject({ cost: 3000, gain: 800 });
    expect(row.held.indexGain).toBeCloseTo(2000 * (150 / 110 - 1), 9);
  });

  it('shares a split holding out over its purchases in today\'s shares', () => {
    // Bought as 3 and 1 before a 10-for-1 split: 40 shares now.
    const { parcels } = parcelsOf([held({ quantity: 40, marketValue: 4000 })], { ...none, kept: { NVDA: [{ boughtOn: '2026-01-05', shares: 3, cost: 900 }, { boughtOn: '2026-03-02', shares: 1, cost: 500 }] } });
    expect(parcels.map(({ sharesToday, worth, cost }: Parcel) => [sharesToday, worth, cost])).toEqual([[30, 3000, 900], [10, 1000, 500]]);
  });

  it('names each thing left out, with whether it was sold and why', () => {
    const book = parcelsOf(
      [held({}), held({ symbol: 'A', marketValue: Number.NaN }), held({ symbol: 'B', splitCheck: 'pending' }), held({ symbol: 'C', splitCheck: 'failed' }), held({ symbol: 'D', averagePrice: 0 }), held({ symbol: 'E', purchaseDate: '2025-12-31' }), held({ symbol: 'F' })],
      { parcels: [], leftOut: [{ symbol: 'G', currency: 'USD', soldOn: '2026-03-02', shares: 5, reason: 'record' }], kept: { F: [{ boughtOn: null, shares: 5, cost: 500 }, { boughtOn: '2026-01-05', shares: 5, cost: 500 }] } },
    );
    const row = trueReturn(book, 'USD', bare, null)!;
    expect(row.leftOut.map(({ symbol, reason, soldOn }) => [symbol, reason, soldOn])).toEqual([
      ['A', 'price', null], ['B', 'checking', null], ['C', 'split', null], ['D', 'cost', null], ['F', 'date', null], ['G', 'record', '2026-03-02'], ['E', 'early', null],
    ]);
    expect(row.counted).toEqual(['NVDA', 'F']);
  });

  it('keeps each currency to itself, and has no figure without its index or anything to count', () => {
    const book = parcelsOf([held({}), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 1100 })], none);
    expect(trueReturn(book, 'USD', bare, null)!.counted).toEqual(['NVDA']);
    expect(trueReturn(book, 'AUD', bare, null)).toBeNull();
    expect(trueReturn(book, 'AUD', { indices: { AUD: index } }, null)!.yoursPct).toBeCloseTo(10, 9);
    expect(trueReturn(parcelsOf([held({ purchaseDate: null })], none), 'USD', bare, null)).toBeNull();
  });
});

describe('one return in Australian dollars', () => {
  /** Australian dollars for one US dollar. */
  const rate = series([['2026-01-02', 1.5], ['2026-02-02', 1.4], ['2026-03-02', 1.6], ['2026-12-23', 1.25]]);
  const asx = series([['2026-01-05', 8000], ['2026-12-23', 8800]]);
  const both = { indices: { USD: index, AUD: asx } };
  const bhp = held({ symbol: 'BHP.AX', currency: 'AUD', quantity: 50, averagePrice: 40, marketValue: 2500 });

  it('counts the move in the dollar, and says how much of the gain it is', () => {
    const row = trueReturnInAud(parcelsOf([held({})], none), both, null, rate)!;
    // US$1,000 at 1.50 was A$1,500. US$1,500 at 1.25 is A$1,875: up US$500 at 1.25, less A$250 on the dollar.
    expect(row.total).toMatchObject({ cost: 1500, price: 625, currency: -250, dividends: 0, gain: 375 });
    expect(row.yoursPct).toBeCloseTo(25, 9);
    // The same money in the index went up 50% in US dollars, so it is the same A$1,875.
    expect(row.total.indexGain).toBeCloseTo(375, 9);
    expect(row).toMatchObject({ currency: 'AUD', indices: ['S&P 500'] });
  });

  it('takes a sale at the rate of the day it was sold, not today\'s', () => {
    const row = trueReturnInAud(parcelsOf([], sold(gone({}))), both, null, rate)!;
    // US$1,300 at 1.60 is A$2,080, against A$1,500 paid.
    expect(row.sold.gain).toBeCloseTo(580, 9);
    expect(row.sold.price).toBeCloseTo(480, 9);
    expect(row.sold.currency).toBeCloseTo(100, 9);
    expect(row.sold.indexGain).toBeCloseTo(1100 * 1.6 - 1500, 9);
  });

  it('adds a US and an Australian share together, each against its own market', () => {
    const row = trueReturnInAud(parcelsOf([held({}), bhp], none), both, null, rate)!;
    expect(row.total).toMatchObject({ cost: 3500, gain: 875, currency: -250 });
    expect(row.total.indexGain).toBeCloseTo(375 + 200, 9);
    expect(row.indices).toEqual(['S&P 500', 'ASX 200']);
  });

  it('puts each dividend in at the rate of its own day', () => {
    const funds = { indices: both.indices, funds: { USD: fund, AUD: asx } };
    const actions: ActionsBySymbol = { NVDA: paid([['2026-02-02', 2], ['2026-03-02', 2]]) };
    // US$20 at 1.40 and US$20 at 1.60.
    expect(trueReturnInAud(parcelsOf([held({})], none), funds, actions, rate)!.total.dividends).toBeCloseTo(60, 9);
  });

  it('is the plain Australian return for a book with no US shares, and needs no rate for it', () => {
    const book = parcelsOf([bhp], none);
    expect(trueReturnInAud(book, both, null, null)).toEqual(trueReturn(book, 'AUD', both, null));
  });

  it('has no figure for US shares without the rate, or without one of the indices', () => {
    const book = parcelsOf([held({}), bhp], none);
    expect(trueReturnInAud(book, both, null, null)).toBeNull();
    expect(trueReturnInAud(book, { indices: { USD: index } }, null, rate)).toBeNull();
  });

  it('names a purchase from before the rate starts, and a share in another currency', () => {
    const early = series([['2026-02-02', 1.4], ['2026-12-23', 1.25]]);
    const book = parcelsOf([held({}), bhp, held({ symbol: 'VOD.L', currency: 'GBP' })], none);
    const row = trueReturnInAud(book, both, null, early)!;
    expect(row.counted).toEqual(['BHP.AX']);
    expect(row.leftOut).toEqual([
      { symbol: 'VOD.L', currency: 'GBP', soldOn: null, reason: 'currency' },
      { symbol: 'NVDA', currency: 'USD', soldOn: null, reason: 'early' },
    ]);
  });
});
