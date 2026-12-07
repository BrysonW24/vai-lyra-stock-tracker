import { describe, expect, it } from 'vitest';
import { briefingAgeLabel } from '../briefing';

describe('how old a briefing says it is', () => {
  // 8pm UTC on 6 Dec is already 7 Dec in Sydney.
  const now = Date.parse('2026-12-06T20:00:00Z');

  it('counts Sydney days, and says nothing for today', () => {
    expect(briefingAgeLabel('2026-12-07', now)).toBeNull();
    expect(briefingAgeLabel('2026-12-06', now)).toBe('from yesterday');
    expect(briefingAgeLabel('2026-10-24', now)).toBe('44 days old');
  });

  it('says nothing for a date it cannot read', () => {
    expect(briefingAgeLabel('soon', now)).toBeNull();
  });
});
