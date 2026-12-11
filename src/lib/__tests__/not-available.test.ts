import { describe, expect, it } from 'vitest';
import { known, measuredOr } from '@/lib/not-available';
import { formatNumber, formatSignedPercent } from '@/lib/format';

describe('null is not available, zero is zero (row 516, C6)', () => {
  it('a missing reading prints as a dash, a real zero prints as 0', () => {
    expect(formatNumber(known(null))).toBe('-');
    expect(formatSignedPercent(known(undefined))).toBe('-');
    expect(formatNumber(known(0))).toBe('0.0');
    expect(formatSignedPercent(known(0))).toBe('+0.0%');
  });
  it('a scoring formula gets its neutral stand-in only for a missing reading, never for a real zero', () => {
    expect(measuredOr(null, 50)).toBe(50);
    expect(measuredOr(Number.NaN, 50)).toBe(50);
    expect(measuredOr(0, 50)).toBe(0);
  });
});
