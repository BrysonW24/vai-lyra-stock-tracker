import { describe, expect, it } from 'vitest';
import { priceWords } from '@/lib/ai/price-words';
import type { SignalRow } from '@/types/scanner';

const row = (over: Partial<SignalRow> = {}) =>
  ({ symbol: 'EXMP', close: 182.4, priceChange1d: 0.7, priceDay: '2026-12-23', priceFinal: true, ...over }) as SignalRow;
// Thu 24 Dec 2026, 10am in New York.
const NOW = new Date('2026-12-24T15:00:00Z');
const move = (over?: Partial<SignalRow>, now = NOW) => priceWords(row(over), now).move.text;

describe('the day beside a move', () => {
  it('is the short weekday, so the name beside it has room at 320', () => {
    expect(move()).toBe('+0.7% Wed');
    expect(move({ priceDay: '2026-12-22' })).toBe('+0.7% Tue');
  });

  it('is today while the session is open', () => {
    expect(move({ priceDay: '2026-12-24', priceFinal: false })).toBe('+0.7% today');
  });

  it('gives the date alone once the weekday could be read as this week', () => {
    expect(move({ priceDay: '2026-12-11' })).toBe('+0.7% 11 Dec');
  });

  it('says so when no day came with it', () => {
    expect(move({ priceDay: null, lastUpdated: null as unknown as string })).toBe('Day not known');
  });
});
