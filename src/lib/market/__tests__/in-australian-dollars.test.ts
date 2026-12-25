/** A book in both currencies against the S&P 500: both sides restated at each day's own rate, and no rate made up. */
import { describe, expect, it } from 'vitest';
import type { DailyRates } from '@/lib/market/aud-per-usd';
import { inAustralianDollars } from '@/lib/market/in-australian-dollars';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { PortfolioHolding } from '@/types/scanner';

const DAYS = ['2026-11-04', '2026-11-20', '2026-12-02', '2026-12-03', '2026-12-04'];
const on = (closes: number[], dates = DAYS) => ({ dates, closes });
const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 100, marketValue: 1000, currency: 'USD', purchaseDate: '2026-11-04', ...patch }) as PortfolioHolding;
const flat = on([100, 100, 100, 100, 100]);
const cba = held({ symbol: 'CBA.AX', currency: 'AUD', averagePrice: 150, currentPrice: 150, marketValue: 1500 });
// The US dollar goes from A$1.50 to A$1.65 on the last day the index closed, then to A$1.80 the day after.
const rates: DailyRates = { dates: [...DAYS, '2026-12-07'], audPerUsd: [1.5, 1.5, 1.5, 1.5, 1.65, 1.8], source: 'European Central Bank', readOn: '2026-12-08' };
const market = (over: object = {}) => ({ audPerUsd: 1.8, indices: { USD: flat, AUD: on([1, 2, 3, 4, 5]) }, funds: { USD: null, AUD: null }, ...over });
const closes = { NVDA: flat, 'CBA.AX': on([150, 150, 150, 150, 150]) };

