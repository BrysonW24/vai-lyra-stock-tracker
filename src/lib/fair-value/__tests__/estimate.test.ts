import { describe, expect, it } from 'vitest';
import type { AccountsHistory, YearFigures } from '@/lib/sec/history';
import { closeOn, discountedCash, fairValue, growthCases, percentile, type CompanyInput, type FairValue, type Line } from '@/lib/fair-value/estimate';

const TODAY = '2026-12-23';
const ENDS = ['2021-12-31', '2022-12-31', '2023-12-31', '2024-12-31', '2025-12-31'];
/** 100 shares, so a figure of 1,000 is 10 a share. */
const year = (periodEnd: string, over: Partial<YearFigures> = {}): YearFigures => ({
  periodEnd,
  sales: 1_000,
  grossProfit: 600,
  netIncome: 200,
  freeCash: 150,
  stockPay: 50,
  dilutedShares: 100,
  sharesFiled: `${Number(periodEnd.slice(0, 4)) + 1}-02-10`,
  ...over,
});
const accounts = (over: Partial<AccountsHistory> = {}, each: (i: number) => Partial<YearFigures> = () => ({})): AccountsHistory => ({
  years: ENDS.map((end, i) => year(end, each(i))),
  filed: '2026-02-10',
  form: '10-K',
  cash: 100,
  debt: 60,
  ...over,
});
/** Closes at the five year-ends, then today's. */
const prices = (closes: number[], now: number) => ({ dates: [...ENDS, TODAY], closes: [...closes, now] });
const company = (over: Partial<CompanyInput> = {}): CompanyInput => ({
  symbol: 'NWR',
  name: 'Northwind Robotics',
  cik: 1,
  industry: '7372',
  accounts: accounts(),
  prices: prices([20, 30, 40, 50, 60], 45),
  splits: [],
  ...over,
});
/** A made-up ticker, letters only as US ones are: PA, PB, PC. */
const ticker = (n: number) => `P${String.fromCharCode(64 + n)}`;
const peer = (n: number, price: number, over: Partial<CompanyInput> = {}) =>
  company({ symbol: ticker(n), name: `Peer ${n}`, cik: 100 + n, prices: { dates: [TODAY], closes: [price] }, ...over });
const shown = (value: FairValue) => {
  if (value.state !== 'shown') throw new Error(`no estimate: ${value.reason}`);
  return value;
};
const range = (line: Line) => {
  if (line.state !== 'range') throw new Error(`no range: ${line.reason}`);
  return line;
};

describe('its own past', () => {
  it('takes the second lowest to the second highest year-end, times this year per share', () => {
    const got = shown(fairValue(company(), [], TODAY));
    // Price to sales was 2, 3, 4, 5, 6 on sales of 10 a share.
    expect(got.ownPast.sales).toEqual({ state: 'range', low: 30, high: 50, place: 'inside' });
    expect(got.pastRatios.map((row) => row.sales)).toEqual([2, 3, 4, 5, 6]);
    expect(got).toMatchObject({ price: 45, priceDate: TODAY, periodEnd: '2025-12-31', filed: '2026-02-10' });
  });

  it('leaves a loss year out, and uses the second to the third of four', () => {
    const got = shown(fairValue(company({ accounts: accounts({}, (i) => (i === 0 ? { netIncome: -5 } : {})) }), [], TODAY));
    const { low, high } = range(got.ownPast.profit);
    expect([low, high]).toEqual([40, 50]);
  });

  it('shows nothing on a ratio with fewer than four usable year-ends', () => {
    const got = shown(fairValue(company({ accounts: accounts({}, (i) => (i < 2 ? { netIncome: -5 } : {})) }), [], TODAY));
    expect(got.ownPast.profit).toEqual({ state: 'none', reason: 'few_usable_years' });
    expect(got.ownPast.sales.state).toBe('range');
  });

  it('needs five annual reports for its own past, and four for its cash flow', () => {
    const last = (reports: number) => shown(fairValue(company({ accounts: accounts({ years: ENDS.slice(5 - reports).map((end) => year(end)) }) }), [], TODAY));
    expect(last(4).ownPast.sales).toEqual({ state: 'none', reason: 'little_history' });
    expect(last(4).cashFlow.state).toBe('range');
    expect(last(3).cashFlow).toEqual({ state: 'none', reason: 'little_history' });
  });
});

