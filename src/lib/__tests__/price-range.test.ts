import { describe, expect, it } from 'vitest';
import { DEFAULT_PRICE_RANGE, PRICE_HISTORY_DAYS, PRICE_RANGES, pointsWithin } from '@/lib/price-range';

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
