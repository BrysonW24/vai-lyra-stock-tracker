import { describe, expect, it } from 'vitest';
import { DEFAULT_SCHEDULE, dueSlots, normaliseSchedule } from '../schedule';

// Absolute UTC instants and an explicit zone, so the machine's own zone never matters.
// Sydney is UTC+11 in December: 2026-12-08 (a Tuesday) 09:00 Sydney = 2026-12-07T22:00Z.
const at = (iso: string) => Date.parse(iso);
const sydney = DEFAULT_SCHEDULE;

describe('dueSlots', () => {
  it('is due from the chosen time, not before', () => {
    expect(dueSlots(sydney, at('2026-12-07T21:59:00Z'))).toEqual([]);
    expect(dueSlots(sydney, at('2026-12-07T22:00:00Z'))).toEqual([{ slot: 'morning', date: '2026-12-08' }]);
  });

  it('drops a slot more than three hours late', () => {
    expect(dueSlots(sydney, at('2026-12-08T01:00:00Z'))).toHaveLength(1);
    expect(dueSlots(sydney, at('2026-12-08T01:01:00Z'))).toEqual([]);
  });

  it('keeps to the chosen days in the person own zone', () => {
    // 09:00 Monday in Sydney is still Sunday in UTC; there is no US session to report.
    expect(dueSlots(sydney, at('2026-12-06T22:00:00Z'))).toEqual([]);
  });

  it('holds a time inside quiet hours until they end, even past midnight', () => {
    const late = normaliseSchedule({ morning: null, evening: '23:00', days: [1] });
    expect(dueSlots(late, at('2026-12-07T12:00:00Z'))).toEqual([]);
    // 07:00 Tuesday Sydney: Monday's evening slot goes now, under Monday's date.
    expect(dueSlots(late, at('2026-12-07T20:00:00Z'))).toEqual([{ slot: 'evening', date: '2026-12-07' }]);
  });

  it('reads the same instant differently in another zone', () => {
    const london = normaliseSchedule({ morning: '09:00', timezone: 'Europe/London' });
    expect(dueSlots(london, at('2026-12-08T09:30:00Z'))).toEqual([{ slot: 'morning', date: '2026-12-08' }]);
  });
});

describe('normaliseSchedule', () => {
  it('takes only half hours and real zones, and lets a slot be switched off', () => {
    expect(normaliseSchedule({ morning: '07:15', evening: null, timezone: 'Mars/Olympus', days: [9, 5, 5] })).toMatchObject({
      morning: '09:00',
      evening: null,
      timezone: 'Australia/Sydney',
      days: [5],
    });
  });
});

describe('quiet hours over a clock change', () => {
  // Sydney moves its clocks forward on 4 October 2026: 07:00 local is 21:00 UTC the day before, then 20:00 UTC.
  const early = normaliseSchedule({ morning: '07:00', evening: null, morningDays: [0, 1, 2, 3, 4, 5, 6], days: [0, 1, 2, 3, 4, 5, 6], timezone: 'Australia/Sydney' });
  it('holds until 07:00 local on both sides of the change', () => {
    expect(dueSlots(early, Date.parse('2026-10-02T20:59:00Z'))).toEqual([]);
    expect(dueSlots(early, Date.parse('2026-10-02T21:00:00Z'))).toEqual([{ slot: 'morning', date: '2026-10-03' }]);
    expect(dueSlots(early, Date.parse('2026-10-03T19:59:00Z'))).toEqual([]);
    expect(dueSlots(early, Date.parse('2026-10-03T20:00:00Z'))).toEqual([{ slot: 'morning', date: '2026-10-04' }]);
  });
});
