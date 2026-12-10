import { describe, expect, it } from 'vitest';
import { buildConvergenceGrounding } from '@/lib/ai/chat-context';
import { buildSignalIntelligence } from '@/lib/signal-intelligence';

const DEC_10 = Date.parse('2026-12-10T00:00:00Z');

describe('a sample or old convergence is never quoted as a reading (row 541)', () => {
  it('quotes nothing when every signal behind a name is a sample', () => {
    expect(buildConvergenceGrounding({}, DEC_10)).toBe('');
  });

  it('marks a score whose newest signal is old, and tells the model what to say', () => {
    // Give every name a live momentum read, so the seeded catalysts behind it are the only old part.
    const names = buildSignalIntelligence({}, DEC_10).convergence.map((c) => c.entity);
    const live = Object.fromEntries(names.map((n) => [n, 70]));
    const text = buildConvergenceGrounding(live, DEC_10);
    const lines = text.split('\n').filter((l) => l.includes('conviction'));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).not.toMatch(/latest 2026-06-\d\d/);
    const nvda = lines.find((l) => l.startsWith('- NVDA'));
    expect(nvda).toContain('newest signal 10 June 2026');
    expect(nvda).toContain('OLDER than 45 days');
    expect(nvda).toContain('the last read I have is from 10 June 2026');
    expect(nvda).toContain('do not quote the score as current');
  });
});
