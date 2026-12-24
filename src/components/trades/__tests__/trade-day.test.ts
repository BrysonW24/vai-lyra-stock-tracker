/** What a trade's row says about its day: the day given, a day that may have been filled in, or that none was given. */
import { describe, expect, it } from 'vitest';
import { savedDay, savedDayWords } from '@/components/trades/trade-day';

// Noon UTC: the same calendar day from New York to Sydney, so these hold in whatever zone the tests run.
const account = (traded_on?: string | null) => ({ id: '7f0c', created_at: '2026-12-08T12:00:00Z', traded_on });
const device = (traded_on?: string) => ({ ...account(traded_on), id: 'local-1' });
const words = (trade: Parameters<typeof savedDay>[0]) => savedDayWords(trade, (day) => `<${day}>`);

describe('the day on a logged trade', () => {
  it('is the day the reader gave, on an account or on this device', () => {
    expect(words(account('2026-11-23'))).toBe('<2026-11-23>');
    expect(words(device('2026-11-23'))).toBe('<2026-11-23>');
  });

  it('is said not to be given when none is saved, never the day it was logged', () => {
    for (const trade of [account(null), account(), device()]) expect(words(trade)).toBe('day not given');
  });

  it('is only the logging day when an account\'s saved day is that day, since it may have been filled in', () => {
    expect(words(account('2026-12-08'))).toBe('logged <2026-12-08>');
    // This device never fills a day in, so the same day there is the reader's own.
    expect(words(device('2026-12-08'))).toBe('<2026-12-08>');
  });

  it('knows the database\'s own day, which is UTC\'s, whatever the day is here', () => {
    // 10pm UTC on 7 Dec is 9am on 8 Dec in Sydney.
    expect(savedDay({ id: '7f0c', created_at: '2026-12-07T22:00:00Z', traded_on: '2026-12-07' })).toEqual({ kind: 'logged', day: '2026-12-07' });
  });
});
