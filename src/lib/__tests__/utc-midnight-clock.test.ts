/** When the daily AI allowances come back (00:00 UTC), on the reader's own clock. Every case names its zone and a UTC instant. */
import { describe, expect, it } from 'vitest';
import { nextUtcMidnightClock, zonePlace } from '@/lib/timezone';

describe('nextUtcMidnightClock', () => {
  it('is 11am in Sydney in summer and 10am in winter', () => {
    expect(nextUtcMidnightClock(new Date('2026-12-15T05:00:00Z'), 'Australia/Sydney')).toBe('11am');
    expect(nextUtcMidnightClock(new Date('2026-07-15T05:00:00Z'), 'Australia/Sydney')).toBe('10am');
  });

  it('keeps the minutes where a zone is off the hour', () => {
    expect(nextUtcMidnightClock(new Date('2026-12-15T05:00:00Z'), 'Asia/Kolkata')).toBe('5:30am');
    expect(nextUtcMidnightClock(new Date('2026-12-15T05:00:00Z'), 'Australia/Adelaide')).toBe('10:30am');
  });

  it('is the coming midnight in UTC, even a minute before it', () => {
    expect(nextUtcMidnightClock(new Date('2026-12-15T23:59:00Z'), 'UTC')).toBe('12am');
    expect(nextUtcMidnightClock(new Date('2026-12-15T23:59:00Z'), 'America/New_York')).toBe('7pm');
  });
});

describe('zonePlace', () => {
  it('names the place in a zone, with spaces for underscores', () => {
    expect(zonePlace('Australia/Sydney')).toBe('Sydney');
    expect(zonePlace('America/New_York')).toBe('New York');
    expect(zonePlace('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
    expect(zonePlace('UTC')).toBe('UTC');
  });
});
