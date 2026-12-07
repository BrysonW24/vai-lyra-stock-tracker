import { describe, expect, it } from 'vitest';
import { detectSellLogIntent, parseTradeLogIntent } from '../trade-intent';

describe('trade intent parser', () => {
  it('parses a trade amount directed to a ticker', () => {
    expect(parseTradeLogIntent('I made a trade of $5,000 to SPCX')).toEqual({
      side: 'buy',
      symbol: 'SPCX',
      notional: 5000,
    });
  });

  it('parses compact k/m amounts', () => {
    expect(parseTradeLogIntent('I bought $2.5k of nvda')).toEqual({
      side: 'buy',
      symbol: 'NVDA',
      notional: 2500,
    });
    expect(parseTradeLogIntent('allocated 1.2m into MSFT')).toEqual({
      side: 'buy',
      symbol: 'MSFT',
      notional: 1_200_000,
    });
  });

  it('parses ticker-first buys', () => {
    expect(parseTradeLogIntent('I bought spcx for $350')).toEqual({
      side: 'buy',
      symbol: 'SPCX',
      notional: 350,
    });
  });

  it('refuses sells, shorts, options, live trading, and margin language', () => {
    expect(parseTradeLogIntent('I sold $500 of SPCX')).toBeNull();
    expect(parseTradeLogIntent('short $500 SPCX')).toBeNull();
    expect(parseTradeLogIntent('buy $500 SPCX call option')).toBeNull();
    expect(parseTradeLogIntent('place a live trade of $500 to SPCX')).toBeNull();
    expect(parseTradeLogIntent('buy $500 of SPCX on margin')).toBeNull();
  });

  it.each([
    ['I bought 10 shares of NVDA at $180', 'NVDA', 1800],
    ['bought 2.5 shares of BHP.AX @ 41.20 each.', 'BHP.AX', 103],
    ['I just purchased 1,000 shares of AMD at $1.5 a share today', 'AMD', 1500],
    ['log a $500 buy of NVDA', 'NVDA', 500],
    ['Please record a 2k purchase in MSFT.', 'MSFT', 2000],
  ])('reads "%s" in code', (text, symbol, notional) => {
    expect(parseTradeLogIntent(text)).toEqual({ side: 'buy', symbol, notional });
  });

  it.each([
    'should I have bought 10 shares of NVDA at $180?',
    'I bought 10 shares of NVDA at $180?',
    'If I bought 10 shares of NVDA at $180, what is my risk',
    'I have not bought 10 shares of NVDA at $180',
    'I bought 10 shares of NVDA',
    'I bought 10 shares of Apple at $180',
    'I bought 10 shares of NVDA at $180 total',
    'I bought some shares of NVDA at $180',
    'I bought 10 shares of NVDA at $180 and 5 shares of AMD at $90',
    'should I log a $500 buy of NVDA?',
    'log a $500 buy of that one',
    'log a $500 buy of NVDA if it drops',
  ])('does not guess at "%s"', (text) => {
    expect(parseTradeLogIntent(text)).toBeNull();
  });

  it('reads the same two forms of a sell, and not a question about one', () => {
    for (const text of ['I sold 10 shares of NVDA at $180', 'log a $500 sell of NVDA', 'record a $500 sale of NVDA']) {
      expect(parseTradeLogIntent(text)).toBeNull();
      expect(detectSellLogIntent(text)).toBe(true);
    }
    expect(detectSellLogIntent('should I have sold 10 shares of NVDA at $180?')).toBe(false);
    expect(detectSellLogIntent('should I log a $500 sale of NVDA?')).toBe(false);
  });

  it('ignores non-trade questions', () => {
    expect(parseTradeLogIntent('what do you think about SPCX this week?')).toBeNull();
  });
});
