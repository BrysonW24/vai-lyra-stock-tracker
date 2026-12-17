import { describe, expect, it } from 'vitest';
import { sydneyDay, sydneyDayTime } from '../lab-time';

// 20:00 UTC on 16 Dec is 7am on the 17th in Sydney (AEDT, UTC+11): two different days.
const INSTANT = '2026-12-16T20:00:00Z';

describe('dates on the models screen', () => {
  it('name the Sydney day whatever zone the server or browser is in', () => {
    expect(sydneyDay(INSTANT)).toBe('17 Dec 2026');
    expect(sydneyDayTime(INSTANT)).toContain('17 Dec 2026');
    expect(new Date(INSTANT).toISOString().slice(0, 10)).toBe('2026-12-16');
  });

  it('give back text that is not a date as stored', () => {
    expect(sydneyDay('not a date')).toBe('not a date');
    expect(sydneyDayTime('')).toBe('');
  });
});
