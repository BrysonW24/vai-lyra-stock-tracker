/** Row 439 / V4-081: the radar column help uses plain phrases, not engine enum names or "scan-over-scan". */
import { describe, expect, it } from 'vitest';
import { columnHelp } from '@/components/SignalTable';

describe('radar column help', () => {
  it('leaks no enum names or hyphen-jargon, for every kind of read', () => {
    for (const kind of ['daily', 'scan', 'mixed'] as const) {
      const text = columnHelp(kind).map((c) => `${c.tip} ${c.what}`).join(' ');
      expect(text).not.toMatch(/bullish_|bearish_|-over-/);
    }
  });

  it('explains the MACD state in words', () => {
    const macd = columnHelp('daily').find((c) => c.term === 'MACD State')!;
    expect(macd.what).toContain('bullish and above its signal line');
  });
});
