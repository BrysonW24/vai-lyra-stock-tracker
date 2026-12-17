/** Row 529 (second half): before 11am Sydney the UTC day is still yesterday; the app must use the reader's day. */
import { describe, expect, it } from 'vitest';
import { todayHere } from '@/lib/today-here';
import { compareIpoDates, effectiveIpoStatus } from '@/lib/ipos';

// 07:30 Thursday 10 December in Sydney (daylight time) is 20:30 Wednesday 9 December UTC.
const SYDNEY_0730 = new Date('2026-12-09T20:30:00Z');

describe('todayHere', () => {
  it('is the reader\'s day, not the UTC day', () => {
    expect(SYDNEY_0730.toISOString().slice(0, 10)).toBe('2026-12-09');
    expect(todayHere(SYDNEY_0730, 'Australia/Sydney')).toBe('2026-12-10');
    expect(todayHere(SYDNEY_0730, 'America/New_York')).toBe('2026-12-09');
  });
  it('on a server takes the saved zone: a New York reader gets the New York day', () => {
    expect(todayHere(SYDNEY_0730, 'America/New_York')).toBe('2026-12-09');
    expect(todayHere(SYDNEY_0730, 'Pacific/Auckland')).toBe('2026-12-10');
  });
  it('falls back to Sydney only when no zone, or no valid zone, is known', () => {
    expect(todayHere(SYDNEY_0730)).toBe('2026-12-10');
    expect(todayHere(SYDNEY_0730, null)).toBe('2026-12-10');
    expect(todayHere(SYDNEY_0730, 'Not/AZone')).toBe('2026-12-10');
  });
});

describe('a day-based decision at Sydney 07:30', () => {
  it('an IPO dated today is not already past', () => {
    expect(effectiveIpoStatus({ status: 'upcoming', ipoDate: '2026-12-09' }, SYDNEY_0730)).toBe('unconfirmed');
    expect(effectiveIpoStatus({ status: 'upcoming', ipoDate: '2026-12-10' }, SYDNEY_0730)).toBe('upcoming');
  });
  it('sorts today\'s IPO as not yet past', () => {
    const today = { ipoDate: '2026-12-10' };
    const yesterday = { ipoDate: '2026-12-09' };
    expect(compareIpoDates(today, yesterday, SYDNEY_0730)).toBeLessThan(0);
  });
});
