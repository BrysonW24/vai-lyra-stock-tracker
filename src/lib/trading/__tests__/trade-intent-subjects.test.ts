import { describe, expect, it } from 'vitest';
import { detectPriceWithoutAmount, parseTradeLogIntent } from '@/lib/trading/trade-intent';

/** Row 329: plural and prefixed subjects reach a card, a share count at a price is shares at that price, hedges never do. */
describe('typed buys that reach a card', () => {
  it.each([
    ['We bought $500 of NVDA', 500],
    ['We have bought $500 of NVDA', 500],
    ["We've bought $500 of NVDA", 500],
    ['I also bought $500 of NVDA', 500],
    ['Monday I bought $500 of NVDA', 500],
    ['On Monday we bought $500 of NVDA', 500],
    ['We also bought $500 of NVDA', 500],
    ['I bought $500 of NVDA', 500],
  ])('"%s" is a $%i buy of NVDA', (text, notional) => {
    expect(parseTradeLogIntent(text)).toEqual({ side: 'buy', symbol: 'NVDA', notional });
  });

  it.each([
    'I bought 10 NVDA at $180 a pop',
    'I bought 10 NVDA at $180 apiece',
    'I bought 10 NVDA at $180 each',
    'We bought 10 NVDA at $180 per unit',
    'I bought 10 NVDA at $180/ea',
    'I bought 10 NVDA at $180',
    'I bought 10 shares of NVDA at $180 a pop',
  ])('"%s" is 10 shares at $180 each, $1,800', (text) => {
    // 10 shares x $180 = $1,800
    expect(parseTradeLogIntent(text)).toEqual({ side: 'buy', symbol: 'NVDA', notional: 1800, shares: 10, price: 180 });
  });
});

describe('hedged or hypothetical phrasing never reaches a card', () => {
  it.each([
    'Are we sure we bought $500 of NVDA',
    'Are we sure we bought 10 NVDA at $180 a pop',
    'Pretend I bought $500 of NVDA',
    'Pretend we bought 10 NVDA at $180',
    'Should I have bought $500 of NVDA',
    'Did we buy $500 of NVDA',
    'Hypothetically I bought $500 of NVDA',
    "Let's say we bought $500 of NVDA",
    'I might have bought $500 of NVDA',
    'I bought $500 of NVDA?',
  ])('"%s" is a message to the chat', (text) => {
    expect(parseTradeLogIntent(text)).toBeNull();
  });
});

describe('a price with no amount still asks how much', () => {
  it('"I bought NVDA $180 a pop" has no amount to log', () => {
    expect(parseTradeLogIntent('I bought NVDA $180 a pop')).toBeNull();
    expect(detectPriceWithoutAmount('I bought NVDA $180 a pop')).toBe('NVDA');
  });
});

describe('a lower-case word that is not a known name makes no card', () => {
  it('"I bought 10 eggs at $5" is not a trade, "I bought $500 of nvda" is', () => {
    expect(parseTradeLogIntent('I bought 10 eggs at $5')).toBeNull();
    expect(parseTradeLogIntent('bought $500 of nvda')).toMatchObject({ symbol: 'NVDA' });
    expect(parseTradeLogIntent('bought $500 of zzzz')).toBeNull();
    expect(parseTradeLogIntent('bought $500 of zzzz', { held: ['ZZZZ'] })).toMatchObject({ symbol: 'ZZZZ' });
    expect(parseTradeLogIntent('bought $500 of ZZZZ')).toMatchObject({ symbol: 'ZZZZ' });
  });
});
