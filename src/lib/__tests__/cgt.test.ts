/**
 * CGT holding-period status - the badge math must mirror workers/stock_scanner/cgt_radar.py
 * (365-day threshold, 30-day approach window) or the portfolio UI and the notification
 * would disagree about the same date.
 */
import { describe, expect, it } from 'vitest';
import { CGT_APPROACH_WINDOW_DAYS, CGT_CHANGE_DAY, CGT_HOLDING_DAYS, CGT_SOURCE, anniversaryOf, cgtBadgeClass, cgtRuleLines, cgtStatusFor } from '../cgt';

describe('cgtStatusFor', () => {
  it('is eligible from the DAY AFTER the anniversary, not on it', () => {
    expect(cgtStatusFor('2025-07-17', '2026-07-17')?.state).toBe('approaching');
    expect(cgtStatusFor('2025-07-17', '2026-07-17')?.label).toBe('CGT date today');
    expect(cgtStatusFor('2025-07-17', '2026-07-18')?.state).toBe('eligible');
    expect(cgtStatusFor('2025-07-17', '2026-07-18')?.label).toBe('12mo+ held');
    expect(cgtStatusFor('2024-01-05', '2026-07-17')?.state).toBe('eligible');
  });

  it('a leap year does not make it a day early: the anniversary is the calendar date, not 365 days', () => {
    // Bought 2023-03-01; 365 days later is 2024-02-29 (leap year), but the anniversary is 2024-03-01.
    expect(cgtStatusFor('2023-03-01', '2024-02-29')?.state).toBe('approaching');
    expect(cgtStatusFor('2023-03-01', '2024-03-01')?.state).toBe('approaching');
    expect(cgtStatusFor('2023-03-01', '2024-03-02')?.state).toBe('eligible');
  });

  it('a 29 February purchase has its anniversary on 28 February', () => {
    expect(anniversaryOf('2024-02-29')).toBe('2025-02-28');
    expect(cgtStatusFor('2024-02-29', '2025-02-28')?.state).toBe('approaching');
    expect(cgtStatusFor('2024-02-29', '2025-03-01')?.state).toBe('eligible');
  });

  it('approaches inside the 30-day window with a countdown label', () => {
    const status = cgtStatusFor('2025-08-11', '2026-07-17');
    expect(status?.state).toBe('approaching');
    expect(status?.daysToAnniversary).toBe(25);
    expect(status?.label).toBe('CGT date in 25d');
  });

  it('is building outside the window', () => {
    const status = cgtStatusFor('2026-04-01', '2026-07-17');
    expect(status?.state).toBe('building');
    expect(status?.label).toMatch(/^held \d+d$/);
  });

  it('boundary: exactly 30 days out is approaching, 31 is building', () => {
    // held = 365-30 = 335 days -> purchased 335 days before today.
    expect(cgtStatusFor('2025-08-16', '2026-07-17')?.state).toBe('approaching');
    expect(cgtStatusFor('2025-08-17', '2026-07-17')?.state).toBe('building');
    expect(cgtStatusFor('2025-08-16', '2026-07-17')?.daysToAnniversary).toBe(30);
  });

  it('returns null for missing, malformed, or future purchase dates - never guessed', () => {
    expect(cgtStatusFor(null, '2026-07-17')).toBeNull();
    expect(cgtStatusFor(undefined, '2026-07-17')).toBeNull();
    expect(cgtStatusFor('not-a-date', '2026-07-17')).toBeNull();
    expect(cgtStatusFor('2026-08-01', '2026-07-17')).toBeNull();
    expect(cgtStatusFor('2025-07-17', '')).toBeNull(); // pre-hydration empty clock
  });

  it('constants mirror the Python radar', () => {
    expect(CGT_HOLDING_DAYS).toBe(365);
    expect(CGT_APPROACH_WINDOW_DAYS).toBe(30);
  });

  it('badge classes cover every state', () => {
    for (const state of ['eligible', 'approaching', 'building'] as const) {
      expect(cgtBadgeClass(state)).toMatch(/border-/);
      // Theme tokens only: a hard-coded dark fill stays dark on the light theme.
      expect(cgtBadgeClass(state)).not.toContain('[#');
    }
  });
});

/** The rule changes on 1 July 2027: the 50% discount covers only gain made before that day. */
describe('cgtRuleLines', () => {
  it('promises the discount only for gain made before the change, for shares bought before it', () => {
    for (const bought of ['2025-03-01', '2026-12-25', '2027-06-30']) {
      expect(cgtRuleLines(bought)).toEqual([
        'After 12 months, the 50% capital gains tax discount can apply to gain made before 1 July 2027.',
        'Gain made from 1 July 2027 gets no discount: the cost is adjusted for inflation instead.',
      ]);
    }
  });

  it('promises no discount at all for shares bought from the day of the change', () => {
    expect(CGT_CHANGE_DAY).toBe('2027-07-01');
    for (const bought of ['2027-07-01', '2027-07-01T09:00:00Z', '2030-01-15']) {
      const lines = cgtRuleLines(bought);
      expect(lines[0]).toBe('Shares bought from 1 July 2027 get no 50% capital gains tax discount.');
      expect(lines.join(' ')).not.toMatch(/can apply/);
    }
  });

  it('names where the rule was read, and that Lyra is not a tax adviser', () => {
    expect(CGT_SOURCE).toContain('Australian Taxation Office');
    expect(CGT_SOURCE).toContain('updated 18 Dec 2026');
    expect(CGT_SOURCE).toMatch(/Lyra is not a tax adviser\.$/);
  });
});
