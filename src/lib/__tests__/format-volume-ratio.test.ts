import { describe, expect, it } from 'vitest';
import { formatSessionDay, formatVolumeRatio } from '@/lib/format';

describe('formatVolumeRatio', () => {
  it('prints one figure at one precision: the same reading never reads as 0.1x on one screen and 0.05x on another', () => {
    expect(formatVolumeRatio(0.05)).toBe('0.05x');
    expect(formatVolumeRatio(1)).toBe('1.00x');
    expect(formatVolumeRatio(1.234)).toBe('1.23x');
    expect(formatVolumeRatio(Number.NaN)).toBe('-');
  });
});

describe('formatSessionDay', () => {
  it('names an exchange session day as Wed 9 Dec, with no zone shift', () => {
    expect(formatSessionDay('2026-12-09')).toBe('Wed 9 Dec');
    expect(formatSessionDay('2026-12-11')).toBe('Fri 11 Dec');
    expect(formatSessionDay(null)).toBe('');
    expect(formatSessionDay('9 Dec')).toBe('');
  });
});