describe('splits', () => {
  it('gives the same ranges whether or not older years were restated for a split', () => {
    const before = shown(fairValue(company(), [], TODAY));
    // A 2-for-1 in June 2025: the 2025 report restates 2023 on; 2021 and 2022 stay as filed, on half the shares.
    const split = company({
      accounts: accounts({}, (i) => (i < 2 ? { dilutedShares: 50 } : { sharesFiled: '2026-02-10' })),
      splits: [{ date: '2025-06-10', factor: 2 }],
    });
    expect(shown(fairValue(split, [], TODAY)).ownPast).toEqual(before.ownPast);
  });

  it('puts the newest report on today’s shares when the split came after it', () => {
    const split = company({ accounts: accounts({}, () => ({ dilutedShares: 10 })), splits: [{ date: '2026-06-12', factor: 10 }] });
    expect(shown(fairValue(split, [], TODAY)).ownPast).toEqual(shown(fairValue(company(), [], TODAY)).ownPast);
  });

  it.each([1.323, 1.25, 1.2, 4 / 3])('gives no estimate when a spin-off sits in the price history as a split of %f', (factor) => {
    expect(fairValue(company({ splits: [{ date: '2025-02-24', factor }] }), [], TODAY)).toMatchObject({ state: 'none', reason: 'share_count' });
  });

  it.each([2, 10, 1.5, 2.5, 1 / 10])('reads a split of %f as a split', (factor) => {
    expect(fairValue(company({ splits: [{ date: '2025-02-24', factor }] }), [], TODAY).state).toBe('shown');
  });

  it('drops the years before a jump in the share count that no split explains', () => {
    const listed = company({ accounts: accounts({}, (i) => (i === 0 ? { dilutedShares: 40 } : {})) });
    const got = shown(fairValue(listed, [], TODAY));
    expect(got.pastRatios.map((row) => row.sales)).toEqual([null, 3, 4, 5, 6]);
  });
});

describe('similar companies', () => {
  const three = [peer(1, 20), peer(2, 40), peer(3, 60)];

  it('takes the middle half of the group and names the peers nearest by sales', () => {
    const got = shown(fairValue(company(), three, TODAY));
    // Price to sales 2, 4, 6: halfway from the lowest to the middle, and from the middle to the highest.
    expect(got.similar.sales).toEqual({ state: 'range', low: 30, high: 50, place: 'inside' });
    expect(got.peers.middle.sales).toEqual({ value: 4, peers: 3 });
    expect(got.peers.found).toBe(3);
    expect(got.peers.own).toMatchObject({ symbol: 'NWR', grossMargin: 60, salesGrowth: 0 });
  });

  it('names five at most, while the range uses all of them', () => {
    const many = [1, 2, 3, 4, 5, 6, 7].map((n) => peer(n, 40, { accounts: accounts({}, () => ({ sales: 1_000 * n })) }));
    const got = fairValue(company(), many, TODAY).peers;
    expect(got.named.map((row) => row.symbol)).toEqual(['PA', 'PB', 'PC', 'PD', 'PE']);
    expect(got.found).toBe(7);
    expect(got.middle.sales?.peers).toBe(7);
  });

  it('needs three usable peers on each ratio, and leaves a peer with a loss out of that ratio only', () => {
    const loser = peer(3, 60, { accounts: accounts({}, () => ({ netIncome: -1 })) });
    const got = shown(fairValue(company(), [three[0]!, three[1]!, loser], TODAY));
    expect(got.similar.sales.state).toBe('range');
    expect(got.similar.profit).toEqual({ state: 'none', reason: 'few_peers' });
  });

  it('counts two share classes of one company once, and never the company itself', () => {
    const got = fairValue(company(), [...three, peer(4, 50, { cik: 103 }), peer(5, 45, { cik: 1 })], TODAY);
    expect(got.peers.found).toBe(3);
  });

  it('never sets a US company beside a price in another currency, nor an Australian stock beside US ones', () => {
    expect(fairValue(company(), [...three, peer(4, 50, { symbol: 'RMD.AX' })], TODAY).peers.found).toBe(3);
    expect(fairValue(company({ symbol: 'RMD.AX' }), three, TODAY).peers).toMatchObject({ own: null, named: [], found: 0 });
  });

  it.each(['BF.B', 'BF-B'])('reads %s, a US share class, as a US stock and as a similar company', (symbol) => {
    expect(shown(fairValue(company({ symbol }), three, TODAY)).peers.found).toBe(3);
    expect(fairValue(company(), [...three, peer(4, 50, { symbol })], TODAY).peers.found).toBe(4);
  });

  it('ignores other industries, and has no peers without a recorded one', () => {
    expect(fairValue(company(), three.map((other) => ({ ...other, industry: '3674' })), TODAY).peers.found).toBe(0);
    const got = shown(fairValue(company({ industry: null }), three.map((other) => ({ ...other, industry: null })), TODAY));
    expect(got.similar.sales).toEqual({ state: 'none', reason: 'no_industry' });
    expect(shown(fairValue(company({ industry: '9995' }), three.map((other) => ({ ...other, industry: '9995' })), TODAY)).similar.sales).toEqual({ state: 'none', reason: 'no_industry' });
  });

  it('uses a peer’s year before when its newest ended over three months after this company’s', () => {
    const later = accounts({ years: [year('2025-09-30', { sales: 500 }), year('2026-09-30', { sales: 2_000 })] });
    const got = fairValue(company(), [...three.slice(1), peer(1, 20, { accounts: later })], TODAY);
    expect(got.peers.named.find((row) => row.symbol === 'PA')).toMatchObject({ periodEnd: '2025-09-30', sales: 500 });
  });
});

