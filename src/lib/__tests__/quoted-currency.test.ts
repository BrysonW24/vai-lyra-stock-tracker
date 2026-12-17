import { describe, expect, it } from 'vitest';
import { currencyForSymbol } from '../symbols';
describe('currencyForSymbol with a quote that is not a code', () => {
  it('says unknown for pence (GBp), never dollars and never converted', () => {
    expect(currencyForSymbol('VOD.L', 'GBp')).toBe('unknown');
    expect(currencyForSymbol('VOD.L', 'GBP')).toBe('GBP');
    expect(currencyForSymbol('BHP.AX')).toBe('AUD');
    expect(currencyForSymbol('NVDA')).toBe('USD');
  });
});
