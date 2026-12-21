import { describe, expect, it } from 'vitest';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import { areaWords, nameLine, strengthWord } from '@/lib/emerging-winner/words';

describe('the Emerging Winner model in plain words', () => {
  it('names every area the sample run scores in everyday words, never the model label with a slash', () => {
    const keys = new Set(DEMO_QUEUE.queue.flatMap((r) => r.domains.map((d) => [d.key, d.label] as const)).map(([k, l]) => `${k}|${l}`));
    for (const pair of keys) {
      const [key, label] = pair.split('|') as [string, string];
      expect(areaWords(key, label)).not.toMatch(/\//);
    }
    expect(areaWords('capital', 'Capital / survivability')).toBe('Cash to last');
  });

  it('keeps the model label for an area it has no words for', () => {
    expect(areaWords('new_area', 'New area')).toBe('New area');
    expect(areaWords('new_area')).toBe('new area');
  });

  it('words strength as Strong from 70, Medium from 40, Weak below, and says when an area is not assessed', () => {
    expect([70, 69.9, 40, 39.9, 0].map(strengthWord)).toEqual(['Strong', 'Medium', 'Medium', 'Weak', 'Weak']);
    expect(strengthWord(null)).toBe('Not assessed');
    expect(strengthWord(Number.NaN)).toBe('Not assessed');
  });

  it('says the company when the scan list knows it, the model type otherwise, and nothing for an untyped name', () => {
    expect(nameLine('Space infrastructure', 'Example Co · Space')).toBe('Example Co · Space');
    expect(nameLine('Space infrastructure')).toBe('Space infrastructure');
    expect(nameLine('Unclassified (needs data)')).toBeUndefined();
  });
});