describe('its cash flow', () => {
  it('matches a sum worked out by hand', () => {
    // Free cash of 100 growing at the long-run rate throughout is 102.5 / (rate - 2.5%), whatever the ten years do.
    expect(discountedCash(100, 0.025, 0.08)).toBeCloseTo(102.5 / 0.055, 6);
    expect(discountedCash(100, 0.025, 0.11)).toBeCloseTo(102.5 / 0.085, 6);
    // Growth 10% fading by 0.8333 points a year to 2.5% in year ten, at 8%: worked out apart from this code, year by year.
    expect(discountedCash(100, 0.1, 0.08)).toBeCloseTo(2_554.597, 3);
  });

  it('starts from free cash less share pay, and adds cash and takes off debt', () => {
    const got = shown(fairValue(company(), [], TODAY));
    expect(got.cashFlowInputs).toMatchObject({ startingCash: 100, salesGrowth: 0, lowGrowth: 0, highGrowth: 0, cash: 100, debt: 60, shares: 100 });
    const { low, high } = range(got.cashFlow);
    expect(low).toBeCloseTo((discountedCash(100, 0, 0.11) + 40) / 100, 9);
    expect(high).toBeCloseTo((discountedCash(100, 0, 0.08) + 40) / 100, 9);
  });

  it('caps growth, halves it for the low case, and swaps the cases when sales shrink', () => {
    expect(growthCases(0.4)).toEqual({ low: 0.08, high: 0.15 });
    expect(growthCases(0.1)).toEqual({ low: 0.05, high: 0.1 });
    expect(growthCases(-0.04)).toEqual({ low: -0.04, high: -0.02 });
    expect(growthCases(-0.3)).toEqual({ low: -0.1, high: -0.05 });
  });

  it('gives no range when an input is not in the filing', () => {
    for (const missing of [accounts({ debt: null }), accounts({ cash: null }), accounts({}, (i) => (i === 3 ? { stockPay: null } : {}))]) {
      expect(shown(fairValue(company({ accounts: missing }), [], TODAY)).cashFlow).toEqual({ state: 'none', reason: 'not_in_filing' });
    }
  });

  it('gives no range when share pay takes all the free cash', () => {
    expect(shown(fairValue(company({ accounts: accounts({}, () => ({ stockPay: 160 })) }), [], TODAY)).cashFlow).toEqual({ state: 'none', reason: 'not_positive' });
  });
});

