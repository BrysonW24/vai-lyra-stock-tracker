import { describe, expect, it } from 'vitest';
import { buildGrounding } from '../chat-context';
import { demoDashboardData } from '@/lib/demo-data';

describe('the grounding lists every scanned name, so a name outside the top eight is not "no data"', () => {
  it('names a scanned symbol that is not in the top signals', () => {
    const base = demoDashboardData.signals[0]!;
    const many = Array.from({ length: 12 }, (_, i) => ({ ...base, symbol: `S${i}`, score: 90 - i }));
    const text = buildGrounding({ ...demoDashboardData, signals: [...many, { ...base, symbol: 'NVDA', score: 10 }] }, new Date('2026-12-11T01:00:00Z'));
    expect(text).toMatch(/SCANNED SYMBOLS \(13\): .*NVDA/);
    expect(text).toContain('A name on this list IS on the scan');
  });
});
