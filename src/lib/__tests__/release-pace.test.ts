import { describe, expect, it } from 'vitest';
import { updatesByWeek } from '@/lib/release-pace';

describe('updates a week', () => {
  it('counts each release in the week of its own date, Monday to Sunday, and shows an empty week as nought', () => {
    // 7 Dec 2026 is a Monday and 13 Dec its Sunday; nothing shipped in the week of 14 Dec.
    const dates = ['2026-12-25', '2026-12-21', '2026-12-13', '2026-12-07', '2026-12-07'];
    expect(updatesByWeek(dates.map((date) => ({ date })))).toEqual([
      { monday: '2026-12-07', updates: 3 },
      { monday: '2026-12-14', updates: 0 },
      { monday: '2026-12-21', updates: 2 },
    ]);
  });

  it('runs across New Year', () => {
    expect(updatesByWeek([{ date: '2027-01-04' }, { date: '2026-12-31' }])).toEqual([
      { monday: '2026-12-28', updates: 1 },
      { monday: '2027-01-04', updates: 1 },
    ]);
  });

  it('leaves out a date that is not a plain day, and has nothing for no dates', () => {
    expect(updatesByWeek([{ date: 'Dec 2026' }])).toEqual([]);
    expect(updatesByWeek([])).toEqual([]);
  });
});