describe('rules that always hold', () => {
  const rates = [-0.4, -0.1, -0.03, 0, 0.02, 0.07, 0.15, 0.6];

  it('a higher discount rate never raises a value, and higher growth never lowers one', () => {
    for (const growth of [-0.1, 0, 0.05, 0.15]) {
      const values = [0.08, 0.09, 0.1, 0.11].map((discount) => discountedCash(100, growth, discount));
      expect(values).toEqual([...values].sort((a, b) => b - a));
    }
    const byGrowth = [-0.1, -0.05, 0, 0.05, 0.1, 0.15].map((growth) => discountedCash(100, growth, 0.09));
    expect(byGrowth).toEqual([...byGrowth].sort((a, b) => a - b));
  });

  it('low is under high in every cash-flow case, growing or shrinking', () => {
    for (const rate of rates) {
      const { low, high } = growthCases(rate);
      expect(low).toBeLessThanOrEqual(high);
      expect(discountedCash(100, low, 0.11)).toBeLessThan(discountedCash(100, high, 0.08));
    }
  });
});

describe('when there is no estimate', () => {
  it.each<[string, Partial<CompanyInput>]>([
    ['loss', { accounts: accounts({}, (i) => (i === 4 ? { netIncome: -1 } : {})) }],
    ['no_free_cash', { accounts: accounts({}, () => ({ freeCash: -10 })) }],
    ['financial', { industry: '6021' }],
    ['financial', { industry: '6798' }],
    ['financial', { symbol: 'BRK.B', industry: '6331' }],
    ['financial', { symbol: 'BRK-B', industry: '6331' }],
    ['foreign_report', { accounts: accounts({ form: '20-F' }) }],
    ['australian', { symbol: 'BHP.AX', cik: null, industry: null, accounts: null }],
    // ResMed is on the ASX and files US accounts: its price is in Australian dollars and its accounts are not.
    ['australian', { symbol: 'RMD.AX' }],
    ['not_us', { symbol: 'VOD.L' }],
    ['no_accounts', { accounts: null }],
    ['stale', { accounts: accounts({ years: [year('2024-12-31')] }) }],
    ['no_price', { prices: { dates: ['2026-11-01'], closes: [45] } }],
    ['share_count', { accounts: accounts({}, () => ({ dilutedShares: null, sharesFiled: null })) }],
  ])('says %s', (reason, over) => {
    expect(fairValue(company(over), [], TODAY)).toMatchObject({ state: 'none', reason });
  });

  it('still sets a company that lost money beside its peers', () => {
    const got = fairValue(company({ accounts: accounts({}, () => ({ netIncome: -1 })) }), [peer(1, 20), peer(2, 40), peer(3, 60)], TODAY);
    expect(got).toMatchObject({ state: 'none', reason: 'loss' });
    expect(got.peers.own?.priceTo).toMatchObject({ sales: 4.5, profit: null });
    expect(got.peers.named).toHaveLength(3);
  });

  it('hides a range five times off the price, or four times as wide as it is low', () => {
    expect(shown(fairValue(company({ prices: prices([20, 30, 40, 50, 60], 260) }), [], TODAY)).ownPast.sales).toEqual({ state: 'none', reason: 'not_believable' });
    expect(shown(fairValue(company({ prices: prices([20, 20, 40, 90, 90], 45) }), [], TODAY)).ownPast.sales).toEqual({ state: 'none', reason: 'not_believable' });
  });
});

describe('the headline count', () => {
  it('counts where the price sits against each range that shows', () => {
    const cheap = shown(fairValue(company({ prices: prices([20, 30, 40, 50, 60], 10) }), [], TODAY));
    // Below its own past on all three, and below its cash flow's 11.31 to 17.14.
    expect(cheap.count).toEqual({ below: 4, inside: 0, above: 0 });
    const lines = [...Object.values(cheap.ownPast), ...Object.values(cheap.similar), cheap.cashFlow];
    expect(cheap.count.below + cheap.count.inside + cheap.count.above).toBe(lines.filter((line) => line.state === 'range').length);
  });
});

describe('small parts', () => {
  it('reads the last close on or before a day, and none from over a week back', () => {
    const closes = { dates: ['2026-12-18', '2026-12-21'], closes: [10, 11] };
    expect(closeOn(closes, '2026-12-20')).toBe(10);
    expect(closeOn(closes, '2026-12-28')).toBe(11);
    expect(closeOn(closes, '2026-12-29')).toBeNull();
    expect(closeOn(closes, '2026-12-17')).toBeNull();
  });

  it('ranks between values as a spreadsheet does', () => {
    expect(percentile([6, 2, 4], 0.25)).toBe(3);
    expect(percentile([5, 1, 2, 3, 4], 0.75)).toBe(4);
  });
});
