import { describe, expect, it } from 'vitest';
import { parseSellLogIntent, parseTradeLogIntent } from '../trade-intent';

// A fixed moment and zone, so "yesterday" is the same day wherever and whenever this runs.
const AT = { now: new Date('2026-12-21T02:00:00Z'), readerZone: 'Australia/Sydney' };

describe('a sale typed into Ask', () => {
  it('reads the shares and the price of each, and nothing else as the amount', () => {
    expect(parseSellLogIntent('I sold 10 shares of NVDA at $180', AT)).toEqual({ side: 'sell', symbol: 'NVDA', notional: 1800, shares: 10, price: 180 });
    expect(parseSellLogIntent('sold 2.5 NVDA at 180.50 a share.', AT)).toEqual({ side: 'sell', symbol: 'NVDA', notional: 451.25, shares: 2.5, price: 180.5 });
    expect(parseSellLogIntent('We just sold 1,000 shares of CBA.AX @ $120', AT)).toMatchObject({ symbol: 'CBA.AX', shares: 1000, price: 120, notional: 120000 });
  });

  it('keeps a typed fee and day', () => {
    expect(parseSellLogIntent('I sold 10 shares of NVDA at $180 yesterday with a $5 fee', AT)).toMatchObject({ shares: 10, price: 180, fee: 5, tradedOn: '2026-12-20' });
  });

  it('is never read from an amount alone, a price alone, or a count alone', () => {
    for (const text of ['I sold $500 of NVDA', 'I sold NVDA at $180', 'I sold 10 shares of NVDA', 'log a $500 sale of NVDA', 'I sold 10 shares of NVDA for $1,800']) {
      expect(parseSellLogIntent(text, AT), text).toBeNull();
    }
  });

  it('is never read from a question, a hedge, a plan or anything that is not a plain sale of shares', () => {
    for (const text of [
      'Should I have sold 10 shares of NVDA at $180?',
      'Did I sell 10 shares of NVDA at $180',
      'I should have sold 10 shares of NVDA at $180',
      'Perhaps I sold 10 shares of NVDA at $180',
      'I almost sold 10 shares of NVDA at $180',
      "I didn't sell 10 shares of NVDA at $180",
      'If I sold 10 shares of NVDA at $180 what would I have',
      'I shorted 10 shares of NVDA at $180',
      'I sold 10 shares of NVDA at $180 short',
      'I sold 10 NVDA call options at $180',
      'sell 10 shares of NVDA at $180',
    ]) {
      expect(parseSellLogIntent(text, AT), text).toBeNull();
    }
  });

  it('takes a lower-case ticker only when it is a name Lyra knows or one the reader holds', () => {
    expect(parseSellLogIntent('I sold 10 shares of nvda at $180', AT)?.symbol).toBe('NVDA');
    expect(parseSellLogIntent('I sold 10 eggs at $5', AT)).toBeNull();
    expect(parseSellLogIntent('I sold 10 shares of kestr at $5', { ...AT, held: ['KESTR'] })?.symbol).toBe('KESTR');
  });

  it('refuses a count or price past what the trade log holds', () => {
    expect(parseSellLogIntent('I sold 10 shares of NVDA at $900,000,000', AT)).toBeNull();
  });

  it('a sale is never read as a buy, and a buy never as a sale', () => {
    expect(parseTradeLogIntent('I sold 10 shares of NVDA at $180', AT)).toBeNull();
    expect(parseSellLogIntent('I bought 10 shares of NVDA at $180', AT)).toBeNull();
  });
});
