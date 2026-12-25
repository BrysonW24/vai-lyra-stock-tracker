/** A share's price names its dollars: it is read beside totals in Australian dollars, where a bare "$" can be either. */
import { describe, expect, it } from 'vitest';
import { todayRows } from '@/components/goal/GoalWhy';
import { formatListingPrice, formatSharePrice } from '@/lib/format';
import { priceText } from '@/lib/ticker-screen';
import type { PortfolioHolding, SignalRow } from '@/types/scanner';

describe('a share price', () => {
  it('says US for a US share and A for an Australian one', () => {
    expect(formatSharePrice(182.4, 'USD')).toBe('US$182.40');
    expect(formatSharePrice(45.1, 'AUD')).toBe('A$45.10');
    expect(formatSharePrice(-2.16, 'USD')).toBe('-US$2.16');
    expect(formatListingPrice(84.1, 'TXN')).toBe('US$84.10');
    expect(formatListingPrice(39.85, 'BHP.AX')).toBe('A$39.85');
  });

  it('names no currency Lyra could not tell, and gives no figure where there is none', () => {
    expect(formatSharePrice(72.5, 'unknown')).toBe('72.5');
    expect(formatSharePrice(Number.NaN, 'USD')).toBe('-');
  });

  it('is written the same on the rows Home, Radar and Updates share, and on why a goal is ahead or behind', () => {
    const signal = { symbol: 'NVDA', close: 182.4 } as SignalRow;
    expect(priceText(signal, 'supabase')).toBe('US$182.40');
    const held = { symbol: 'NVDA', currentPrice: 182.4, currency: 'USD' } as PortfolioHolding;
    expect(todayRows([held], []).NVDA!.price).toBe('US$182.40');
  });
});
