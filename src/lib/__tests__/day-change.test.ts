import { describe, expect, it } from 'vitest';
import { dayChangeOf } from '@/lib/day-change';

describe('watchlist day change (row 587)', () => {
  it('takes the scan\'s change for a scanned name and the quote\'s for one the scan does not cover', () => {
    expect(dayChangeOf(true, 1.8, 9)).toBe(1.8);
    expect(dayChangeOf(false, 1.8, -2.4)).toBe(-2.4);
  });
  it('has no day change yet, not 0%, when there is nothing to take it from', () => {
    expect(dayChangeOf(true, undefined, 3)).toBeNull();
    expect(dayChangeOf(false, 1, null)).toBeNull();
    expect(dayChangeOf(false, 1, Number.NaN)).toBeNull();
  });
});