describe('a book in both currencies, in Australian dollars', () => {
  it('takes each close at its own day, so flat US prices gain what the dollar gained, in the book and the index alike', () => {
    const own = inAustralianDollars([held({}), cba], closes, market(), null, rates)!;
    expect(own.closes?.NVDA?.closes).toEqual([150, 150, 150, 150, 165]);
    expect(own.market.indices.AUD?.closes).toEqual([150, 150, 150, 150, 165]);
    // Never the ASX 200, and nothing left in US dollars.
    expect(own.market.indices.USD).toBeNull();
    expect(own.closes?.['CBA.AX']?.closes).toEqual([150, 150, 150, 150, 150]);
    expect(own.holdings.map((holding) => holding.currency)).toEqual(['AUD', 'AUD']);
    expect(own.leftOut).toEqual([]);
  });

  it("values a US holding today at the rate of the index's last close, so both lines end in the same money", () => {
    const own = inAustralianDollars([held({})], closes, market(), null, rates)!;
    // A newer rate (A$1.80) is there, and is not used: the index's last point is at A$1.65.
    expect(own.holdings[0]).toMatchObject({ averagePrice: 150, currentPrice: 165, marketValue: 1650 });
    expect(own.valuedOn).toEqual({ day: '2026-12-04', published: '2026-12-04' });
    expect(own.holdings[0]!.marketValue / own.holdings[0]!.quantity).toBe(own.closes!.NVDA!.closes.at(-1));
  });

  it('uses the last published rate on a day with none, and says which day that was', () => {
    const weekend = { ...market(), indices: { USD: on([100, 100], ['2026-12-04', '2026-12-06']), AUD: null } };
    const own = inAustralianDollars([held({})], null, weekend, null, { ...rates, dates: rates.dates.slice(0, 5), audPerUsd: rates.audPerUsd.slice(0, 5) })!;
    expect(own.market.indices.AUD?.closes).toEqual([165, 165]);
    expect(own.valuedOn).toEqual({ day: '2026-12-06', published: '2026-12-04' });
  });

  it("counts a dividend, a fee and a split symbol's closes at their own day's rate", () => {
    const actions = { NVDA: { currency: 'USD', splits: [], closes: { '2026-11-04': 100, '2026-12-04': 100 }, dividends: [{ exDate: '2026-12-02', amount: 10 }, { exDate: '2026-12-04', amount: 10 }] }, 'CBA.AX': { currency: 'AUD', splits: [], closes: {}, dividends: [{ exDate: '2026-12-04', amount: 2 }] } } as unknown as ActionsBySymbol;
    const own = inAustralianDollars([held({ brokerageFee: 10 }), cba], closes, market({ funds: { USD: flat, AUD: null } }), actions, rates)!;
    expect(own.actions?.NVDA).toMatchObject({ currency: 'AUD', dividends: [{ exDate: '2026-12-02', amount: 15 }, { exDate: '2026-12-04', amount: 16.5 }], closes: { '2026-11-04': 150, '2026-12-04': 165 } });
    expect(own.actions?.['CBA.AX']?.dividends).toEqual([{ exDate: '2026-12-04', amount: 2 }]);
    expect(own.holdings[0]!.brokerageFee).toBe(15);
    expect(own.market.funds?.AUD?.closes).toEqual([150, 150, 150, 150, 165]);
  });

  it('leaves out, by name, a holding in a third currency and one bought before the first rate: no rate is made up', () => {
    const own = inAustralianDollars([held({}), held({ symbol: 'SHEL.L', currency: 'GBP' }), held({ symbol: 'AAPL', purchaseDate: '2026-10-01' }), cba], { ...closes, AAPL: flat, 'SHEL.L': flat }, market(), { AAPL: null, 'SHEL.L': null, NVDA: null }, rates)!;
    expect(own.leftOut).toEqual([{ symbol: 'SHEL.L', why: 'currency' }, { symbol: 'AAPL', why: 'rate' }]);
    expect(own.holdings.map((holding) => holding.symbol)).toEqual(['NVDA', 'CBA.AX']);
    expect(Object.keys(own.closes!)).toEqual(['NVDA', 'CBA.AX']);
    expect(Object.keys(own.actions!)).toEqual(['NVDA']);
  });

  it('leaves a holding out when its last rate is over a week old, and drops those days from a line', () => {
    const stale = { ...market(), indices: { USD: on([100, 100], ['2026-12-04', '2026-12-20']), AUD: null } };
    const own = inAustralianDollars([held({})], null, stale, null, rates)!;
    expect(own.leftOut).toEqual([{ symbol: 'NVDA', why: 'rate' }]);
    expect(own.market.indices.AUD).toEqual({ dates: ['2026-12-04'], closes: [165] });
    expect(own.valuedOn).toBeNull();
  });

  it('keeps a holding whose only dividends without a rate are ones it never counts: announced ahead, or before the first rate', () => {
    const dividends = [{ exDate: '2026-09-01', amount: 10 }, { exDate: '2026-12-02', amount: 10 }, { exDate: '2027-02-01', amount: 10 }];
    const actions = { NVDA: { currency: 'USD', splits: [], closes: {}, dividends } } as unknown as ActionsBySymbol;
    const own = inAustralianDollars([held({})], closes, market(), actions, rates)!;
    expect(own.leftOut).toEqual([]);
    expect(own.actions?.NVDA?.dividends).toEqual([{ exDate: '2026-12-02', amount: 15 }]);
  });

  it('leaves a holding out when a dividend it was paid has no rate', () => {
    const gap: DailyRates = { ...rates, dates: ['2026-11-04', '2026-12-04'], audPerUsd: [1.5, 1.65] };
    const actions = { NVDA: { currency: 'USD', splits: [], closes: {}, dividends: [{ exDate: '2026-11-20', amount: 10 }] } } as unknown as ActionsBySymbol;
    expect(inAustralianDollars([held({})], null, market(), actions, gap)!.leftOut).toEqual([{ symbol: 'NVDA', why: 'rate' }]);
  });

  it('keeps a holding with no purchase date whatever its old dividends: none is ever counted for it', () => {
    const actions = { NVDA: { currency: 'USD', splits: [], closes: {}, dividends: [{ exDate: '2026-08-12', amount: 10 }] } } as unknown as ActionsBySymbol;
    const own = inAustralianDollars([held({ purchaseDate: undefined })], closes, market(), actions, rates)!;
    expect(own.leftOut).toEqual([]);
    expect(own.holdings.map((holding) => holding.symbol)).toEqual(['NVDA']);
    expect(own.actions?.NVDA?.dividends).toEqual([]);
  });

  it('two lots of one share: the lot with a rate keeps its line and dividends when the other lot has none', () => {
    const actions = { NVDA: { currency: 'USD', splits: [], closes: {}, dividends: [{ exDate: '2026-12-02', amount: 10 }] } } as unknown as ActionsBySymbol;
    const own = inAustralianDollars([held({}), held({ purchaseDate: '2026-10-01' })], closes, market(), actions, rates)!;
    expect(own.leftOut).toEqual([{ symbol: 'NVDA', why: 'rate' }]);
    expect(own.holdings.map((holding) => holding.purchaseDate)).toEqual(['2026-11-04']);
    expect(own.closes?.NVDA?.closes).toEqual([150, 150, 150, 150, 165]);
    expect(own.actions?.NVDA?.dividends).toEqual([{ exDate: '2026-12-02', amount: 15 }]);
  });

  it('works the gain out again in Australian dollars, and leaves an unknown gain unknown', () => {
    const own = inAustralianDollars([held({ unrealisedPnl: 0, unrealisedPnlPercent: 0, brokerageFee: 10 }), held({ symbol: 'AAPL', unrealisedPnl: Number.NaN, unrealisedPnlPercent: Number.NaN })], null, market(), null, rates)!;
    // Worth A$1,650 against A$1,500 and a A$15 fee.
    expect(own.holdings[0]).toMatchObject({ unrealisedPnl: 135 });
    expect(own.holdings[0]!.unrealisedPnlPercent).toBeCloseTo((135 / 1515) * 100, 9);
    expect(own.holdings[1]!.unrealisedPnl).toBeNaN();
    expect(own.holdings[1]!.unrealisedPnlPercent).toBeNaN();
  });

  it('gives nothing when the daily rates were not read', () => {
    expect(inAustralianDollars([held({})], closes, market(), null, null)).toBeNull();
    expect(inAustralianDollars([held({})], closes, market(), null, { ...rates, dates: [], audPerUsd: [] })).toBeNull();
  });

  it('an undated purchase keeps its place, with its cost at the same rate as its value', () => {
    const own = inAustralianDollars([held({ purchaseDate: undefined })], closes, market(), null, rates)!;
    expect(own.holdings[0]).toMatchObject({ averagePrice: 165, currentPrice: 165 });
  });
});
