import { describe, expect, it } from 'vitest';
import { buildGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import { RSI_BAND } from '@/lib/reading-words';

const NOW = new Date('2026-12-11T01:00:00Z');
const withRsi = (rsi: number) => ({ ...demoDashboardData, signals: demoDashboardData.signals.map((s, i) => (i === 0 ? { ...s, symbol: 'MSFT', score: 99, rsi } : s)) });

describe('the chat is told the band Lyra wants (row 569)', () => {
  it('states the RSI reset band from the shared constants', () => {
    const text = buildGrounding(demoDashboardData, NOW);
    expect(text).toContain(`SCORING BANDS: the score rewards an RSI between ${RSI_BAND.low} and ${RSI_BAND.high}`);
  });
  it('RSI 36.4 is printed with its decimal and said to be inside the 35-50 band', () => {
    const line = buildGrounding(withRsi(36.4), NOW).split('\n').find((l) => l.startsWith('- MSFT: score 99'));
    expect(line).toContain('RSI 36.4 (in the band 35-50)');
  });
  it('an RSI of 50.4 is outside, not rounded into the band', () => {
    const line = buildGrounding(withRsi(50.4), NOW).split('\n').find((l) => l.startsWith('- MSFT: score 99'));
    expect(line).toContain('RSI 50.4 (wants 35-50)');
  });
});
