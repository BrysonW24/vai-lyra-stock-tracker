import { describe, expect, it } from 'vitest';
import { bookDividends, dayFigure, figureTiles, worthWhen, yearPaid, type BookFigures } from '@/lib/portfolio-figures';
import { convert, type FxRates } from '@/lib/portfolio-totals';
import type { HoldingActions } from '@/lib/market/corporate-actions';
import type { PortfolioHolding } from '@/types/scanner';

const NOW = new Date('2026-12-24T03:00:00Z');
const fx: FxRates = { asOf: '23 Dec', usdPer: { AUD: 0.5 } };

const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 110, marketValue: 1100, unrealisedPnl: 100, currency: 'USD', ...patch }) as PortfolioHolding;
const paid = (currency: string | null, dividends: Array<[string, number]>): HoldingActions =>
  ({ currency, dividends: dividends.map(([exDate, amount]) => ({ exDate, amount })), splits: [], readAt: '2026-12-24T00:00:00Z' }) as unknown as HoldingActions;
const moves = (by: Record<string, number | null>) => (holding: PortfolioHolding) => by[holding.symbol] ?? null;
const thursday = () => 'on Thursday';
const into = (to: string, rate: FxRates | null) => (amount: number, from: string) => convert(amount, from, to, rate);
const tiles = (patch: Partial<BookFigures>) => figureTiles({ worth: [{ currency: 'AUD', value: 86_400 }], days: [], dividends: undefined, ...patch });

describe('the day’s move under the total', () => {
  it('adds each holding’s move in the currency the total is printed in', () => {
    // CBA.AX: A$1,010 up 1% is A$10. NVDA: US$110 up 10% is US$10, A$20 at 0.5.
    const book = [held({ symbol: 'CBA.AX', currency: 'AUD', marketValue: 1010 }), held({ marketValue: 110 })];
    const day = dayFigure(book, moves({ 'CBA.AX': 1, NVDA: 10 }), 'AUD', 2, thursday);
    expect(day.money).toBeCloseTo(30, 6);
    // From A$1,200 to A$1,230.
    expect(day.pct).toBeCloseTo(2.5, 6);
    expect(day).toMatchObject({ currency: 'AUD', read: 2, of: 2, leftOut: [], when: 'on Thursday' });
  });

  it('keeps the total’s currency when only the other currency’s holding was read', () => {
    const book = [held({ symbol: 'CBA.AX', currency: 'AUD', marketValue: 1000 }), held({ marketValue: 110 })];
    const day = dayFigure(book, moves({ NVDA: 10 }), 'AUD', 2, thursday);
    // US$10 is A$20, never "A$10".
    expect(day.money).toBeCloseTo(20, 6);
    expect(day.leftOut).toEqual(['CBA.AX']);
  });

  it('gives no percent for a part, and says how many holdings it is for', () => {
    const day = dayFigure([held({}), held({ symbol: 'AMD' })], moves({ NVDA: 10 }), 'USD', null, thursday);
    expect(day).toMatchObject({ pct: null, read: 1, of: 2, leftOut: ['AMD'] });
  });

  it('leaves out a share whole when one of its lots cannot be read', () => {
    const lots = [held({}), held({ splitCheck: 'pending' }), held({ symbol: 'AMD', marketValue: 220 })];
    const day = dayFigure(lots, (holding) => (holding.splitCheck ? null : 10), 'USD', null, thursday);
    expect(day.money).toBeCloseTo(20, 6);
    expect(day.leftOut).toEqual(['NVDA']);
  });

  it('needs no exchange rate for a book in one currency, and names every holding when no move was read', () => {
    expect(dayFigure([held({})], moves({ NVDA: 10 }), 'USD', null, thursday).money).toBeCloseTo(100, 6);
    expect(dayFigure([held({})], moves({}), 'USD', null, thursday)).toMatchObject({ read: 0, of: 1, leftOut: ['NVDA'], pct: null });
  });
});

