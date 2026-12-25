import { describe, expect, it } from 'vitest';
import { cgtStatusFor } from '@/lib/cgt';
import { daysUntil } from '@/lib/calendar';
import { dayInWords, dayLabel, lineEnds, lineSpanWords, localDayIso } from '@/lib/local-day';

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

describe("the two ends of a chart's line", () => {
  it.each([
    ['a week keeps the weekday', '2026-12-16', '2026-12-23', 'Wed 16 Dec', '16 Dec'],
    ['a week over New Year needs no year', '2026-12-30', '2027-01-06', 'Wed 30 Dec', '30 Dec'],
    ['a month is its date alone', '2026-11-24', '2026-12-23', '24 Nov', '24 Nov'],
    ['a line past six months has its year', '2026-02-09', '2026-12-23', '9 Feb 2026', 'Feb 2026'],
    ['so does one from another year', '2025-08-14', '2026-12-23', '14 Aug 2025', 'Aug 2025'],
    ['a month over New Year keeps its day when short', '2026-12-10', '2027-01-06', '10 Dec 2026', '10 Dec'],
  ])('%s', (_, from, to, words, short) => {
    expect(lineEnds(from, to)).toEqual({ from: words, short, to: to === '2027-01-06' ? '6 Jan' : '23 Dec' });
  });

  it.each([
    ['2026-06-16', '2026-06-23', 'Tue 16 Jun', '23 Jun', 'Tue 16 Jun to Tue 23 Jun'],
    ['2026-07-14', '2026-07-21', 'Tue 14 Jul', '21 Jul', 'Tue 14 Jul to Tue 21 Jul'],
    ['2026-09-15', '2026-09-22', 'Tue 15 Sep', '22 Sep', 'Tue 15 Sep to Tue 22 Sep'],
    ['2026-06-02', '2026-06-30', '2 Jun', '30 Jun', '2 Jun to Tue 30 Jun'],
  ])('spells a month one way from %s to %s', (from, to, first, last, words) => {
    expect(lineEnds(from, to)).toMatchObject({ from: first, to: last });
    expect(lineSpanWords(from, to)).toBe(words);
  });

  it('says a span with both its days', () => {
    expect(lineSpanWords('2026-11-24', '2026-12-23')).toBe('24 Nov to Wed 23 Dec');
    expect(lineSpanWords('2026-12-16', '2026-12-23')).toBe('Wed 16 Dec to Wed 23 Dec');
  });

  it.each([['2026-12-23', '2026-12-23'], ['2026-12-23', '2026-12-16'], ['', '2026-12-23'], ['2026-12-16', 'today'], ['2026-13-40', '2026-12-23']])('says nothing of %s to %s', (from, to) => {
    expect(lineEnds(from, to)).toBeNull();
    expect(lineSpanWords(from, to)).toBeNull();
  });
});
