/** The check before a trade: one currency for the sums, no figure it cannot stand behind, and the tax date from the day bought. */
import { describe, expect, it } from 'vitest';
import { checkTrade, type TradeCheckInput } from '@/lib/trade-check';
import type { PortfolioHolding } from '@/types/scanner';

const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 80, marketValue: 1000, currency: 'USD', purchaseDate: '2026-02-01', ...patch }) as PortfolioHolding;
const check = (patch: Partial<TradeCheckInput>) =>
  checkTrade({ side: 'buy', symbol: 'nvda', shares: 10, price: 100, holdings: [], base: 'AUD', audPerUsd: 1.5, today: '2026-12-22', limitPct: 20, ...patch });

describe('what it costs', () => {
  it('charges a US buy in Australian dollars, with both currency changes', () => {
    const { cost, amount, currency } = check({});
    expect([amount, currency]).toEqual([1000, 'USD']);
    // A$1,500: two $3 commissions, 0.5% each way to change money, 0.26% each way in the price.
    expect(cost!.amount).toBeCloseTo(6 + 15 + 7.8, 1);
    expect(cost!.pct).toBeCloseTo(1.92, 2);
  });

  it('changes no money for a share in the reader\'s own currency', () => {
    expect(check({ symbol: 'CBA.AX' }).cost!.amount).toBeCloseTo(6 + 5.2, 1);
  });

  it('gives no cost or share without a rate, rather than reading US dollars as Australian ones', () => {
    expect(check({ audPerUsd: null })).toMatchObject({ cost: null, share: null });
  });
});

describe('how big it makes one name', () => {
  const book = [held({}), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 4500 })];

  it('compares the name before and after, in one currency', () => {
    const { share } = check({ holdings: book });
    expect(share!.beforePct).toBeCloseTo(25);
    expect(share!.afterPct).toBeCloseTo(40);
    expect(share!.overLimit).toBe(true);
  });

  it('is over the limit it was given, not a fixed one', () => {
    expect(check({ holdings: book, limitPct: 40.1 }).share!.overLimit).toBe(false);
    expect(check({ holdings: book, limitPct: 39.9 }).share!.overLimit).toBe(true);
  });

  it('falls to nothing when all of it is sold, and never flags a sale as too big', () => {
    const { share } = check({ side: 'sell', holdings: book });
    expect(share!.afterPct).toBe(0);
    expect(check({ side: 'sell', shares: 1, holdings: book }).share!.overLimit).toBe(false);
  });

  it('says nothing when another holding has no price or an unchecked split', () => {
    for (const patch of [{ marketValue: Number.NaN }, { splitCheck: 'failed' as const }, { currency: 'GBP' }]) {
      expect(check({ holdings: [held({}), held({ symbol: 'AMD', ...patch })] }).share).toBeNull();
    }
  });
});

describe('selling', () => {
  const sell = (holdings: PortfolioHolding[], patch: Partial<TradeCheckInput> = {}) => check({ side: 'sell', holdings, ...patch }).sale!;

  it('counts the days to the 12-month date, and says when it is past', () => {
    expect(sell([held({})]).taxDate).toEqual({ day: '2027-02-01', daysLeft: 41, past: false });
    expect(sell([held({ purchaseDate: '2025-01-10' })]).taxDate).toEqual({ day: '2026-01-10', daysLeft: 0, past: true });
    expect(sell([held({ purchaseDate: undefined })]).taxDate).toBeNull();
  });

  it('works the gain on the shares sold only, with the fees paid and the cost to sell taken off', () => {
    // A$600 sold costs A$7.56 to sell (A$3 brokerage, A$3 currency, A$1.56 slip), US$5.04.
    const sale = sell([held({ brokerageFee: 50 })], { shares: 4 });
    expect(sale.gain).toBeCloseTo(4 * (100 - 85) - 5.04);
    expect(sale.afterCosts).toBe(true);
    expect(check({ side: 'sell', holdings: [held({})], shares: 4 }).cost!.amount).toBeCloseTo(7.56, 2);
    // With no exchange rate the cost is not known, so the figure says it is before costs.
    expect(sell([held({ brokerageFee: 50 })], { shares: 4, audPerUsd: null })).toMatchObject({ gain: 60, afterCosts: false });
    expect(sell([held({ averagePrice: 0 })]).gain).toBeNull();
  });

  it('takes off the cost of selling only the shares the gain counts, when more is typed than is held', () => {
    // 10 held, 100 typed. The gain is on 10: US$200, less A$14.40 to sell them (A$3 brokerage, A$7.50 currency, A$3.90 slip), US$9.60.
    const typed = check({ side: 'sell', holdings: [held({})], shares: 100 });
    expect(typed.sale).toMatchObject({ moreThanHeld: true, afterCosts: true });
    expect(typed.sale!.gain).toBeCloseTo(190.4);
    expect(typed.sale!.gain).toBe(sell([held({})], { shares: 10 }).gain);
    // The cost line is still for the sale as typed.
    expect(typed.cost!.amount).toBeCloseTo(129, 2);
  });

  it('notices a sale of more than is held, and lots bought on different days', () => {
    expect(sell([held({})], { shares: 11 }).moreThanHeld).toBe(true);
    expect(sell([held({ quantity: 0.1 }), held({ quantity: 0.2, purchaseDate: '2026-05-01' })], { shares: 0.3 })).toMatchObject({ moreThanHeld: false, severalLots: true });
  });

  it('is left out of a buy', () => {
    expect(check({}).sale).toBeNull();
  });
});
