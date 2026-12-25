/** What would be kept after tax. Every expected figure is worked by hand, with its working beside it. */
import { describe, expect, it } from 'vitest';
import { AFTER_TAX_RULES, afterTax, type AfterTax, type AfterTaxInput } from '@/lib/true-return/after-tax';
import type { LocalHolding } from '@/lib/local-portfolio';
import type { LocalTradeLog } from '@/lib/local-trades';
import type { DailyRates } from '@/lib/market/aud-per-usd';
import { soldShares } from '@/lib/true-return/sold-shares';
import { parcelsOf, type Parcel, type Parcels } from '@/lib/true-return/true-return';
import type { PortfolioHolding } from '@/types/scanner';

const TODAY = '2026-12-26';
const parcel = (patch: Partial<Parcel>): Parcel => ({ symbol: 'BHP.AX', currency: 'AUD', sharesToday: 100, boughtOn: '2026-08-03', cost: 1000, soldOn: '2026-11-02', worth: 1000, ...patch });
const book = (...parcels: Parcel[]): Parcels => ({ parcels, leftOut: [] });
const work = (parcels: Parcels, patch: Partial<AfterTaxInput> = {}): AfterTax => {
  const answer = afterTax({ book: parcels, taxPct: 30, rates: null, today: TODAY, ...patch });
  if ('reason' in answer) throw new Error(answer.reason);
  // Sums on fractions of a fee can end a hair off, so each figure is taken to a millionth of a dollar.
  return JSON.parse(JSON.stringify(answer), (_key, value: unknown) => (typeof value === 'number' ? Math.round(value * 1e6) / 1e6 : value)) as AfterTax;
};

describe('twelve months', () => {
  // Paid 5,000 and 10 brokerage. Sold for 8,000 less 10. Gain 7,990 - 5,010 = 2,980. Tax rate 32%.
  const sale = (boughtOn: string) => work(book(parcel({ boughtOn, cost: 5010, soldOn: TODAY, worth: 7990 })), { taxPct: 32 }).sold!;

  it.each(['2025-12-27', '2025-12-26'])('bought %s and sold 26 Dec 2026: no discount', (boughtOn) => {
    // The day of purchase and the day of sale do not count, so a year to the day is still not 12 months.
    expect(sale(boughtOn)).toMatchObject({ shortGains: 2980, longGains: 0, discount: 0, taxable: 2980 });
    expect(sale(boughtOn).tax).toBeCloseTo(953.6, 6); // 2,980 x 32%
    expect(sale(boughtOn).keep).toBeCloseTo(7036.4, 6); // 7,990 - 953.60
  });

  it('bought a day earlier: half the gain is taxed', () => {
    expect(sale('2025-12-25')).toMatchObject({ shortGains: 0, longGains: 2980, discount: 1490, taxable: 1490 });
    expect(sale('2025-12-25').tax).toBeCloseTo(476.8, 6); // 1,490 x 32%
    expect(sale('2025-12-25').keep).toBeCloseTo(7513.2, 6);
  });

  it('shares still held are tested as if sold today', () => {
    const held = (boughtOn: string) => work(book(parcel({ boughtOn, cost: 1000, soldOn: null, worth: 1500 }))).held!;
    expect(held('2025-12-26')).toMatchObject({ paid: 1000, worth: 1500, tax: 150, keep: 1350 }); // 500 x 30%
    expect(held('2025-12-25')).toMatchObject({ tax: 75, keep: 1425 }); // 250 x 30%
  });
});

describe('losses', () => {
  const short = parcel({ cost: 2000, worth: 3000 }); // gain 1,000
  const long = parcel({ boughtOn: '2024-02-01', cost: 6000, worth: 10000 }); // gain 4,000
  const loss = parcel({ cost: 5000, worth: 3500 }); // loss 1,500

  it('come off before the discount, and off the gains with no discount first', () => {
    // Losses 1,500 + 700 = 2,200. Off the 1,000 first, leaving 1,200 to come off the 4,000: 2,800, halved to 1,400.
    // Off the 4,000 first it would be 1,800 halved to 900, plus the 1,000: 1,900, so more tax.
    // After the discount it would be 2,000 + 1,000 - 2,200 = 800, which the rule does not allow.
    const { sold } = work(book(short, long, loss), { earlierLosses: 700 });
    expect(sold).toMatchObject({ shortGains: 1000, longGains: 4000, losses: 1500, lossesUsed: 2200, lossesLeft: 0, discount: 1400, taxable: 1400, tax: 420 });
    expect(sold).toMatchObject({ paid: 13000, received: 16500, keep: 16080 });
  });

  it('larger than the gains leave no tax, and the rest carries on', () => {
    // 1,500 + 200 against 1,000: 700 left. It is never money back.
    expect(work(book(short, loss), { earlierLosses: 200 }).sold).toMatchObject({ lossesUsed: 1000, lossesLeft: 700, taxable: 0, tax: 0 });
  });

  it('already made this year come off shares sold today', () => {
    // 1,500 of losses against a gain of 2,000 held over a year: 500, halved, at 30%.
    const { held } = work(book(loss, parcel({ boughtOn: '2024-02-01', cost: 3000, soldOn: null, worth: 5000 })));
    expect(held).toMatchObject({ worth: 5000, tax: 75, keep: 4925 });
  });

  it('on shares held would take tax off the sales already made', () => {
    // Tax so far 1,000 x 30% = 300. With a loss of 400: 600 x 30% = 180. So 120 less.
    const { sold, held } = work(book(short, parcel({ cost: 1000, soldOn: null, worth: 600 })));
    expect(sold!.tax).toBe(300);
    expect(held).toMatchObject({ tax: -120, keep: 720, year: { tax: 180 } });
  });
});

