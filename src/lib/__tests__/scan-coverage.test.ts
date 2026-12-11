import { describe, expect, it } from 'vitest';
import { listedCount, pricesOfListed, scoredOfListed } from '@/lib/scan-coverage';
import { listedNames } from '@/lib/updates/facts';

describe('the scored count and the listed count say what they count, from one source (row 627)', () => {
  it('the ticker page and the Updates page count the same listed names', () => {
    expect(listedCount()).toBe(listedNames().length);
    expect(listedCount()).toBeGreaterThan(9);
  });

  it('the ticker page says scored-of-listed, the Updates page says read-of-listed', () => {
    const listed = listedCount();
    expect(scoredOfListed(9, listed)).toBe(`Lyra scores 9 of the ${listed} names it lists.`);
    expect(pricesOfListed(listed, listed)).toBe(`${listed} of ${listed} listed names read.`);
  });
});
