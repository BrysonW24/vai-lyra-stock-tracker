import { describe, expect, it } from 'vitest';
import { quoteLine } from '../AddWatchRuleForm';

const LIVE = { live: true } as const;

describe('the price line under the add row', () => {
  it('names the quote\'s own currency, else the listing', () => {
    expect(quoteLine('NVDA', 127.53, 'USD', LIVE)).toBe('NVDA is US$127.53 now.');
    expect(quoteLine('BHP.AX', 40, null, LIVE)).toBe('BHP.AX is A$40.00 now.');
    expect(quoteLine('VOD.L', 70, 'GBP', LIVE)).toContain('£70.00');
  });

  it('shows a plain number when it cannot place the name', () => {
    expect(quoteLine('VOD.L', 70, null, LIVE)).toBe('VOD.L is 70.00 now.');
    expect(quoteLine('SHOP.TO', 98.4, null, LIVE)).toBe('SHOP.TO is 98.40 now.');
  });

  it('says when a price is from when it is not from the session open now', () => {
    expect(quoteLine('NVDA', 141.22, 'USD', { live: false, at: "Friday's close" })).toBe("NVDA was US$141.22 at Friday's close.");
  });
});
