import { describe, expect, it } from 'vitest';
import { ABS_HELD_FROM, ABS_HELD_TO, ABS_RELEASE_DAYS, RBA_DECISION_DAYS, dateWords, nextAbsRelease, nextFigures, nextRbaDecision } from '../release-dates';

describe('next figures', () => {
  it('names the next RBA decision day from the held 2027 schedule', () => {
    expect(nextRbaDecision('2026-12-18')).toBe('2027-02-09');
    expect(nextRbaDecision('2027-02-09')).toBe('2027-02-09');
    expect(nextRbaDecision('2027-02-10')).toBe('2027-03-23');
    expect(nextRbaDecision('2027-12-14')).toBe('2027-12-14');
  });

  it('knows nothing before the schedule begins or after it runs out', () => {
    expect(nextRbaDecision('2026-12-01')).toBeNull();
    expect(nextRbaDecision('2027-12-15')).toBeNull();
  });

  it('writes dates in words', () => {
    expect(dateWords('2027-02-09')).toBe('9 Feb 2027');
  });

  it('gives the cash rate the RBA date and the ABS tiles the ABS date, and nothing to a tile with no schedule held', () => {
    expect(nextFigures('cashRate', '2026-12-18')).toMatchObject({ agency: 'RBA', date: '9 Feb 2027' });
    expect(nextFigures('cpi', '2026-12-18')).toMatchObject({ agency: 'ABS', date: '6 Jan 2027', url: 'https://www.abs.gov.au/release-calendar/future-releases' });
    expect(nextFigures('cpiTrimmed', '2027-01-07')?.date).toBe('27 Jan 2027');
    expect(nextFigures('unemployment', '2026-12-18')?.date).toBe('21 Jan 2027');
    expect(nextFigures('participation', '2026-12-18')?.date).toBe('21 Jan 2027');
    expect(nextFigures('wages', '2026-12-18')?.date).toBe('23 Feb 2027');
    for (const id of ['gdp', 'gdpPerCapita', 'savingRatio', 'productivity', 'hoursWorked']) expect(nextFigures(id, '2026-12-18')?.date, id).toBe('3 Mar 2027');
    expect(nextFigures('population', '2026-12-18')).toBeNull();
    expect(nextFigures('dollar', '2026-12-18')).toBeNull();
    expect(nextFigures('cashRate', undefined)).toBeNull();
  });

  it('shows no ABS date outside the days the calendar was read, and none once the list runs out', () => {
    expect(nextAbsRelease('cpi', '2026-12-17')).toBeNull();
    expect(nextAbsRelease('nationalAccounts', '2027-03-04')).toBeNull();
    expect(nextAbsRelease('cpi', '2027-06-01')).toBeNull();
    expect(nextAbsRelease('cpi', ABS_HELD_FROM)).toBe('2027-01-06');
  });

  it('keeps every held date inside its window and in order', () => {
    for (const days of Object.values(ABS_RELEASE_DAYS)) {
      expect([...days].sort()).toEqual([...days]);
      for (const day of days) expect(day >= ABS_HELD_FROM && day <= ABS_HELD_TO).toBe(true);
    }
  });

  // The hand-kept lists go red well before they run dry, so the quarterly re-check (LOOPS.md loop 6) is not forgotten.
  it('has weeks of dates left: re-read the calendars when this goes red', () => {
    const daysLeft = (iso: string) => (Date.parse(iso) - Date.now()) / 86_400_000;
    expect(daysLeft(ABS_HELD_TO), 'ABS release dates: re-read abs.gov.au/release-calendar/future-releases').toBeGreaterThan(21);
    expect(daysLeft(RBA_DECISION_DAYS[RBA_DECISION_DAYS.length - 1]!), 'RBA decision days: re-read the RBA board schedule').toBeGreaterThan(21);
  });
});