describe('only this tax year', () => {
  it('counts sales from 1 July, and neither the sales nor the gaps of the year before', () => {
    const answer = work({
      parcels: [parcel({ boughtOn: '2026-05-01', soldOn: '2026-06-30', worth: 9000 }), parcel({ boughtOn: '2026-05-01', soldOn: '2026-07-01', worth: 1100 })],
      leftOut: [
        { symbol: 'OLD.AX', currency: 'AUD', soldOn: '2026-06-30', reason: 'cost' },
        { symbol: 'NEW.AX', currency: 'AUD', soldOn: '2026-07-01', reason: 'cost' },
        { symbol: 'KEPT.AX', currency: 'AUD', soldOn: null, reason: 'date' },
      ],
    });
    expect(answer).toMatchObject({ taxYear: '2026-27', sold: { received: 1100, taxable: 100, tax: 30 }, held: null });
    expect(answer.leftOut.map(({ symbol }) => symbol)).toEqual(['NEW.AX', 'KEPT.AX']);
  });

  it('gives no figure from 1 July 2027, when the rule changes', () => {
    const on = (today: string) => afterTax({ book: book(parcel({ boughtOn: '2024-02-01', soldOn: null, worth: 1200 })), taxPct: 30, rates: null, today });
    expect(on('2027-06-30')).toMatchObject({ held: { tax: 30 } }); // 200, halved, at 30%
    expect(on('2027-07-01')).toEqual({ reason: 'new-rule' });
  });
});

describe('a US share', () => {
  const rates: DailyRates = { dates: ['2025-03-07', '2026-11-02', '2026-12-24'], audPerUsd: [1.6, 1.5, 1.52], source: 'made up', readOn: TODAY };
  const us = (patch: Partial<Parcel>) => parcel({ symbol: 'NVDA', currency: 'USD', boughtOn: '2025-03-07', cost: 1000, ...patch });

  it("is counted at each day's own rate", () => {
    // Paid US$1,000 x 1.60 = A$1,600. Sold for US$1,100 x 1.50 = A$1,650. Gain A$50, not US$100. Halved, at 30%: 7.50.
    expect(work(book(us({ worth: 1100 })), { rates }).sold).toMatchObject({ paid: 1600, received: 1650, longGains: 50, tax: 7.5, keep: 1642.5 });
  });

  it('can be a gain in US dollars and a loss in Australian ones', () => {
    // US$1,050 x 1.50 = A$1,575 against A$1,600.
    expect(work(book(us({ worth: 1050 })), { rates }).sold).toMatchObject({ longGains: 0, losses: 25, tax: 0, lossesLeft: 25 });
  });

  it('bought at a weekend or held over a holiday uses the last rate before it', () => {
    // Bought Sunday 9 March at Friday's 1.60; worth US$1,200 at the 24 December rate, 1.52: 1,824 - 1,600 = 224.
    expect(work(book(us({ boughtOn: '2025-03-09', soldOn: null, worth: 1200 })), { rates }).held).toMatchObject({ paid: 1600, worth: 1824, year: { longGains: 224 } });
  });

  it('is left out by name with no rate for a day it needs, and so is another currency', () => {
    const mixed = book(us({ boughtOn: '2024-01-02' }), parcel({ symbol: 'VOD.L', currency: 'GBP', soldOn: null }), parcel({ worth: 1100 }));
    const answer = work(mixed, { rates });
    expect(answer.sold).toMatchObject({ received: 1100, tax: 30 });
    expect(answer.held).toBeNull();
    expect(answer.leftOut.map(({ symbol, reason }) => [symbol, reason])).toEqual([['NVDA', 'rate'], ['VOD.L', 'currency']]);
    expect(work(book(us({})), { rates: null })).toMatchObject({ sold: null, leftOut: [{ symbol: 'NVDA', reason: 'rate' }] });
  });
});

