/** The same broker file read twice counts once, and a sale with no day is named as left out. */
import { describe, expect, it } from 'vitest';
import { saleFingerprints, type SaleFacts } from '@/lib/true-return/sale-fingerprint';
import type { SoldShares } from '@/lib/true-return/sold-shares';
import { parcelsOf } from '@/lib/true-return/true-return';

const sale = (patch: Partial<SaleFacts> = {}): SaleFacts => ({ symbol: 'BHP.AX', soldOn: '2026-11-02', shares: 10, price: 45.2, ...patch });

describe('the fingerprint of a sale', () => {
  it('is the same each time the file is read, however its figures are written', () => {
    const file = [sale(), sale({ symbol: 'NVDA', shares: 0.1 + 0.2, price: 180 })];
    const again = [sale({ symbol: ' bhp.ax ', shares: 10.0000000001 }), sale({ symbol: 'NVDA', shares: 0.3, price: 180.00001 })];
    expect(saleFingerprints(file)).toEqual(['2026-11-02|BHP.AX|sell|10|45.2|1', '2026-11-02|NVDA|sell|0.3|180|1']);
    expect(saleFingerprints(again)).toEqual(saleFingerprints(file));
  });

  it('tells two equal sales on one day apart, and gives them the same two names next time', () => {
    const file = [sale(), sale({ soldOn: '2026-11-03' }), sale()];
    const names = saleFingerprints(file);
    expect(new Set(names).size).toBe(3);
    expect(names.map((name) => name.split('|').pop())).toEqual(['1', '1', '2']);
    expect(saleFingerprints([...file].reverse()).sort()).toEqual([...names].sort());
  });

  it('is another one when the day, the ticker, the shares or the price differ', () => {
    const others = [{ soldOn: '2026-11-03' }, { symbol: 'BHP' }, { shares: 10.5 }, { price: 45.21 }];
    expect(new Set(saleFingerprints([sale(), ...others.map(sale)])).size).toBe(5);
    expect(saleFingerprints(others.map(sale)).every((name) => name.endsWith('|1'))).toBe(true);
  });

  it('fits the column that holds it', () => {
    const [longest] = saleFingerprints([sale({ symbol: 'ABCDEFGHIJ.AX', shares: 123456789012.123456, price: 1234567.1234 })]);
    expect(longest!.length).toBeLessThanOrEqual(200);
  });
});

describe('a sale with no day', () => {
  it('is left out by name, and is not taken for shares still held', () => {
    const sold: SoldShares = { parcels: [], leftOut: [{ symbol: 'BHP.AX', currency: 'AUD', soldOn: null, shares: 10, reason: 'day' }], kept: {} };
    expect(parcelsOf([], sold)).toEqual({ parcels: [], leftOut: [{ symbol: 'BHP.AX', currency: 'AUD', soldOn: null, reason: 'day' }] });
  });
});
