import { describe, expect, it } from 'vitest';
import { briefingAgeLabel, briefingHasStopped } from '../briefing';

describe('how old a briefing says it is', () => {
  // 8pm UTC on 6 Dec is already 7 Dec in Sydney.
  const now = Date.parse('2026-12-06T20:00:00Z');

  it('counts Sydney days, and says nothing for today', () => {
    expect(briefingAgeLabel('2026-12-07', now)).toBeNull();
    expect(briefingAgeLabel('2026-12-06', now)).toBe('from yesterday');
    expect(briefingAgeLabel('2026-10-24', now)).toBe('44 days old');
  });

  it('calls it stopped only after more than a weekend and a day', () => {
    expect(briefingHasStopped('2026-12-03', now)).toBe(false);
    expect(briefingHasStopped('2026-12-02', now)).toBe(true);
  });

  it('says nothing for a date it cannot read', () => {
    expect(briefingAgeLabel('soon', now)).toBeNull();
  });
});
