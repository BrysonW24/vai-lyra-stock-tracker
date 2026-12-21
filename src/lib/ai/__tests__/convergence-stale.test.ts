import { describe, expect, it } from 'vitest';
import { buildConvergenceGrounding, convergenceLine } from '@/lib/ai/chat-context';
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
    // Centrus's dated signal is from the written research. NVIDIA's was an example award, which no longer counts.
    const leu = lines.find((l) => l.startsWith('- LEU'));
    expect(leu).toContain('the last read I have is from 14 May 2026');
    expect(leu).toContain('older than 45 days');
    expect(leu).not.toMatch(/\d+\/100/);
    expect(text).not.toContain('10 June 2026');
    expect(text).not.toContain('53/100');
  });

  it('treats an unparseable or missing-day date as old, never as fresh', () => {
    const base = { entity: 'NVDA', name: 'NVIDIA', themeName: 'AGI Infrastructure', kinds: ['momentum'] as never, convergenceScore: 53 };
    const bad = convergenceLine({ ...base, latestDate: 'not-a-date' }, DEC_10);
    expect(bad).toContain('the date of the last read is not known');
    expect(bad).not.toMatch(/\d+\/100/);
    expect(convergenceLine({ ...base, latestDate: '2026-12-08' }, DEC_10)).toContain('conviction 53/100');
    expect(convergenceLine({ ...base, latestDate: '2026-10-27' }, DEC_10)).toContain('conviction 53/100');
    expect(convergenceLine({ ...base, latestDate: '2026-10-20' }, DEC_10)).not.toMatch(/\d+\/100/);
  });
});
