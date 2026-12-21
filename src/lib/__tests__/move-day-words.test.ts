import { describe, expect, it } from 'vitest';
import { moveDayWords } from '@/lib/home-words';
import { dayChangeLine } from '@/lib/ticker-screen';
import type { SignalRow } from '@/types/scanner';

const row = (extra: Partial<SignalRow>): SignalRow => ({ symbol: 'NVDA', close: 141.22, priceChange1d: 2.5, lastUpdated: '2026-12-18T21:00:00Z', ...extra }) as SignalRow;

describe("the word after a day's move", () => {
  it('names the day of a session that has closed, so Friday is never today on a Monday', () => {
    expect(moveDayWords([row({ priceDay: '2026-12-18', priceFinal: true })])).toBe('on Friday');
    // With no bar day, the day comes from the stamp, on New York's calendar.
    expect(moveDayWords([row({})])).toBe('on Friday');
  });

  it('says today while a session is open', () => {
    expect(moveDayWords([row({ priceDay: '2026-12-21', priceFinal: false })])).toBe('today');
  });

  it('makes no claim about the day when no row carries one, and ignores sample rows', () => {
    expect(moveDayWords([])).toBe('last session');
    expect(moveDayWords([row({ sample: true, priceDay: '2026-12-18' })])).toBe('last session');
  });

  it('the ticker page puts that word after its move', () => {
    expect(dayChangeLine(row({ priceDay: '2026-12-18', priceFinal: true }), 'supabase').text).toBe('+$3.44 (+2.5%) on Friday');
    expect(dayChangeLine(row({ priceDay: '2026-12-21', priceFinal: false }), 'supabase').text).toBe('+$3.44 (+2.5%) today');
  });
});
