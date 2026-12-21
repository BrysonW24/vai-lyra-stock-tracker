import { describe, expect, it } from 'vitest';
import { listedCount, ofListed, pricesOfListed, scoredOfListed } from '@/lib/scan-coverage';
import { listedNames } from '@/lib/updates/facts';

describe('the scored count and the listed count say what they count, from one source (row 627)', () => {
  it('the ticker page and the Updates page count the same listed names', () => {
    expect(listedCount()).toBe(listedNames().length);
    expect(listedCount()).toBeGreaterThan(9);
  });

  it('the ticker page says scored-of-listed, the Updates page says read-of-listed', () => {
    const listed = listedCount();
    expect(scoredOfListed(9, listed)).toBe(`Lyra scores 9 of the ${listed} names it lists.`);
    expect(ofListed(9, 62)).toBe('9 of the 62 names Lyra lists');
    expect(pricesOfListed(listed, listed)).toBe(`${listed} of ${listed} listed names read.`);
  });
});

import { leadWithScored } from '@/lib/use-universe-search';

describe('the type-ahead leads with the names Lyra scores (row 384)', () => {
  it('puts scored names first and keeps each group in its own order', () => {
    const rows = [
      { symbol: 'A', scored: false },
      { symbol: 'B', scored: true },
      { symbol: 'C', scored: false },
      { symbol: 'D', scored: true },
      { symbol: 'E' },
    ];
    expect(leadWithScored(rows).map((r) => r.symbol)).toEqual(['B', 'D', 'A', 'C', 'E']);
  });
});
