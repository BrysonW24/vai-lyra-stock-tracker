/**
 * Home shows only the first sentence of a government backer's note, so the company's own page must
 * hold all of it: who, the whole note, and the date, for every name Home can list. A backer the
 * research names is under Evidence; one from an example row is in the Example card, never under Evidence.
 */
import { describe, expect, it } from 'vitest';
import { buildEmergenceShortlist } from '@/lib/small-cap-lifecycle';
import { buildSmallCapDetail } from '@/lib/small-caps-view';

describe('a government backer in full on /small-caps/[symbol]', () => {
  const backed = buildEmergenceShortlist({}, 24).filter((cap) => cap.backing.government);

  it('there are government-backed names to check', () => {
    expect(backed.length).toBeGreaterThan(0);
  });

  it('every name Home can list opens a page with each backer, its whole note and its date', () => {
    for (const cap of backed) {
      const detail = buildSmallCapDetail(cap.symbol, []);
      expect(detail, cap.symbol).not.toBeNull();
      for (const source of cap.backing.sources.filter((s) => s.kind === 'government' && s.detail.trim())) {
        const same = (entry: { name: string; second?: string }) => entry.name === source.name && entry.second === source.detail.trim();
        const line = (source.example ? detail!.examples : detail!.evidence).find(same);
        expect(line, `${cap.symbol}: ${source.name}`).toBeTruthy();
        expect((source.example ? detail!.evidence : detail!.examples).some(same), `${cap.symbol}: ${source.name}`).toBe(false);
        if (source.date) expect(line!.value, `${cap.symbol}: ${source.name}`).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/);
      }
    }
  });

  it('lists the backers after the one-line summary of all backing', () => {
    const named = (c: (typeof backed)[number]) => c.backing.sources.filter((s) => s.kind === 'government' && !s.example && s.detail.trim());
    const cap = backed.find((c) => named(c).length > 0)!;
    const names = buildSmallCapDetail(cap.symbol, [])!.evidence.map((entry) => entry.name);
    expect(names.indexOf('Disclosed backing')).toBeGreaterThanOrEqual(0);
    expect(names.indexOf('Disclosed backing')).toBeLessThan(names.findIndex((name) => named(cap).some((s) => s.name === name)));
  });
});
