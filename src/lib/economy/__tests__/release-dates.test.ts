import { describe, expect, it } from 'vitest';
import { dateWords, nextFigures, nextRbaDecision } from '../release-dates';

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

  it('gives a date only to the cash rate; every other tile has no official schedule held', () => {
    expect(nextFigures('cashRate', '2026-12-18')).toMatchObject({ agency: 'RBA', date: '9 Feb 2027' });
    expect(nextFigures('cpi', '2026-12-18')).toBeNull();
    expect(nextFigures('cashRate', undefined)).toBeNull();
  });
});
