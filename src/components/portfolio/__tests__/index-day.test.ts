import { describe, expect, it } from 'vitest';
import { indexDay } from '@/components/portfolio/index-day';

/** Closes ending on Thursday 24 Dec 2026, a 0.3% rise on the day before. */
const series = (last: number, dates = ['2026-12-22', '2026-12-23', '2026-12-24']) => ({ dates, closes: [990, 1000, last] });
// Friday 25 Dec 2026, 3pm in Sydney: New York's Thursday session ended hours ago.
const FRIDAY = new Date('2026-12-25T04:00:00Z');
const SOURCE = 'S&P 500 daily closes: Yahoo Finance';

describe("the S&P 500's move beside what moved your portfolio", () => {
  it('says the rise or fall on its own day, with where the closes are from', () => {
    expect(indexDay(series(1003), 'on Thursday', FRIDAY)).toEqual({ line: 'The S&P 500 rose 0.3% on Thursday.', source: SOURCE });
    expect(indexDay(series(988), 'on Thursday', FRIDAY).line).toBe('The S&P 500 fell 1.2% on Thursday.');
    expect(indexDay(series(1000.2), 'on Thursday', FRIDAY).line).toBe('The S&P 500 was flat on Thursday.');
  });

  it('names each day when the holdings moved on another one, as an Australian book does', () => {
    expect(indexDay(series(1003), 'on Friday', FRIDAY).line).toBe("The S&P 500 rose 0.3% on Thursday; your holdings' moves are from Friday.");
    expect(indexDay(series(1003), 'today', FRIDAY).line).toBe("The S&P 500 rose 0.3% on Thursday; your holdings' moves are from today.");
    expect(indexDay(series(1003), 'last session', FRIDAY).line).toBe("The S&P 500 rose 0.3% on Thursday; your holdings' moves are from more than one day.");
  });

  it('gives an older day its date, so it never reads as the last one', () => {
    const later = new Date('2027-01-08T04:00:00Z');
    expect(indexDay(series(1003), 'on Thu 24 Dec', later).line).toBe('The S&P 500 rose 0.3% on Thu 24 Dec.');
  });

  it('calls a close dated today in New York, before 4pm there, the day so far', () => {
    // Thursday 24 Dec, 11am in New York.
    const trading = new Date('2026-12-24T16:00:00Z');
    expect(indexDay(series(1003), 'today', trading).line).toBe('The S&P 500 is up 0.3% so far today.');
    expect(indexDay(series(996), 'on Thursday', trading).line).toBe("The S&P 500 is down 0.4% so far today; your holdings' moves are from Thursday.");
    // 4:30pm in New York the same day: the session has ended.
    expect(indexDay(series(1003), 'on Thursday', new Date('2026-12-24T21:30:00Z')).line).toBe('The S&P 500 rose 0.3% on Thursday.');
  });

  it('says there is no index price, and never a 0, when it could not be read', () => {
    const none = { line: 'No index price for the S&P 500 just now.', source: null };
    expect(indexDay(null, 'on Thursday', FRIDAY)).toEqual(none);
    expect(indexDay(undefined, 'on Thursday', FRIDAY)).toEqual(none);
    expect(indexDay({ dates: ['2026-12-24'], closes: [1000] }, 'on Thursday', FRIDAY)).toEqual(none);
    expect(indexDay({ dates: ['2026-12-23', '2026-12-24'], closes: [0, 1000] }, 'on Thursday', FRIDAY)).toEqual(none);
  });
});
