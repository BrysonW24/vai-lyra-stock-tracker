/** The reader's companies against the same money in an index fund, on the same days. Figures worked by hand. */
import { describe, expect, it } from 'vitest';
import type { IndexSeries } from '@/lib/portfolio-frame';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import { indexOrStocks } from '@/lib/true-return/index-or-stocks';
import type { Parcel, Parcels } from '@/lib/true-return/true-return';

const series = (rows: Array<[string, number]>): IndexSeries => ({ dates: rows.map(([day]) => day), closes: rows.map(([, close]) => close) });
const bought = (symbol: string, worth: number, patch: Partial<Parcel> = {}): Parcel => ({ symbol, currency: 'USD', sharesToday: 10, boughtOn: '2026-01-05', cost: 1000, soldOn: null, worth, ...patch });
const book = (...parcels: Parcel[]): Parcels => ({ parcels, leftOut: [] });
const said = (kind: 'company' | 'fund' | undefined, dividends: Array<{ exDate: string; amount: number }> = [], currency = 'USD') => ({ currency, dividends, splits: [], closes: {}, readAt: 'now', ...(kind ? { kind } : {}) });

const market = {
  indices: { USD: series([['2026-01-05', 100], ['2026-03-02', 110], ['2026-12-23', 150]]) },
  funds: { USD: series([['2026-01-05', 100], ['2026-03-02', 112], ['2026-12-23', 160]]) },
};
const actions: ActionsBySymbol = { NVDA: said('company', [{ exDate: '2026-02-02', amount: 1 }]), AMD: said('company'), SPY: said('fund'), GLD: said('fund'), ODD: said(undefined) };
const nvda = bought('NVDA', 1500);
const amdSold = bought('AMD', 1300, { soldOn: '2026-03-02' });
const ask = (mine: Parcels, more: Partial<Parameters<typeof indexOrStocks>[0]> = {}) => indexOrStocks({ book: mine, currency: 'USD', market, actions, audPerUsd: null, ...more });

describe('index fund or stocks', () => {
  it('sets the companies, held and sold, against the same money on the same days', () => {
    const { names, row } = ask(book(nvda, amdSold)).stocks;
    expect(names).toEqual(['AMD', 'NVDA']);
    // NVDA: 1000 is 1500, and paid 10. AMD: 1000 brought 1300. 810 on 2000.
    expect(row!.yoursPct).toBeCloseTo(40.5, 9);
    // In the fund: 1000 is 1600, and 1000 was 1120 on the day AMD was sold. 720 on 2000.
    expect(row!.indexPct).toBeCloseTo(36, 9);
    expect(row!.sold).toMatchObject({ cost: 1000, gain: 300 });
    expect(row!.withDividends).toBe(true);
  });

  it('keeps index funds, other funds and codes it does not know out of that figure', () => {
    const alone = ask(book(nvda, amdSold)).stocks;
    const all = ask(book(nvda, bought('SPY', 1600), bought('GLD', 9000), amdSold, bought('ODD', 1)));
    expect(all.stocks).toEqual(alone);
    expect(all.otherFunds).toEqual(['GLD']);
    expect(all.unknown).toEqual(['ODD']);
    // The fund itself, bought on that day, is level with itself.
    expect(all.indexFunds.names).toEqual(['SPY']);
    expect(all.indexFunds.row!.gapPts).toBeCloseTo(0, 9);
  });

  it('names what each figure leaves out with its own kind', () => {
    const mine: Parcels = { parcels: [nvda], leftOut: [{ symbol: 'AMD', currency: 'USD', soldOn: null, reason: 'date' }, { symbol: 'SPY', currency: 'USD', soldOn: null, reason: 'cost' }] };
    const { stocks, indexFunds } = ask(mine);
    expect(stocks.row!.leftOut.map(({ symbol }) => symbol)).toEqual(['AMD']);
    expect(indexFunds).toEqual({ names: ['SPY'], row: null });
  });

  it('counts no company when it could not be read which are companies', () => {
    const { stocks, indexFunds, unknown } = ask(book(nvda, bought('SPY', 1600)), { actions: null });
    expect(stocks).toEqual({ names: [], row: null });
    expect(unknown).toEqual(['NVDA']);
    // On the bare index, as no dividends were read.
    expect(indexFunds.row).toMatchObject({ withDividends: false, indices: ['S&P 500'] });
  });

  it('sets an ASX company against the ASX fund, in the reader\'s one currency, and gives nothing without a rate', () => {
    const both = { indices: {}, funds: { ...market.funds, AUD: series([['2026-01-05', 50], ['2026-12-23', 55]]) } };
    const mine = book(nvda, bought('BHP.AX', 1200, { currency: 'AUD' }));
    const known = { ...actions, NVDA: said('company'), 'BHP.AX': said('company', [], 'AUD') };
    const audPerUsd = series([['2026-01-05', 1.5], ['2026-12-23', 1.6]]);
    const { row } = ask(mine, { currency: 'AUD', market: both, actions: known, audPerUsd }).stocks;
    // Paid: 1500 + 1000. Worth: 2400 + 1200. In the funds: 1600 x 1.6 = 2560, and 1100.
    expect(row!.yoursPct).toBeCloseTo((1100 / 2500) * 100, 9);
    expect(row!.indexPct).toBeCloseTo((1160 / 2500) * 100, 9);
    expect(ask(mine, { currency: 'AUD', market: both, actions: known }).stocks).toEqual({ names: ['BHP.AX', 'NVDA'], row: null });
  });
});
