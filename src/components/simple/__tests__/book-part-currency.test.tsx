/**
 * A book in two currencies where only some moves were read. The money moved is said in the total's currency:
 * US$10 must never print as A$10 because the only holding read is the American one.
 */
import { describe, expect, it } from 'vitest';
import { bookDayChange, bookPartMove } from '@/components/simple/SimpleBook';
import { demoDashboardData } from '@/lib/demo-data';
import { bookOf, fxFromAudUsd } from '@/lib/portfolio-totals';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

const held = (symbol: string, currency: string, marketValue: number, dayChangePct: number | null): PortfolioHolding =>
  ({ ...demoDashboardData.portfolio[0]!, id: symbol, symbol, currency, quantity: 1, currentPrice: marketValue, marketValue, scanned: false, dayChangePct });
/** One Australian dollar buys 50 US cents, so US$10 is A$20. */
const book = (holdings: PortfolioHolding[], over: Partial<DashboardData> = {}): DashboardData =>
  ({ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals: [], cashAvailable: 0, baseCurrency: 'AUD', fx: fxFromAudUsd(0.5, '24 Dec'), portfolio: holdings, ...over });

describe("the part of the book's move that was read", () => {
  const unread = held('CBA.AX', 'AUD', 500, null);
  const up10usd = held('NVDA', 'USD', 110, 10);

  it("is in the total's currency when the only holding read is in another one", () => {
    const part = bookPartMove(book([unread, up10usd]), [unread, up10usd], {}, 'AUD');
    expect(part?.money).toBeCloseTo(20);
    expect(part).toMatchObject({ read: 1, of: 2, unread: ['CBA.AX'] });
  });

  it("adds each holding's move in the total's currency", () => {
    const down5aud = held('BHP.AX', 'AUD', 95, -5);
    const holdings = [unread, up10usd, down5aud];
    expect(bookPartMove(book(holdings), holdings, {}, 'AUD')?.money).toBeCloseTo(15);
  });

  it('is unchanged for a book in one currency', () => {
    const holdings = [held('AMD', 'USD', 500, null), up10usd];
    expect(bookPartMove(book(holdings, { baseCurrency: 'USD' }), holdings, {}, 'USD')?.money).toBeCloseTo(10);
  });

  it('gives no figure when the holding read has no rate into the total, rather than another currency', () => {
    expect(bookPartMove(book([unread, up10usd], { fx: null }), [unread, up10usd], {}, 'AUD')).toBeNull();
    // A reader who saved no currency has nothing converted, in the total or here.
    expect(bookPartMove(book([unread, up10usd], { baseCurrency: null }), [unread, up10usd], {}, 'AUD')).toBeNull();
  });

  it('counts as read only the names whose money is in the figure', () => {
    const holdings = [unread, up10usd, held('BHP.AX', 'AUD', 105, 5)];
    const part = bookPartMove(book(holdings, { baseCurrency: null }), holdings, {}, 'AUD');
    expect(part?.money).toBeCloseTo(5);
    expect(part).toMatchObject({ read: 1, of: 3, unread: ['CBA.AX'] });
  });
});

describe("the whole book's move", () => {
  // A$1,000 of BHP.AX after a rise of A$10, and US$500 of NVDA after a rise of US$10.
  const holdings = [held('BHP.AX', 'AUD', 1000, (10 / 990) * 100), held('NVDA', 'USD', 500, (10 / 490) * 100)];
  const move = (over: Partial<DashboardData>) => {
    const data = book(holdings, over);
    const total = bookOf(data);
    return { currency: total.currency, ...bookDayChange(data, holdings, {}, total)! };
  };

  it('converts nothing on either day for a reader who saved no currency', () => {
    const { currency, money, pct } = move({ baseCurrency: null });
    expect(currency).toBe('AUD');
    expect(money).toBeCloseTo(10);
    expect(pct).toBeCloseTo((10 / 990) * 100);
  });

  it('converts both days for a reader who saved one', () => {
    expect(move({ baseCurrency: 'AUD' }).money).toBeCloseTo(30);
    expect(move({ baseCurrency: 'USD' }).money).toBeCloseTo(15);
  });
});
