import { describe, expect, it } from 'vitest';
import { willRecord } from '../ChatWidget';

describe('what Confirm will write, for a sale', () => {
  const sale = { type: 'log_trade' as const, symbol: 'NVDA', side: 'sell' as const, notional: 1800, typedShares: 10, typedPrice: 180 };

  it('says it is a sale, at the typed shares and price, and that it places no order', () => {
    expect(willRecord(sale)).toBe("Records a sale of 10 shares at $180, with today's date: a sale you made, and no order is placed.");
    expect(willRecord({ ...sale, typedPrice: 182.4 })).toContain('10 shares at $182.40,');
  });

  it('names a typed fee as taken off, and a typed day', () => {
    const words = willRecord({ ...sale, typedFee: 5, typedDate: '2026-12-20' });
    expect(words).toContain('less a $5 fee');
    expect(words).toContain('dated ');
    expect(words).not.toContain("today's date");
  });

  it('asks for the shares and price when either box is empty, and never offers a quote in their place', () => {
    const empty = willRecord({ type: 'log_trade', symbol: 'NVDA', side: 'sell', notional: 0, estShares: 3, estPrice: 170, estPriceSource: 'Yahoo', estPriceAsOf: '2026-12-21T02:00:00Z' });
    expect(empty).toBe('Enter the shares you sold and the price of each before confirming.');
  });

  it('leaves a buy worded as before', () => {
    expect(willRecord({ ...sale, side: 'buy' })).toBe("Records 10 shares at $180, with today's date.");
  });
});
