/** Row 579: the 13F sentence (with its basis) sits in the ninth of ten domains and was cut at ten rows, so it never showed. */
import { describe, expect, it } from 'vitest';
import { inspectedSubsignals } from '@/components/models/lab/ResultsView';
import type { EWDomain } from '@/lib/emerging-winner/types';

const domain = (key: string, subsignals: EWDomain['subsignals']): EWDomain => ({ key, label: key, score: 50, coverage: 'full', reason: '', subsignals });
const numbers = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => ({ name: `${prefix}_${i}`, value: i + 1, score: 50 }));

describe('inspectedSubsignals', () => {
  const eight = Array.from({ length: 8 }, (_, i) => domain(`d${i}`, numbers(`d${i}`, 2))); // 16 rows before sponsorship
  const sponsorship = domain('sponsorship', [{ name: 'institutional_ownership_change_pct', value: 12.34, score: 70 }]);
  const tenth = domain('tenth', numbers('tenth', 2));

  it('keeps the institutional sentence inside the ten rows however many rows come before it', () => {
    const rows = inspectedSubsignals([...eight, sponsorship, tenth]);
    expect(rows).toHaveLength(10);
    expect(rows[0].text).toBe('Institutional ownership change: +12.3% among the managers Lyra tracks (their largest listed positions only)');
  });

  it('with no 13F row, the first ten rows are in domain order as before', () => {
    const rows = inspectedSubsignals([...eight, tenth]);
    expect(rows.map((r) => r.label).slice(0, 3)).toEqual(['d0 0', 'd0 1', 'd1 0']);
    expect(rows).toHaveLength(10);
  });

  it('an unavailable domain is still left out', () => {
    const rows = inspectedSubsignals([{ ...sponsorship, coverage: 'unavailable' }, tenth]);
    expect(rows.some((r) => r.text)).toBe(false);
  });
});
