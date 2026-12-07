import { describe, expect, it } from 'vitest';
import { QUALITY_MAX, qualityScore } from '@/lib/fundamentals';

describe('the stated Quality range is the real one', () => {
  it('tops out at the stated maximum and never goes below zero', () => {
    expect(qualityScore({ revenueGrowthYoY: 900, grossMargin: 100, freeCashFlow: 500, revenue: 100 })).toBe(QUALITY_MAX);
    expect(qualityScore({ revenueGrowthYoY: -900, grossMargin: 0, freeCashFlow: -500, revenue: 100 })).toBe(0);
    // A filing can tag gross profit above revenue; it does not carry the score past the top.
    expect(qualityScore({ revenueGrowthYoY: 900, grossMargin: 140, freeCashFlow: 500, revenue: 100 })).toBe(QUALITY_MAX);
  });
});
