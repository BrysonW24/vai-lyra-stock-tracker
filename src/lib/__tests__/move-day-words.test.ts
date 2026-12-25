import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_NOT_KNOWN, dayOfMove, latestSession, moveDayWords, moveWithDay } from '@/lib/home-words';
import { dayChangeLine } from '@/lib/ticker-screen';
import type { SignalRow } from '@/types/scanner';

// A closed session goes by its weekday for a week and by its date after that, so these days are read soon after.
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-21T06:00:00Z'), toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

const row = (extra: Partial<SignalRow>): SignalRow => ({ symbol: 'NVDA', close: 141.22, priceChange1d: 2.5, lastUpdated: '2026-12-18T21:00:00Z', ...extra }) as SignalRow;

describe("the word after a day's move", () => {
  it('names the day of a session that has closed, so Friday is never today on a Monday', () => {
    expect(moveDayWords([row({ priceDay: '2026-12-18', priceFinal: true })])).toBe('on Friday');
    // With no bar day, the day comes from the stamp, on New York's calendar.
    expect(moveDayWords([row({})])).toBe('on Friday');
  });

  it('gives the date once the session is a week old, so an old Friday never reads as the last one', () => {
    const friday = row({ priceDay: '2026-12-18', priceFinal: true });
    // Thursday 24 December in Sydney, then the first minutes of Friday the 25th there (still Thursday in New York).
    expect(moveDayWords([friday], new Date('2026-12-24T12:59:00Z'))).toBe('on Friday');
    expect(moveDayWords([friday], new Date('2026-12-24T13:01:00Z'))).toBe('on Fri 18 Dec');
    expect(latestSession({ signals: [friday], unavailable: false }, new Date('2027-01-12T02:00:00Z'))).toEqual({ open: false, day: 'Fri 18 Dec' });
  });

  it('says today while a session is open', () => {
    expect(moveDayWords([row({ priceDay: '2026-12-21', priceFinal: false })])).toBe('today');
  });

  it('makes no claim about the day when no row carries one, and ignores sample rows', () => {
    expect(moveDayWords([])).toBe('last session');
    expect(moveDayWords([row({ sample: true, priceDay: '2026-12-18' })])).toBe('last session');
  });

  it('keeps a Sydney quote separate from a US scan and requires identical dates for a book', () => {
    const us = row({ priceDay: '2026-12-18', priceFinal: true });
    const asx = { symbol: 'BHP.AX', asOf: '2026-12-20T23:30:00Z' };
    expect(moveDayWords([asx])).toBe('on Monday');
    expect(moveDayWords([us, asx])).toBe('last session');
    expect(moveDayWords([us, { ...asx, sessionDate: '2026-12-11' }])).toBe('last session');
    expect(moveDayWords([us, { ...asx, sessionDate: '2026-12-18' }])).toBe('on Friday');
    expect(moveDayWords([us, { symbol: 'BHP.AX' }])).toBe('last session');
    expect(moveDayWords([{ ...asx, sessionDate: '2026-02-31' }])).toBe('last session');
  });

  it('the ticker page puts that word after its move', () => {
    expect(dayChangeLine(row({ priceDay: '2026-12-18', priceFinal: true }), 'supabase').text).toBe('+US$3.44 (+2.5%) on Friday');
    expect(dayChangeLine(row({ priceDay: '2026-12-21', priceFinal: false }), 'supabase').text).toBe('+US$3.44 (+2.5%) today');
  });
});

describe("one name's move and its day", () => {
  it('gives the day one move is from, and null when no day came with it', () => {
    expect(dayOfMove(row({ priceDay: '2026-12-18', priceFinal: true }))).toBe('on Friday');
    expect(dayOfMove(row({ priceDay: '2026-12-21', priceFinal: false }))).toBe('today');
    // No day, no time, or a day that is not a date: there is no day to name.
    expect(dayOfMove({ symbol: 'NVDA' })).toBeNull();
    expect(dayOfMove({ symbol: 'NVDA', lastUpdated: '' })).toBeNull();
    expect(dayOfMove({ symbol: 'NVDA', sessionDate: '2026-02-31' })).toBeNull();
    // A sample row is dated like any other where a page shows one.
    expect(dayOfMove(row({ sample: true, priceDay: '2026-12-18', priceFinal: true }))).toBe('on Friday');
  });

  it('prints the figure with its day, or that the day is not known and no figure', () => {
    expect(moveWithDay('+0.8%', 'on Friday')).toEqual({ text: '+0.8% on Friday', known: true });
    expect(moveWithDay('+0.8%', null)).toEqual({ text: DAY_NOT_KNOWN, known: false });
    expect(DAY_NOT_KNOWN).toBe('Day not known');
  });
});