describe('a year of dividends on the shares held now', () => {
  const year = paid('AUD', [['2025-11-01', 9], ['2026-02-18', 2.25], ['2026-08-20', 2.5], ['2027-02-17', 2.6]]);

  it('counts the last 12 months only: not an older one, and not one still to come', () => {
    expect(yearPaid(held({ symbol: 'CBA.AX', quantity: 86 }), { 'CBA.AX': year }, NOW)).toEqual({ times: 2, amount: 4.75 * 86, currency: 'AUD' });
  });

  it('counts four quarters on the days the window holds five', () => {
    const quarters: Array<[string, number]> = [['2025-11-10', 1], ['2026-02-09', 1], ['2026-05-11', 1], ['2026-08-10', 1], ['2026-11-09', 1]];
    for (const day of ['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11']) {
      const year = yearPaid(held({ quantity: 10 }), { NVDA: paid('USD', quarters) }, new Date(`${day}T17:00:00Z`));
      expect(year, day).toEqual({ times: 4, amount: 40, currency: 'USD' });
    }
  });

  it('counts a yearly dividend once and a monthly one twelve times on its anniversary', () => {
    const yearly = paid('USD', [['2025-12-23', 3], ['2026-12-22', 3.2]]);
    expect(yearPaid(held({ quantity: 10 }), { NVDA: yearly }, NOW)).toEqual({ times: 1, amount: 32, currency: 'USD' });
    const months = Array.from({ length: 13 }, (_, at): [string, number] => [new Date(Date.UTC(2025, 11 + at, 23)).toISOString().slice(0, 10), 1]);
    expect(yearPaid(held({ quantity: 10 }), { NVDA: paid('USD', months) }, NOW)).toMatchObject({ times: 12, amount: 120 });
  });

  it('starts the year on Sydney’s day for an ASX share and New York’s for the rest', () => {
    // 24 Dec 2pm in Sydney is still 23 Dec in New York; a year back is 24 Dec there and 23 Dec here.
    const once = paid('AUD', [['2025-12-23', 1]]);
    expect(yearPaid(held({ symbol: 'CBA.AX' }), { 'CBA.AX': once }, NOW)).toMatchObject({ times: 0 });
    expect(yearPaid(held({}), { NVDA: once }, NOW)).toMatchObject({ times: 1 });
  });

  it('tells none paid, which is known, from not read, which is not', () => {
    const actions = { NVDA: paid('USD', []), AMD: null };
    expect(yearPaid(held({}), actions, NOW)).toEqual({ times: 0, amount: 0, currency: 'USD' });
    expect(yearPaid(held({ symbol: 'AMD' }), actions, NOW)).toBeNull();
  });

  it('gives no money for a share count in doubt or a currency it cannot name', () => {
    expect(yearPaid(held({ symbol: 'CBA.AX', splitCheck: 'failed' }), { 'CBA.AX': year }, NOW)).toMatchObject({ times: 2, amount: null });
    expect(yearPaid(held({ symbol: 'VOD.L' }), { 'VOD.L': paid('GBp', [['2026-06-04', 4.5]]) }, NOW)).toMatchObject({ times: 1, amount: null });
  });

  it('adds a book held in two currencies at the day’s rate', () => {
    const book = [held({ symbol: 'CBA.AX', quantity: 100, currency: 'AUD' }), held({ symbol: 'MSFT', quantity: 10 })];
    const actions = { 'CBA.AX': paid('AUD', [['2026-08-20', 2.5]]), MSFT: paid('USD', [['2026-11-19', 1]]) };
    // A$250, and US$10 at 0.5 is A$20.
    expect(bookDividends(book, actions, 'AUD', into('AUD', fx), NOW)).toEqual({ currency: 'AUD', money: 270, read: 2, of: 2, leftOut: [] });
    // With no rate the US share is left out and named, not added as if it were Australian dollars.
    expect(bookDividends(book, actions, 'AUD', into('AUD', null), NOW)).toEqual({ currency: 'AUD', money: 250, read: 1, of: 2, leftOut: ['MSFT'] });
  });

  it('names every holding when no dividends were read', () => {
    expect(bookDividends([held({})], { NVDA: null }, 'USD', into('USD', null), NOW)).toMatchObject({ read: 0, of: 1, leftOut: ['NVDA'] });
  });
});

