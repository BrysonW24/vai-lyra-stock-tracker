import { describe, expect, it } from 'vitest';
import { ambiguousListings, type UniverseTicker } from '@/lib/universe';

const bhpUs: UniverseTicker = { symbol: 'BHP', name: 'BHP Group', exchange: 'NYSE', currency: 'USD' };
const bhpAx: UniverseTicker = { symbol: 'BHP.AX', name: 'BHP Group', exchange: 'ASX', currency: 'AUD' };
const cba: UniverseTicker = { symbol: 'CBA.AX', name: 'Commonwealth Bank of Australia', exchange: 'ASX', currency: 'AUD' };

describe('a bare symbol that is listed in two places is never picked silently (row 445)', () => {
  it('names both listings for "bhp"', () => {
    expect(ambiguousListings('bhp', [bhpUs, bhpAx, cba]).map((t) => t.symbol)).toEqual(['BHP', 'BHP.AX']);
  });
  it('is not ambiguous when typed with its exchange, or when only one listing matches', () => {
    expect(ambiguousListings('bhp.ax', [bhpUs, bhpAx])).toEqual([]);
    expect(ambiguousListings('cba', [cba])).toEqual([]);
    expect(ambiguousListings('', [bhpUs, bhpAx])).toEqual([]);
  });
});
