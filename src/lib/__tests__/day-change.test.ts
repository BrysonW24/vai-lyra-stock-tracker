import { describe, expect, it } from 'vitest';
import { dayChangeByCurrency } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

const holding = (symbol: string, quantity: number, currency?: string): PortfolioHolding => ({ symbol, quantity, currency }) as PortfolioHolding;

describe('the day change of a book', () => {
  it('keeps each currency apart and measures against the prior close', () => {
    const result = dayChangeByCurrency([holding('NVDA', 10), holding('AMD', 5, 'USD'), holding('BHP.AX', 100, 'AUD')], {
      NVDA: { price: 110, previousClose: 100 },
      AMD: { price: 90, previousClose: 100 },
      'BHP.AX': { price: 41, previousClose: 40 },
    });
    expect(result.leftOut).toEqual([]);
    expect(result.totals).toEqual([
      { currency: 'USD', change: 50, changePct: expect.closeTo(3.3333, 3), symbols: ['NVDA', 'AMD'] },
      { currency: 'AUD', change: 100, changePct: expect.closeTo(2.5, 6), symbols: ['BHP.AX'] },
    ]);
  });

  it('names a holding without a prior close or a price instead of counting it as unmoved', () => {
    const result = dayChangeByCurrency([holding('NVDA', 1), holding('NEW', 1), holding('GONE', 1)], {
      NVDA: { price: 110, previousClose: 100 },
      NEW: { price: 12, previousClose: null },
    });
    expect(result.totals.map((t) => t.symbols)).toEqual([['NVDA']]);
    expect(result.leftOut).toEqual(['NEW', 'GONE']);
  });

  it('gives no total when nothing is usable', () => {
    expect(dayChangeByCurrency([holding('NEW', 1)], {})).toEqual({ totals: [], leftOut: ['NEW'] });
  });
});
