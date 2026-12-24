import { describe, expect, it } from 'vitest';
import { known, measuredOr } from '@/lib/not-available';
import { formatNumber, formatPercent, formatSignedNumber, formatSignedPercent } from '@/lib/format';

describe('null is not available, zero is zero (row 516, C6)', () => {
  it('a missing reading prints as a dash, a real zero prints as 0', () => {
    expect(formatNumber(known(null))).toBe('-');
    expect(formatSignedPercent(known(undefined))).toBe('-');
    expect(formatNumber(known(0))).toBe('0.0');
    expect(formatSignedPercent(known(0))).toBe('+0.0%');
  });
  it('a fall that rounds to nothing prints with no minus, and one that does not keeps it', () => {
    expect([formatNumber(-0.04), formatPercent(-0.04), formatSignedNumber(-0.04), formatSignedPercent(-0.004, 2)]).toEqual(['0.0', '0.0%', '0.0', '0.00%']);
    expect([formatNumber(-0.06), formatPercent(-0.06), formatSignedNumber(-0.06), formatSignedPercent(-0.006, 2)]).toEqual(['-0.1', '-0.1%', '-0.1', '-0.01%']);
    expect([formatNumber(-10), formatSignedPercent(-1234.5)]).toEqual(['-10.0', '-1,234.5%']);
  });
  it('a scoring formula gets its neutral stand-in only for a missing reading, never for a real zero', () => {
    expect(measuredOr(null, 50)).toBe(50);
    expect(measuredOr(Number.NaN, 50)).toBe(50);
    expect(measuredOr(0, 50)).toBe(0);
  });
});
