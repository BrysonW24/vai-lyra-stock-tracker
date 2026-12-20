import { describe, expect, it } from 'vitest';
import { DEFAULT_PRICE_RANGE, PRICE_HISTORY_DAYS, PRICE_RANGES, canDrawAnyRange, pointsWithin, rangeRead } from '@/lib/price-range';

// A close every calendar day from 1 Jan 2026 to 31 Dec 2026, oldest first.
const year = Array.from({ length: 365 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), value: 100 + i }));

describe('the price card ranges', () => {
  it('are 1W, 1M, 3M and 1Y, as the render draws them, with 1M chosen when the page opens', () => {
    expect(PRICE_RANGES.map((range) => range.label)).toEqual(['1W', '1M', '3M', '1Y']);
    expect(DEFAULT_PRICE_RANGE).toBe('1M');
    expect(PRICE_HISTORY_DAYS).toBe(366);
  });

  it('keeps the closes dated on or after the cut, counted in calendar days back from the newest close', () => {
    expect(pointsWithin(year, 7).map((point) => point.date)).toEqual(['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
    expect(pointsWithin(year, 30)[0]!.date).toBe('2026-12-01');
    expect(pointsWithin(year, 91)[0]!.date).toBe('2026-10-01');
    expect(pointsWithin(year, 366)).toHaveLength(365);
  });

  it('keeps the order and gives nothing for no closes', () => {
    const month = pointsWithin(year, 30);
    expect(month.at(-1)!.date).toBe('2026-12-31');
    expect(month.every((point, i) => i === 0 || point.date > month[i - 1]!.date)).toBe(true);
    expect(pointsWithin([], 30)).toEqual([]);
  });
});

describe('what a range can draw', () => {
  const read = { currency: 'USD', points: year };

  it('draws a range that the closes cover, a weekend or a holiday late, with no span named', () => {
    expect(rangeRead(read, 30)).toEqual({ kind: 'line', points: pointsWithin(year, 30) });
    // A year's read that starts a few days inside the year is still a year.
    expect(rangeRead({ ...read, points: year.slice(4) }, 366)).toMatchObject({ kind: 'line' });
    expect(rangeRead({ ...read, points: year.slice(4) }, 366)).not.toHaveProperty('since');
  });

  it('names the first close when the closes start more than a week after the range does', () => {
    const autumn = { ...read, points: year.filter((point) => point.date >= '2026-10-14') };
    expect(rangeRead(autumn, 91)).toMatchObject({ kind: 'line', since: '14 Oct' });
    expect(rangeRead(autumn, 366)).toMatchObject({ kind: 'line', since: '14 Oct' });
    // The month the autumn closes do cover is drawn as a month.
    expect(rangeRead(autumn, 30)).not.toHaveProperty('since');
  });

  it('says the year when the first close is in another year than the newest', () => {
    // Closes from 14 Oct 2026 to 1 Mar 2027: a year's range starts in Feb 2026, so the span is named with its year.
    const crossing = { ...read, points: [...year.filter((point) => point.date >= '2026-10-14'), { date: '2027-03-01', value: 500 }] };
    expect(rangeRead(crossing, 366)).toMatchObject({ kind: 'line', since: '14 Oct 2026' });
  });

  it('cannot draw under two closes in the range, or closes without a currency', () => {
    expect(rangeRead({ ...read, points: year.slice(0, 1) }, 30)).toEqual({ kind: 'too-few' });
    expect(rangeRead({ ...read, points: [...year.slice(0, 300), year.at(-1)!] }, 7)).toEqual({ kind: 'too-few' });
    expect(rangeRead({ ...read, currency: 'unknown' }, 30)).toEqual({ kind: 'too-few' });
    expect(canDrawAnyRange({ ...read, currency: '' })).toBe(false);
    expect(canDrawAnyRange({ ...read, points: [] })).toBe(false);
    expect(canDrawAnyRange(read)).toBe(true);
  });
});

