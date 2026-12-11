import { describe, expect, it } from 'vitest';
import { localDayIso } from '@/lib/local-day';
import { validTimezone } from '@/lib/timezone';

describe('a GMT zone (row 540, V6-023)', () => {
  it('is a valid zone, like UTC; a bare region label and a non-zone still are not', () => {
    expect(validTimezone('GMT')).toBe('GMT');
    expect(validTimezone('UTC')).toBe('UTC');
    expect(validTimezone('Europe/London')).toBe('Europe/London');
    expect(validTimezone('Australia')).toBeNull();
    expect(validTimezone('gmt+2')).toBeNull();
    expect(validTimezone(undefined)).toBeNull();
  });

  it('decides the day in GMT, not in Sydney, for a reader whose zone is GMT', () => {
    // 23:30 GMT on 10 Dec is already 10:30 on 11 Dec in Sydney.
    const at = new Date('2026-12-10T23:30:00Z');
    expect(localDayIso(at, 'GMT')).toBe('2026-12-10');
    expect(localDayIso(at, null)).toBe('2026-12-11');
  });
});
