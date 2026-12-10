import { describe, expect, it } from 'vitest';
import { bySizeChoice, sizeOf, tierFor, toUsdM, type CompanySize } from '@/lib/company-size';

describe('company size', () => {
  it('puts a cap in the band the reader ticked at setup', () => {
    expect(tierFor(250)).toBe('micro');
    expect(tierFor(300)).toBe('small');
    expect(tierFor(5_000)).toBe('mid');
    expect(tierFor(100_000)).toBe('large');
    expect(tierFor(4_500_000)).toBe('mega');
  });

  it('turns a listing-currency cap into US dollars, and claims no size without a rate or a cap', () => {
    expect(toUsdM(250_000, 'AUD', { AUD: 0.65 })).toBe(162_500);
    expect(sizeOf(250_000, 'AUD', { AUD: 0.65 })?.tier).toBe('large'); // CBA-sized: not mega once converted
    expect(sizeOf(250_000, 'AUD', {})).toBeNull();
    expect(sizeOf(null, 'USD', {})).toBeNull();
    expect(sizeOf(0, 'USD', {})).toBeNull();
  });

  it('orders chosen sizes first, then the rest, then names with no known size, keeping the incoming order inside each', () => {
    const sizes = new Map<string, CompanySize>([
      ['NVDA', { tier: 'mega', marketCapUsdM: 4_500_000 }],
      ['SMCI', { tier: 'mid', marketCapUsdM: 9_000 }],
      ['IONQ', { tier: 'small', marketCapUsdM: 1_500 }],
      ['RGTI', { tier: 'small', marketCapUsdM: 900 }],
    ]);
    const incoming = ['NVDA', 'XXXX', 'IONQ', 'SMCI', 'RGTI'];
    expect(bySizeChoice(incoming, (s) => s, sizes, ['small'])).toEqual(['IONQ', 'RGTI', 'NVDA', 'SMCI', 'XXXX']);
    expect(bySizeChoice(incoming, (s) => s, sizes, [])).toEqual(incoming);
  });
});
