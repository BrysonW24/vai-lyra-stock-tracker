import { describe, expect, it } from 'vitest';
import { getIpos, listingRows, type IpoCompany } from '@/lib/ipos';

/**
 * Row 637: a company with no profit figures is not "Not yet" profitable. The listing sheet this was
 * written for is gone; a listing opens on its own page, whose rows these are.
 */
describe('an opened listing\'s profit', () => {
  const profit = (over: Partial<IpoCompany>) =>
    listingRows({ ...getIpos()[0], profitable: false, netIncomeUsdM: undefined, ...over }, { status: 'recent', figure: false }).find(([name]) => name === 'Profit')?.[1] ?? null;

  it('leaves profit out when there is no figure', () => {
    expect(profit({})).toBeNull();
  });

  it('says Not yet for a known loss and Profitable for a known profit', () => {
    expect(profit({ netIncomeUsdM: -12 })).toBe('Not yet');
    expect(profit({ netIncomeUsdM: 12 })).toBe('Profitable');
  });
});