describe('the tiles', () => {
  it('prints what it is worth, the day and a year of dividends in the drawing’s order', () => {
    const drawn = tiles({
      days: [{ currency: 'AUD', money: 600, pct: 0.7, read: 3, of: 3, leftOut: [], when: 'today' }],
      dividends: [{ currency: 'AUD', money: 1240, read: 3, of: 3, leftOut: [] }],
    });
    expect(drawn.tiles).toEqual([
      { label: 'Worth', figure: 'A$86,400' },
      { label: 'Today', figure: '+A$600', second: '+0.7%', tone: 'up' },
      { label: 'Dividends, 12 months', figure: 'A$1,240', second: 'on shares you hold now' },
    ]);
    expect(drawn.notes).toEqual([]);
  });

  it('says a part is a part, in the tile and in a sentence that names the rest', () => {
    const drawn = tiles({
      days: [{ currency: 'AUD', money: -40, pct: null, read: 2, of: 4, leftOut: ['BHP.AX', 'AMD'], when: 'last session' }],
      dividends: [{ currency: 'AUD', money: 90, read: 1, of: 5, leftOut: ['A', 'B', 'C', 'D'] }],
    });
    expect(drawn.tiles[1]).toEqual({ label: 'Last session', figure: '-A$40', second: '2 of 4 holdings', tone: 'down' });
    expect(drawn.notes).toEqual(["The day's move leaves out BHP.AX and AMD.", 'Dividends are on the shares you hold now, without 4 holdings.']);
  });

  it('never prints a nought for a figure that is not known', () => {
    const unpriced = tiles({ worth: [], dividends: undefined });
    expect(unpriced.tiles).toEqual([]);
    expect(unpriced.notes).toEqual(['No total until a price is read.']);
    const unread = tiles({ dividends: null });
    expect(unread.tiles.map((tile) => tile.label)).toEqual(['Worth']);
    expect(unread.notes).toEqual(['Latest move not known.', 'Dividends could not be read just now.']);
  });

  it('says none for a year with no dividends, and is reading until it is read', () => {
    expect(tiles({ dividends: [{ currency: 'AUD', money: 0, read: 1, of: 1, leftOut: [] }] }).tiles.at(-1)).toEqual({ label: 'Dividends, 12 months', figure: 'None' });
    expect(tiles({ dividends: 'reading' }).tiles.at(-1)).toEqual({ label: 'Dividends, 12 months', figure: 'Reading' });
  });

  it('gives a day with no change no colour and no sign', () => {
    const flat = tiles({ days: [{ currency: 'AUD', money: 0.2, pct: 0, read: 1, of: 1, leftOut: [], when: 'today' }] }).tiles[1]!;
    expect(flat).toMatchObject({ figure: 'A$0', second: '0.0%' });
    expect(flat.tone).toBeUndefined();
  });

  it('keeps two currencies apart when there is no rate between them', () => {
    const drawn = tiles({
      worth: [{ currency: 'AUD', value: 500 }, { currency: 'USD', value: 300 }],
      days: [{ currency: 'AUD', money: 5, pct: 1, read: 1, of: 1, leftOut: [], when: 'today' }, { currency: 'USD', money: -3, pct: -1, read: 1, of: 1, leftOut: [], when: 'on Wednesday' }],
    });
    expect(drawn.tiles.map((tile) => `${tile.label}: ${tile.figure}`)).toEqual(['Worth, AUD: A$500', 'Worth, USD: US$300', 'Today, AUD: +A$5', 'On Wednesday, USD: -US$3']);
  });

  it('names the holdings of a currency nothing was read for, and gives it no tile', () => {
    const none = { currency: 'USD', money: 0, read: 0, of: 1, leftOut: ['NVDA'] };
    const drawn = tiles({
      worth: [{ currency: 'AUD', value: 500 }, { currency: 'USD', value: 300 }],
      days: [{ currency: 'AUD', money: 5, pct: 1, read: 1, of: 1, leftOut: [], when: 'today' }, { ...none, pct: null, when: '' }],
      dividends: [{ currency: 'AUD', money: 20, read: 1, of: 1, leftOut: [] }, none],
    });
    expect(drawn.tiles.map((tile) => tile.label)).toEqual(['Worth, AUD', 'Worth, USD', 'Today, AUD', 'Dividends, 12 months, AUD']);
    expect(drawn.notes).toEqual(["The day's move leaves out NVDA.", 'Dividends are on the shares you hold now, without NVDA.']);
    // Nothing read at all is said as that, not as a list of every holding.
    const all = tiles({ days: [{ ...none, pct: null, when: '' }], dividends: [none] });
    expect(all.notes).toEqual(['Latest move not known.', 'Dividends could not be read just now.']);
  });

  it('says it is the share count, not the price, that is missing when that is so', () => {
    expect(tiles({ worth: [], countUnclear: true }).notes).toEqual(['No total until the share count is clear.']);
  });
});

