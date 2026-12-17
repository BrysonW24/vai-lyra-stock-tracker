import { describe, expect, it } from 'vitest';
import { quoteLine } from '../AddWatchRuleForm';

describe('the price line under the add row', () => {
  it('names the quote\'s own currency, else the listing', () => {
    expect(quoteLine('NVDA', 127.53, 'USD')).toBe('NVDA is $127.53 now.');
    expect(quoteLine('BHP.AX', 40, null)).toBe('BHP.AX is A$40.00 now.');
    expect(quoteLine('VOD.L', 70, 'GBP')).toContain('£70.00');
  });

  it('shows a plain number when it cannot place the name', () => {
    expect(quoteLine('VOD.L', 70, null)).toBe('VOD.L is 70.00 now.');
    expect(quoteLine('SHOP.TO', 98.4, null)).toBe('SHOP.TO is 98.40 now.');
  });
});
