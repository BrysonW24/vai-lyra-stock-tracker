/** A share's price names its dollars: it is read beside totals in Australian dollars, where a bare "$" can be either. */
import { describe, expect, it } from 'vitest';
import { todayRows } from '@/components/goal/GoalWhy';
import { formatCompactMoney, formatListingPrice, formatSharePrice, formatWholeMoney } from '@/lib/format';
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

  it('says it in whole money and in short, so a row\'s price, cost and value agree', () => {
    expect(formatWholeMoney(10_078.4, 'USD')).toBe('US$10,078');
    expect(formatWholeMoney(-57.6, 'USD')).toBe('-US$58');
    expect(formatWholeMoney(10_078.4, 'AUD')).toBe('A$10,078');
    expect(formatWholeMoney(500.4, 'unknown')).toBe('500');
    expect(formatCompactMoney(12_340, 'USD')).toBe('US$12.3K');
    expect(formatCompactMoney(450, 'USD')).toBe('US$450.00');
    expect(formatCompactMoney(12_340, 'AUD')).toBe('A$12.3K');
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