/** From the trade log itself, through the same steps the return card takes. */
describe('from the trade log', () => {
  const trade = (patch: Partial<LocalTradeLog> & Pick<LocalTradeLog, 'side' | 'quantity_delta' | 'fill_price' | 'traded_on' | 'holding_before' | 'holding_after'>, at: number): LocalTradeLog => ({
    id: `local-${at}`, symbol: 'BHP.AX', notional_value: 0, cash_delta: 0, status: 'applied', source: null, undone_at: null, created_at: `2026-12-01T03:0${at}:00.000Z`, ...patch,
  });
  const from = (logs: LocalTradeLog[], now: LocalHolding, marketValue: number, splits: Parameters<typeof soldShares>[2]) => {
    const held = { symbol: 'BHP.AX', currency: 'AUD', quantity: now.quantity, averagePrice: now.averageBuyPrice, purchaseDate: now.purchaseDate, marketValue } as PortfolioHolding;
    return work(parcelsOf([held], soldShares(logs, [now], splits, TODAY)));
  };

  it('part sold: the oldest shares go first, and each purchase keeps its own day', () => {
    const first: LocalHolding = { symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 10, purchaseDate: '2025-03-03', brokerageFee: 10 };
    const both: LocalHolding = { ...first, quantity: 200, averageBuyPrice: 15, brokerageFee: 20 };
    const left: LocalHolding = { ...both, quantity: 50, brokerageFee: 30 };
    const { sold, held, leftOut } = from([
      trade({ side: 'buy', quantity_delta: 100, fill_price: 10, fee: 10, traded_on: '2025-03-03', holding_before: null, holding_after: first }, 1),
      trade({ side: 'buy', quantity_delta: 100, fill_price: 20, fee: 10, traded_on: '2026-06-01', holding_before: first, holding_after: both }, 2),
      trade({ side: 'sell', quantity_delta: -150, fill_price: 30, fee: 15, traded_on: '2026-11-02', holding_before: both, holding_after: left }, 3),
    ], left, 1600, { 'BHP.AX': { splits: [], closes: {} } });
    expect(leftOut).toEqual([]);
    // 100 from March 2025: 3,000 - 10 fee = 2,990, less 1,010 paid = 1,980, held over a year: 990 taxed.
    // 50 from June 2026: 1,500 - 5 = 1,495, less 1,005 paid = 490, all taxed. 1,480 x 30% = 444.
    expect(sold).toMatchObject({ paid: 2015, received: 4485, longGains: 1980, shortGains: 490, taxable: 1480, tax: 444, keep: 4041 });
    // The other 50 from June: 1,600 - 1,005 = 595, under a year: 178.50.
    expect(held).toMatchObject({ paid: 1005, worth: 1600, tax: 178.5, keep: 1421.5 });
  });

  it('a split: the cost is shared out and the first day is kept', () => {
    const bought: LocalHolding = { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 100, purchaseDate: '2025-10-01', brokerageFee: 10 };
    const left: LocalHolding = { symbol: 'BHP.AX', quantity: 20, averageBuyPrice: 25, purchaseDate: '2025-10-01', brokerageFee: 20, countedOn: '2026-11-02' };
    const { sold, held, leftOut } = from([
      trade({ side: 'buy', quantity_delta: 10, fill_price: 100, fee: 10, traded_on: '2025-10-01', holding_before: null, holding_after: bought }, 1),
      trade({ side: 'sell', quantity_delta: -20, fill_price: 40, fee: 10, traded_on: '2026-11-02', holding_before: bought, holding_after: left, split_factor: 4, counted_on: '2026-11-02' }, 2),
    ], left, 840, { 'BHP.AX': { splits: [{ date: '2026-08-03', factor: 4, label: '4-for-1' }], closes: {} } });
    expect(leftOut).toEqual([]);
    // 10 shares for 1,010 became 40. Half of them cost 505 and sold for 800 - 10 = 790. Gain 285, from October 2025: 142.50 taxed.
    expect(sold).toMatchObject({ paid: 505, received: 790, longGains: 285, shortGains: 0, taxable: 142.5, tax: 42.75 });
    // The other half: 840 - 505 = 335, halved, at 30%.
    expect(held).toMatchObject({ paid: 505, worth: 840, tax: 50.25, keep: 789.75 });
  });
});

describe('what it is given', () => {
  const one = book(parcel({ worth: 1500 }));
  it.each([Number.NaN, -1, 101, Number.POSITIVE_INFINITY])('gives no figure for a tax rate of %s', (taxPct) => {
    expect(afterTax({ book: one, taxPct, rates: null, today: TODAY })).toEqual({ reason: 'tax-rate' });
  });

  it('takes a rate of nothing as a rate, and gives no figure for losses that are not one', () => {
    expect(work(one, { taxPct: 0 }).sold).toMatchObject({ taxable: 500, tax: 0, keep: 1500 });
    for (const earlierLosses of [-1, Number.NaN, Number.POSITIVE_INFINITY]) expect(afterTax({ book: one, taxPct: 30, earlierLosses, rates: null, today: TODAY })).toEqual({ reason: 'losses' });
  });

  it('has nothing to say for an empty book', () => {
    expect(work(book())).toEqual({ taxYear: '2026-27', sold: null, held: null, leftOut: [] });
  });
});

it('every rule names an official page', () => {
  for (const { url } of AFTER_TAX_RULES) expect(new URL(url).hostname).toMatch(/^www\.(ato|legislation)\.gov\.au$/);
});
