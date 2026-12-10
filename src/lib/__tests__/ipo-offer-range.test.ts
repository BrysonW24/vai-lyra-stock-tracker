import { describe, expect, it } from 'vitest';
import { mapIpoRow } from '@/lib/ipos-live';
import { offerPriceLabel } from '@/lib/ipos';

const row = { symbol: 'AAA', company_name: 'Alpha', ipo_date: '2026-12-20', offer_price: 14 };
const usd = (n: number) => `$${n.toFixed(2)}`;

describe('an IPO priced as a range is shown as a range (row 390)', () => {
  it('reads offer_price_high and labels the range, never its low end alone', () => {
    const ipo = mapIpoRow({ ...row, offer_price_high: 16 })!;
    expect(ipo.offerPriceHigh).toBe(16);
    expect(offerPriceLabel(ipo, usd)).toBe('$14.00 - $16.00');
  });
  it('is a single price when the column is null, absent or not above the low end', () => {
    for (const high of [null, undefined, 14, 10]) {
      const ipo = mapIpoRow({ ...row, offer_price_high: high })!;
      expect(offerPriceLabel(ipo, usd)).toBe('$14.00');
    }
  });
});