describe('when the worth is from', () => {
  // Wed 23 Dec 2026, 11:00am in New York: the US session is open and Sydney's has closed.
  const OPEN = new Date('2026-12-23T16:00:00Z');
  const nvda = { symbol: 'NVDA', stamp: '2026-12-23T15:55:00Z', priceDay: '2026-12-23', priceFinal: false };
  const bhp = { symbol: 'BHP.AX', sessionDate: '2026-12-23' };

  it('is now only while every price is fresh and from a session still open', () => {
    expect(worthWhen([nvda], OPEN)).toBe('now');
    expect(worthWhen([nvda, bhp], OPEN)).toBe('Each at its latest price');
    // Read an hour ago: the session is still open, but that is not the price now.
    expect(worthWhen([{ ...nvda, stamp: '2026-12-23T15:00:00Z' }], OPEN)).toBe('Read at 10:00 New York');
    // A quote brings its own time.
    expect(worthWhen([{ symbol: 'NVDA', stamp: '2026-12-23T15:00:00Z' }], OPEN)).toBe('At 10:00 New York');
  });

  it("names the close every price shares, whenever Lyra read it", () => {
    const read = { stamp: '2026-12-26T01:00:00Z', priceDay: '2026-12-24', priceFinal: true };
    const saturday = new Date('2026-12-26T01:05:00Z');
    expect(worthWhen([{ symbol: 'NVDA', ...read }, { symbol: 'AMD', ...read }], saturday)).toBe('At the Thu 24 Dec close');
    expect(worthWhen([{ symbol: 'NVDA', ...read }, { symbol: 'AMD', ...read, priceDay: '2026-12-23' }], saturday)).toBe('Each at its latest price');
    expect(worthWhen([{ symbol: 'NVDA', ...read }, { symbol: 'BHP.AX', sessionDate: '2026-12-24' }], saturday)).toBe('At the Thu 24 Dec close');
    // New York and Sydney closed on different days: each says its own.
    expect(worthWhen([{ symbol: 'BHP.AX', sessionDate: '2026-12-24' }, { symbol: 'NVDA', ...read, priceDay: '2026-12-23' }], saturday)).toBe('At the US Wed 23 Dec and ASX Thu 24 Dec closes');
  });

  it('claims no day for prices that carry none', () => {
    expect(worthWhen([], OPEN)).toBeUndefined();
    expect(worthWhen([{ symbol: 'NVDA' }], OPEN)).toBeUndefined();
    expect(worthWhen([{ symbol: 'NVDA' }, nvda], OPEN)).toBe('Each at its latest price');
  });

  it('puts the day under the figure, and the word now only on a live one', () => {
    const at = (when?: string) => tiles({ worth: [{ currency: 'AUD', value: 500, when }] }).tiles[0];
    expect(at('At the Thu 24 Dec close')).toEqual({ label: 'Worth', figure: 'A$500', second: 'At the Thu 24 Dec close' });
    expect(at('now')).toEqual({ label: 'Worth now', figure: 'A$500' });
    expect(at()).toEqual({ label: 'Worth', figure: 'A$500' });
  });
});
