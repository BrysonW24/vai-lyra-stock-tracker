/** One name's size limit: the reader's own where they set one, else 20%, and the same answer wherever it is asked. */
import { describe, expect, it } from 'vitest';
import { buildTradePlan } from '@/lib/edge/trade-plan';
import { thresholdsForRisk } from '@/lib/portfolio-actions';
import { oneNameLimit } from '@/lib/size-limit';
import { askedTradeCheck, checkTrade, tradeCheckHref } from '@/lib/trade-check';
import type { PortfolioHolding } from '@/types/scanner';

describe('the limit', () => {
  it('is the reader\'s own number when they saved one', () => {
    expect(oneNameLimit(10)).toEqual({ pct: 10, own: true });
    // Saying 20 is still a choice.
    expect(oneNameLimit(20)).toEqual({ pct: 20, own: true });
  });

  it('is 20%, and not called theirs, when there is no usable number', () => {
    for (const none of [undefined, null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY, '10']) {
      expect(oneNameLimit(none)).toEqual({ pct: 20, own: false });
    }
  });
});

describe('every sum that holds a name to it', () => {
  const held = (symbol: string, marketValue: number) => ({ symbol, quantity: 1, averagePrice: 1, marketValue, currency: 'AUD' }) as PortfolioHolding;
  // A$150 more of a name that is A$0 of a A$850 book: 15%.
  const buyTo15 = (saved?: number) =>
    checkTrade({ side: 'buy', symbol: 'CBA.AX', shares: 1, price: 150, holdings: [held('BHP.AX', 850)], base: 'AUD', audPerUsd: 1.5, today: '2026-12-24', limitPct: oneNameLimit(saved).pct }).share!;
  const mostOf = (saved?: number) =>
    buildTradePlan({ symbol: 'CBA.AX', entryPrice: 1, accountSize: 1000, riskPercentPerTrade: 100, maxPositionPct: saved } as Parameters<typeof buildTradePlan>[0]).shares;

  it('agrees on the reader\'s 10%', () => {
    expect(thresholdsForRisk('growth', 10).maxPositionPct).toBe(10);
    expect(buyTo15(10)).toMatchObject({ overLimit: true });
    expect(mostOf(10)).toBe(100);
  });

  it('agrees on 20% when they set none', () => {
    expect(thresholdsForRisk('growth').maxPositionPct).toBe(20);
    expect(buyTo15()).toMatchObject({ overLimit: false });
    expect(mostOf()).toBe(200);
  });
});

describe('the address that opens the trade check', () => {
  it('names one ticker and a side, and is read back as the same trade', () => {
    for (const symbol of ['NVDA', 'CBA.AX', 'BRK-B']) {
      const [path, hash] = tradeCheckHref(symbol.toLowerCase()).split('#');
      expect(path).toBe('/portfolio');
      expect(askedTradeCheck(`#${hash}`)).toEqual({ side: 'buy', symbol });
    }
    expect(askedTradeCheck(tradeCheckHref('NVDA', 'sell').slice('/portfolio'.length))).toEqual({ side: 'sell', symbol: 'NVDA' });
  });

  it('is nothing for any other address', () => {
    for (const other of ['', '#add-holding', '#check-buy-', '#check-hold-NVDA', '#check-buy-<b>', '#check-buy-NVDA/x']) expect(askedTradeCheck(other)).toBeNull();
  });
});
