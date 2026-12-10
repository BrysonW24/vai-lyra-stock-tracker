import { describe, expect, it } from 'vitest';
import { barDay } from '@/lib/ai/card-grounding';

describe('the day a stored bar falls on, in the reader zone (row 536, V6-006)', () => {
  it('converts an hourly bar instant instead of slicing the stored string', () => {
    // 22:00 UTC on 10 Dec is already 11 Dec in Sydney, still 10 Dec in New York.
    expect(barDay('2026-12-10T22:00:00Z', 'Australia/Sydney')).toBe('2026-12-11');
    expect(barDay('2026-12-10T22:00:00Z', 'America/New_York')).toBe('2026-12-10');
  });
  it('keeps a daily bar stamped at midnight UTC on its own session day, in any zone', () => {
    expect(barDay('2026-12-10T00:00:00Z', 'America/New_York')).toBe('2026-12-10');
    expect(barDay('2026-12-10T00:00:00+00:00', 'Pacific/Auckland')).toBe('2026-12-10');
    expect(barDay('2026-12-10', 'America/New_York')).toBe('2026-12-10');
  });
});
