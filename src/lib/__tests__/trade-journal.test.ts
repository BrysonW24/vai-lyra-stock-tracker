import { describe, expect, it } from 'vitest';
import { outcomeAfter, readingStillApplies, type PriceSeries } from '@/lib/trade-journal';

const series: PriceSeries = { dates: ['2026-01-02', '2026-01-05', '2026-02-04', '2026-04-06'], closes: [90, 100, 110, 80] };
const today = new Date('2026-12-07T00:00:00Z');

describe('what the price did after a trade', () => {
  it('measures from the close on the trade day to the first close on or after the day', () => {
    const thirty = outcomeAfter(series, '2026-01-05T15:00:00Z', 30, today);
    const ninety = outcomeAfter(series, '2026-01-05T15:00:00Z', 90, today);
    expect(thirty.state === 'measured' && thirty.changePct.toFixed(1)).toBe('10.0');
    expect(ninety.state === 'measured' && ninety.changePct.toFixed(1)).toBe('-20.0');
  });

  it('says not yet before the day arrives, and no price when the history does not cover it', () => {
    expect(outcomeAfter(series, '2026-11-20T15:00:00Z', 30, today).state).toBe('not-yet');
    expect(outcomeAfter(series, '2025-01-05T15:00:00Z', 30, today).state).toBe('no-price');
    expect(outcomeAfter(null, '2026-01-05T15:00:00Z', 30, today).state).toBe('no-price');
  });

  it('only lets a reading taken within a day describe the trade', () => {
    expect(readingStillApplies('2026-12-06T02:00:00Z', today)).toBe(true);
    expect(readingStillApplies('2026-12-05T23:00:00Z', today)).toBe(false);
  });
});
