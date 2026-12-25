import { describe, expect, it, vi } from 'vitest';
import { markPrice, markSessions, markSourceWords } from '@/lib/mark-price';

const dashboard = vi.hoisted(() => ({ signals: [{ symbol: 'NVDA', close: 180, sample: true }] as Array<{ symbol: string; close: number; sample?: boolean }> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => dashboard }));

import { getPaperAccountSummary, recordPaperFill } from '@/lib/trading/paper-account-store';
import { orderPriceFrom, orderPriceWords, rateSourceWords } from '@/lib/mark-price';

describe('markPrice', () => {
  it('is not a sample close, or a missing or bad one', () => {
    expect(markPrice({ close: 180, sample: true })).toBe(0);
    expect(markPrice(undefined)).toBe(0);
    expect(markPrice({ close: Number.NaN })).toBe(0);
    expect(markPrice({ close: 180 })).toBe(180);
  });
});

describe('paper marks', () => {
  it('do not mark an open position to a sample close', async () => {
    recordPaperFill({ symbol: 'NVDA', side: 'buy', quantity: 10, fillPrice: 100, simulatedFee: 0 });
    const [position] = (await getPaperAccountSummary()).positions;
    expect(position.currentPrice).toBe(100);
    expect(position.unrealisedPnl).toBe(0);
  });

  it('mark to a real close', async () => {
    dashboard.signals = [{ symbol: 'NVDA', close: 120 }];
    const [position] = (await getPaperAccountSummary()).positions;
    expect(position.currentPrice).toBe(120);
  });
});

describe('where a marked price is from', () => {
  const now = new Date('2026-12-25T10:00:00Z');
  const us = { market: 'US', open: false, day: '2026-12-24' };
  const asx = { market: 'ASX', open: false, day: '2026-12-25' };

  it('gives a practice order the source and day of its own name, a sample as a sample, and no day it does not have', () => {
    const row = (extra: object) => ({ symbol: 'NWRB', close: 20, priceDay: '2026-12-24', priceFinal: true, ...extra });
    const words = (...signals: object[]) => orderPriceWords(orderPriceFrom({ signals } as unknown as Parameters<typeof orderPriceFrom>[0], 'NWRB'), now);
    expect(words(row({}), row({ symbol: 'HLBN', priceDay: '2026-12-21' }))).toBe("Prices: Yahoo Finance, Thursday's close");
    expect(words(row({ sample: true }))).toBe('Price: sample figures');
    expect(words(row({ priceDay: null }))).not.toMatch(/Thursday|Dec/);
    expect(words()).toBe('The day of this price was not read');
  });

  it('names each rate with the day it is from', () => {
    expect(rateSourceWords([{ from: 'USD', session: '2026-12-24' }])).toEqual(['Exchange rate for USD: Yahoo Finance, 24 Dec']);
    expect(rateSourceWords(undefined)).toEqual([]);
  });

  it('names Yahoo Finance and the one close every name shares', () => {
    expect(markSourceWords([us], now)).toBe("Prices: Yahoo Finance, Thursday's close");
    expect(markSourceWords([{ ...us, open: true }, { ...asx, open: true }], now)).toBe('Prices: Yahoo Finance, session open');
  });
  it('names each exchange once where their closes differ', () => {
    expect(markSourceWords([us, asx], now)).toBe("Prices: Yahoo Finance, US Thursday's close, ASX Friday's close");
    expect(markSourceWords([us, { ...asx, open: true }], now)).toBe("Prices: Yahoo Finance, US Thursday's close, ASX session open");
  });
  it('gives both days when one exchange has prices from two days', () => {
    expect(markSourceWords([{ ...us, oldest: '2026-12-21' }], now)).toBe('Prices: Yahoo Finance, closes from Monday to Thursday');
    expect(markSourceWords([{ ...us, oldest: '2026-12-21' }, asx], now)).toBe("Prices: Yahoo Finance, US closes from Monday to Thursday, ASX Friday's close");
    expect(markSourceWords([{ ...us, open: true, oldest: '2026-12-21' }], now)).toBe("Prices: Yahoo Finance, session open, the oldest from Monday's close");
  });
  it('finds the older day when two marked names on one exchange were last priced on different days', () => {
    const row = (symbol: string, sessionDate: string) => ({ symbol, close: 100, sessionDate, priceFinal: true });
    const signals = [row('NVDA', '2026-12-24'), row('AMD', '2026-12-21'), row('MSFT', '2026-12-18')] as never;
    expect(markSessions({ signals, unavailable: false }, ['NVDA', 'AMD'])).toEqual([{ market: 'US', open: false, day: '2026-12-24', oldest: '2026-12-21' }]);
    expect(markSessions({ signals, unavailable: false }, ['NVDA'])).toEqual([{ market: 'US', open: false, day: '2026-12-24' }]);
  });
  it('names no day for an exchange where one marked name has none', () => {
    const signals = [{ symbol: 'NVDA', close: 100, sessionDate: '2026-12-24', priceFinal: true }, { symbol: 'AMD', close: 100 }, { symbol: 'BHP.AX', close: 40 }] as never;
    expect(markSessions({ signals, unavailable: false }, ['NVDA', 'AMD'])).toEqual([{ market: 'US', open: false, day: '2026-12-24', undated: true }]);
    expect(markSessions({ signals, unavailable: false }, ['BHP.AX'])).toEqual([{ market: 'ASX', open: false, day: '', undated: true }]);
    expect(markSourceWords([{ ...us, undated: true }], now)).toBe('Prices: Yahoo Finance, the day was not read for every price');
    expect(markSourceWords([us, { market: 'ASX', open: false, day: '', undated: true }], now)).toBe("Prices: Yahoo Finance, US Thursday's close, ASX the day was not read for every price");
  });
  it('names the older day while the exchange is open, and from a fortnight back', () => {
    const signals = [{ symbol: 'NVDA', close: 100, sessionDate: '2026-12-24', priceFinal: false }, { symbol: 'AMD', close: 100, sessionDate: '2026-12-11', priceFinal: true }] as never;
    expect(markSessions({ signals, unavailable: false }, ['NVDA', 'AMD'])).toEqual([{ market: 'US', open: true, day: '2026-12-24', oldest: '2026-12-11' }]);
  });
  it('says nothing when no price has a day', () => {
    expect(markSourceWords([], now)).toBeNull();
  });
});
