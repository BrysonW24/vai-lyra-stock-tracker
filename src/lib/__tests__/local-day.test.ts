import { describe, expect, it } from 'vitest';
import { cgtStatusFor } from '@/lib/cgt';
import { daysUntil } from '@/lib/calendar';
import { dayInWords, dayLabel, localDayIso } from '@/lib/local-day';

// 9:00am on Tuesday 8 December 2026 in Sydney (AEDT, UTC+11) is 22:00 on the 7th in UTC.
const SYDNEY_MORNING = new Date('2026-12-07T22:00:00Z');

describe('the reader\'s day', () => {
  it('is the Sydney day by default and the saved zone when there is one', () => {
    expect(localDayIso(SYDNEY_MORNING)).toBe('2026-12-08');
    expect(localDayIso(SYDNEY_MORNING, null)).toBe('2026-12-08');
    expect(localDayIso(SYDNEY_MORNING, 'Not/AZone')).toBe('2026-12-08');
    expect(localDayIso(SYDNEY_MORNING, 'America/New_York')).toBe('2026-12-07');
    expect(localDayIso(SYDNEY_MORNING, 'UTC')).toBe('2026-12-07');
  });

  it('puts the RBA decision on 8 December at Today, not Tomorrow, at 9am Sydney', () => {
    const today = new Date(`${localDayIso(SYDNEY_MORNING)}T00:00:00Z`);
    expect(daysUntil('2026-12-08', today)).toBe(0);
    expect(daysUntil('2026-12-08', new Date(`${SYDNEY_MORNING.toISOString().slice(0, 10)}T00:00:00Z`))).toBe(1);
  });

  it('counts a 12-month hold from the reader\'s day', () => {
    // 1 January 2027, 9:00am in Sydney, is still 31 December in UTC. Bought 31 Dec 2025: the anniversary is 31 Dec 2026, so the Sydney reader is on the day AFTER it (held 12 months) while the UTC day is the anniversary itself.
    const morning = new Date('2026-12-31T22:00:00Z');
    expect(cgtStatusFor('2025-12-31', morning.toISOString().slice(0, 10))?.state).not.toBe('eligible');
    expect(cgtStatusFor('2025-12-31', localDayIso(morning))?.state).toBe('eligible');
  });
});

describe('dayInWords', () => {
  it('uses the shared calendar-day label and preserves invalid input', () => {
    expect(dayInWords('2026-12-10')).toBe('Thu 10 Dec');
    expect(dayInWords('2026-12-10')).toBe(dayLabel('2026-12-10'));
    expect(dayInWords('garbage')).toBe('garbage');
    expect(dayLabel('garbage')).toBe('garbage');
  });
});
