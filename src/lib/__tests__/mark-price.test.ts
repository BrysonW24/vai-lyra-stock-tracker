import { describe, expect, it, vi } from 'vitest';
import { heldPriceWords, markPrice, markSessions, markSourceWords } from '@/lib/mark-price';
import type { PortfolioHolding } from '@/types/scanner';

const dashboard = vi.hoisted(() => ({ signals: [{ symbol: 'NVDA', close: 180, sample: true }] as Array<{ symbol: string; close: number; sample?: boolean }> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => dashboard }));

import { getPaperAccountSummary, recordPaperFill } from '@/lib/trading/paper-account-store';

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

describe('where the prices under a total of holdings are from', () => {
  // 9pm on Christmas Day in Sydney, 5am in New York: the last US session was Thursday's.
  const now = new Date('2026-12-25T10:00:00Z');
  const held = (symbol: string, over: Partial<PortfolioHolding> = {}) => ({ symbol, marketValue: 100, ...over }) as PortfolioHolding;
  const words = (...holdings: PortfolioHolding[]) => heldPriceWords(holdings, now);

  it('names the source and the close, each exchange once', () => {
    const nvda = held('NVDA', { priceBarDay: '2026-12-24', priceFinal: true });
    expect(words(nvda, held('AMD', { priceBarDay: '2026-12-24', priceFinal: true }))).toBe("Share prices: Yahoo Finance, Thursday's close");
    expect(words(nvda, held('BHP.AX', { priceBarDay: '2026-12-23', priceFinal: true }))).toBe("Share prices: Yahoo Finance, ASX Wednesday's close, US Thursday's close");
  });
  it('names the other feed when it priced a holding, and no feed that did not', () => {
    const other = held('ABC.AX', { priceSessionDate: '2026-12-24', priceSource: 'EODHD · ASX' });
    expect(words(other)).toBe("Share prices: EODHD · ASX, Thursday's close");
    expect(words(other, held('BHP.AX', { priceBarDay: '2026-12-24', priceFinal: true }))).toBe("Share prices: Yahoo Finance and EODHD · ASX, Thursday's close");
  });
  it('dates a price known by its stamp alone, and never as a close while its session is open', () => {
    expect(words(held('NVDA', { priceAsOf: '2026-12-24T18:00:00Z' }))).toBe("Share prices: Yahoo Finance, Thursday's close");
    // A stamp from a Sunday is Friday's price: when Lyra read it is not a session.
    expect(heldPriceWords([held('NVDA', { priceAsOf: '2026-12-20T18:00:00Z' })], new Date('2026-12-20T20:00:00Z'))).toBe("Share prices: Yahoo Finance, Friday's close");
    // 12:00 in New York on Wednesday.
    expect(heldPriceWords([held('NVDA', { priceAsOf: '2026-12-23T17:00:00Z' })], new Date('2026-12-23T17:20:00Z'))).toBe('Share prices: Yahoo Finance, session open');
    expect(heldPriceWords([held('NVDA', { priceBarDay: '2026-12-23', priceFinal: false })], new Date('2026-12-23T17:20:00Z'))).toBe('Share prices: Yahoo Finance, session open');
  });
  it('says so when one price has no day, gives both ends of two days, and leaves out what has no price', () => {
    const nvda = held('NVDA', { priceBarDay: '2026-12-24', priceFinal: true });
    expect(words(nvda, held('AMD'))).toBe('Share prices: Yahoo Finance, the day was not read for every price');
    expect(words(nvda, held('AMD', { priceBarDay: '2026-12-21', priceFinal: true }))).toBe('Share prices: Yahoo Finance, closes from Monday to Thursday');
    expect(words(nvda, held('BHP.AX', { marketValue: Number.NaN }))).toBe("Share prices: Yahoo Finance, Thursday's close");
    expect(words(held('BHP.AX', { marketValue: Number.NaN }))).toBeNull();
    expect(words()).toBeNull();
  });
});
