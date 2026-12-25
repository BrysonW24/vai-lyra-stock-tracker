/** A book in both currencies against the S&P 500: both sides restated at each day's own rate. */
import { describe, expect, it } from 'vitest';
import { inAustralianDollars } from '@/lib/in-australian-dollars';
import { YOUR_LABELS, youCard } from '@/lib/portfolio-first-card';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { PortfolioHolding } from '@/types/scanner';

const DAYS = ['2026-11-04', '2026-11-20', '2026-12-02', '2026-12-03', '2026-12-04'];
const on = (closes: number[], dates = DAYS) => ({ dates, closes });
const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 100, marketValue: 1000, currency: 'USD', purchaseDate: '2026-11-04', ...patch }) as PortfolioHolding;
const flat = on([100, 100, 100, 100, 100]);
const cba = held({ symbol: 'CBA.AX', currency: 'AUD', averagePrice: 150, currentPrice: 150, marketValue: 1500 });
// The US dollar goes from A$1.50 to A$1.65: a tenth more.
const rates = on([1.5, 1.5, 1.5, 1.5, 1.65]);
const market = (over: object = {}) => ({ audPerUsd: 1.65, indices: { USD: flat, AUD: on([1, 2, 3, 4, 5]) }, rates, ...over });
const closes = { NVDA: flat, 'CBA.AX': on([150, 150, 150, 150, 150]) };

describe('a book in both currencies, in Australian dollars', () => {
  it('puts a move in the dollar in both lines alike: flat US prices gain what the dollar gained', () => {
    const own = inAustralianDollars([held({})], closes, market(), null)!;
    const month = youCard(own.holdings, own.market, own.closes, own.actions, '1M', YOUR_LABELS, 'AUD');
    expect([month.yours, month.indexKey?.value]).toEqual(['+10.0%', '+10.0%']);
    const bought = youCard(own.holdings, own.market, own.closes, own.actions, 'Bought', YOUR_LABELS, 'AUD');
    expect([bought.yours, bought.indexKey?.value]).toEqual(['+10.0%', '+10.0%']);
  });

  it('weighs both holdings in one money, and sets them against the S&P 500 and never the ASX 200', () => {
    const own = inAustralianDollars([held({}), cba], closes, market(), null)!;
    // Both were worth A$1,500; one gained a tenth.
    for (const span of ['1M', 'Bought'] as const) {
      const card = youCard(own.holdings, own.market, own.closes, own.actions, span, YOUR_LABELS, 'AUD');
      expect([card.yours, card.indexKey?.value], span).toEqual(['+5.0%', '+10.0%']);
      expect(card.chart?.own.at(-1), span).toBeCloseTo(5, 6);
      expect(card.facts.join(' '), span).not.toContain('Left out');
    }
  });

  it("counts a dividend at its own day's rate", () => {
    const paid = (symbol: string, currency: string, amount: number) => [symbol, { currency, splits: [], closes: {}, dividends: [{ exDate: '2026-12-02', amount }] }];
    const actions = Object.fromEntries([paid('NVDA', 'USD', 10), paid('CBA.AX', 'AUD', 0)]) as unknown as ActionsBySymbol;
    const own = inAustralianDollars([held({}), cba], closes, market({ funds: { USD: flat, AUD: null } }), actions)!;
    const card = youCard(own.holdings, own.market, own.closes, own.actions, 'Bought', YOUR_LABELS, 'AUD');
    // A$150 made on the dollar and US$100 paid when it was A$1.50, on A$3,000.
    expect(card.yours).toBe('+10.0%');
  });

  it('names what it cannot count: another currency, and a purchase before the rates start', () => {
    const london = held({ symbol: 'BP.L', currency: 'GBP' });
    const early = held({ symbol: 'AMD', purchaseDate: '2020-01-02' });
    const own = inAustralianDollars([held({}), london, early], { ...closes, AMD: flat, 'BP.L': flat }, market(), null)!;
    expect(youCard(own.holdings, own.market, own.closes, own.actions, '1M', YOUR_LABELS, 'AUD').facts.join(' ')).toContain('BP.L (no exchange rate)');
    expect(youCard(own.holdings, own.market, own.closes, own.actions, 'Bought', YOUR_LABELS, 'AUD').facts.join(' ')).toContain('AMD (bought before the index figures start');
  });

  it('gives nothing without the daily rates, and leaves what it was given alone', () => {
    expect(inAustralianDollars([held({})], closes, market({ rates: null }), null)).toBeNull();
    expect(inAustralianDollars([held({})], closes, { audPerUsd: 1.65, indices: { USD: flat, AUD: null } }, null)).toBeNull();
    const mine = held({ brokerageFee: 10 });
    expect(inAustralianDollars([mine], closes, market(), null)!.holdings[0]).toMatchObject({ currency: 'AUD', averagePrice: 150, brokerageFee: 15, marketValue: 1650 });
    expect(mine).toMatchObject({ currency: 'USD', averagePrice: 100, brokerageFee: 10 });
  });
});
