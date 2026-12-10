import { describe, expect, it } from 'vitest';
import { detectPriceWithoutAmount, detectSellLogIntent, parseTradeLogIntent } from '../trade-intent';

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
    expect(parseTradeLogIntent('I bought spcx for $350', { held: ['SPCX'] })).toEqual({
      side: 'buy',
      symbol: 'SPCX',
      notional: 350,
    });
    // Lower case and neither a known name nor in the book: no card (it could be "eggs").
    expect(parseTradeLogIntent('I bought spcx for $350')).toBeNull();
    expect(parseTradeLogIntent('I bought SPCX for $350')).toMatchObject({ symbol: 'SPCX' });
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
    expect(parseTradeLogIntent(text)).toMatchObject({ side: 'buy', symbol, notional });
  });

  it('keeps the typed share count and price', () => {
    expect(parseTradeLogIntent('I bought 10 shares of NVDA at $180')).toEqual({ side: 'buy', symbol: 'NVDA', notional: 1800, shares: 10, price: 180 });
    expect(parseTradeLogIntent('log a $500 buy of NVDA')).toEqual({ side: 'buy', symbol: 'NVDA', notional: 500 });
  });

  it.each([
    'Should I have bought NVDA at 100?',
    'should I have bought NVDA for $100',
    'I bought $500 of NVDA, is that too much?',
    'What if I bought $500 of NVDA',
    'if I put 2k into MSFT',
    'did I buy $500 of NVDA',
    'Have I added NVDA for $500',
  ])('never reads the question "%s" as a trade', (text) => {
    expect(parseTradeLogIntent(text)).toBeNull();
    expect(detectPriceWithoutAmount(text)).toBeNull();
  });

  it.each(['I bought NVDA at $180', 'bought NVDA @ 180.', 'I just purchased NVDA at $180 a share today', 'I bought NVDA for $180 each'])(
    'takes the figure in "%s" as a price, not an amount',
    (text) => {
      expect(parseTradeLogIntent(text)).toBeNull();
      expect(detectPriceWithoutAmount(text)).toBe('NVDA');
    },
  );

  it('asks how much only for that plain wording', () => {
    for (const text of ['I bought NVDA for $500', 'I bought $500 of NVDA', 'I bought Apple at $180', 'I added NVDA at $180', 'I bought NVDA at the open']) {
      expect(detectPriceWithoutAmount(text)).toBeNull();
    }
    expect(parseTradeLogIntent('log a trade: bought NVDA $500')).toMatchObject({ symbol: 'NVDA', notional: 500 });
    expect(parseTradeLogIntent('I bought NVDA 180')).toBeNull();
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

  it.each([
    'I bought NVDA $1,800 each',
    'I bought NVDA for $1,200 a share',
    'I bought NVDA $180.50 each',
    'I bought NVDA for $180.50 per share',
    'I bought NVDA $180 a pop',
    'I bought NVDA for $180 per unit',
    'I bought NVDA $180/ea',
  ])('never takes part of the per-share figure in "%s" as an amount, and asks how much', (text) => {
    expect(parseTradeLogIntent(text)).toBeNull();
    expect(detectPriceWithoutAmount(text)).toBe('NVDA');
  });

  it.each([
    ['I bought NVDA $180', 180],
    ['I bought NVDA $1,800 today', 1800],
    ['I bought NVDA $5k.', 5000],
    ['I bought NVDA $500, thanks', 500],
  ])('still reads the amount in "%s"', (text, notional) => {
    expect(parseTradeLogIntent(text)).toEqual({ side: 'buy', symbol: 'NVDA', notional });
  });

  it.each([
    'So did I buy $500 of NVDA',
    'Hey, did I buy $500 of NVDA',
    'So if I bought $500 of NVDA',
    'And if I had bought $500 of NVDA',
    'I wonder if I bought $500 of NVDA',
    'Tell me whether I bought $500 of NVDA',
    'I should have bought $500 of NVDA',
    'I wish I had bought $500 of NVDA',
    'I almost bought $500 of NVDA',
    'I never bought $500 of NVDA',
    "I haven't bought $500 of NVDA",
    'I haven’t bought $500 of NVDA',
    'I bought $500 of NVDA？',
    'I want to buy $500 of NVDA',
    'did you record a $500 sale of NVDA',
    "don't log a $500 buy of NVDA",
    "don't log a $500 sale of NVDA",
  ])('reads no trade in "%s"', (text) => {
    expect(parseTradeLogIntent(text)).toBeNull();
    expect(detectSellLogIntent(text)).toBe(false);
    expect(detectPriceWithoutAmount(text)).toBeNull();
  });

  it.each([
    "don't record a buy of $500 in NVDA",
    'do not record a buy of $500 in NVDA',
    'no need to record a buy of $500 in NVDA',
    'stop, you recorded a buy of $500 in NVDA',
  ])('records nothing for "%s"', (text) => {
    expect(parseTradeLogIntent(text)).toBeNull();
    expect(detectSellLogIntent(text)).toBe(false);
  });

  it('still records a log request that starts the sentence', () => {
    for (const text of ['record a buy of $500 in NVDA', 'please log a trade of $500 to NVDA', 'log a trade: bought NVDA $500']) {
      expect(parseTradeLogIntent(text)).toMatchObject({ symbol: 'NVDA', notional: 500 });
    }
  });

  it.each([
    'Are we sure I bought $500 of NVDA',
    "Let's say I bought $500 of NVDA",
    'Pretend I bought $500 of NVDA',
    'Perhaps I bought $500 of NVDA',
    'I hope I bought $500 of NVDA',
    'Please confirm I bought $500 of NVDA',
    'Perhaps I sold $500 of NVDA',
    'I added a note: no need to record a buy of $500 in NVDA',
    'If today I bought $500 of NVDA',
    'Today I almost bought $500 of NVDA',
    'Yesterday, did I buy $500 of NVDA',
  ])('takes no trade from "%s", which does not start with one', (text) => {
    expect(parseTradeLogIntent(text)).toBeNull();
    expect(detectSellLogIntent(text)).toBe(false);
    expect(detectPriceWithoutAmount(text)).toBeNull();
  });

  it.each([
    'ok, I bought $500 of NVDA',
    'Hey Lyra, bought $500 of NVDA',
    'so I just bought $500 of NVDA',
    "and I've bought $500 of NVDA",
    'ok log a $500 buy of NVDA',
  ])('still reads "%s" after a short filler', (text) => {
    expect(parseTradeLogIntent(text)).toMatchObject({ symbol: 'NVDA', notional: 500 });
  });

  it.each([
    'Today I bought $500 of NVDA',
    'Earlier today I bought $500 of NVDA',
    'Yesterday, I bought $500 of NVDA',
    'ok so last Tuesday I bought $500 of NVDA',
    'On Friday I bought $500 of NVDA',
  ])('reads "%s" with the time in front', (text) => {
    expect(parseTradeLogIntent(text)).toMatchObject({ symbol: 'NVDA', notional: 500 });
  });

  it('reads a typed pair and a sell with the time in front', () => {
    expect(parseTradeLogIntent('This morning I bought 10 shares of NVDA at $180')).toMatchObject({ shares: 10, price: 180 });
    expect(detectSellLogIntent('Yesterday I sold $200 of AMD')).toBe(true);
    expect(detectPriceWithoutAmount('Today I bought NVDA at $180')).toBe('NVDA');
  });

  it.each(['I bought NVDA $180 apiece', 'I bought NVDA for $180 a piece'])('takes the figure in "%s" as a price', (text) => {
    expect(parseTradeLogIntent(text)).toBeNull();
    expect(detectPriceWithoutAmount(text)).toBe('NVDA');
  });

  it('matches the log-a-sale form only as a whole sentence', () => {
    expect(detectSellLogIntent('log a $500 sale of NVDA')).toBe(true);
    expect(detectSellLogIntent('tell me how to log a $500 sale of NVDA')).toBe(false);
  });

  it('offers no ticker for a small word', () => {
    for (const text of ['I bought at $180', 'bought for $500', 'I bought more for $500', 'I bought it for $500']) {
      expect(parseTradeLogIntent(text)).toBeNull();
    }
  });

  it('rounds a typed pair as the log stores it, and refuses one over the ceiling', () => {
    expect(parseTradeLogIntent('I bought 1000 shares of ZIP at $0.12345')).toMatchObject({ shares: 1000, price: 0.1235, notional: 123.5 });
    expect(parseTradeLogIntent('I bought 2000000000 shares of ZIP at $1')).toBeNull();
    expect(parseTradeLogIntent('I bought 0 shares of ZIP at $1')).toBeNull();
    expect(parseTradeLogIntent('I bought -5 shares of ZIP at $1')).toBeNull();
  });

  it('ignores non-trade questions', () => {
    expect(parseTradeLogIntent('what do you think about SPCX this week?')).toBeNull();
  });
});

describe('a typed fee and day (row 396)', () => {
  // 2026-12-10 02:00 UTC is Thursday 10 December in Sydney.
  const now = new Date('2026-12-10T02:00:00Z');
  const base = { side: 'buy', symbol: 'AMD', notional: 600, shares: 5, price: 120 };

  it('reads a day and a fee together', () => {
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 on 2 December with a $9.50 fee', { now })).toEqual({ ...base, fee: 9.5, tradedOn: '2026-12-02' });
  });

  it('reads a fee on its own, with no day', () => {
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 with a $9.50 fee', { now })).toEqual({ ...base, fee: 9.5 });
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 with $9.50 brokerage', { now })).toEqual({ ...base, fee: 9.5 });
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120, brokerage $9.50', { now })).toEqual({ ...base, fee: 9.5 });
  });

  it('makes a card for the two exact Lyra-walk sentences (row 329), with or without "I" and "shares of"', () => {
    const walk = { side: 'buy', symbol: 'AMD', notional: 600, shares: 5, price: 120, fee: 9.5, tradedOn: '2026-12-09' };
    expect(parseTradeLogIntent('bought 5 AMD at 120 yesterday with a $9.50 fee', { now })).toEqual(walk);
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 yesterday with a $9.50 fee', { now })).toEqual(walk);
  });

  it('reads the day forms: on 2 Dec, yesterday, on Monday, a month first, an ISO date', () => {
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 on 2 Dec', { now })?.tradedOn).toBe('2026-12-02');
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 yesterday', { now })?.tradedOn).toBe('2026-12-09');
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 on Monday', { now })?.tradedOn).toBe('2026-12-07');
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 on December 2nd', { now })?.tradedOn).toBe('2026-12-02');
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 on 2026-11-30', { now })?.tradedOn).toBe('2026-11-30');
  });

  it('puts a day with no year in the past, never the future', () => {
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 on 20 December', { now })?.tradedOn).toBe('2025-12-20');
  });

  it('keeps the plain sentence unchanged: no fee, no day', () => {
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120', { now })).toEqual(base);
  });

  it('still refuses a tail it cannot read, rather than saving a guess', () => {
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 with a limit order', { now })).toBeNull();
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 on 31 February', { now })).toBeNull();
    expect(parseTradeLogIntent('I bought 5 shares of AMD at $120 with a $9.50 fee and a $4 fee', { now })).toBeNull();
  });
});

describe('"yesterday" and weekdays are the reader\'s, not Sydney\'s', () => {
  const say = (tail: string, at: string, zone?: string) => parseTradeLogIntent(`I bought 5 shares of AMD at $120 ${tail}`, { now: new Date(at), readerZone: zone })?.tradedOn;
  it('a New York evening: yesterday is 9 Dec in New York, where Sydney would say 10 Dec', () => {
    const at = '2026-12-11T01:00:00Z'; // 8pm Thu 10 Dec in New York, noon Fri 11 Dec in Sydney
    expect(say('yesterday', at, 'America/New_York')).toBe('2026-12-09');
    expect(say('yesterday', at)).toBe('2026-12-10');
    // "on Friday": it is still Thursday in New York, so Friday was last week; in Sydney it is Friday today.
    expect(say('on Friday', at, 'America/New_York')).toBe('2026-12-04');
    expect(say('on Friday', at)).toBe('2026-12-11');
  });
  it('a Sydney morning: yesterday is 10 Dec in Sydney, where New York is still on 10 Dec evening', () => {
    const at = '2026-12-10T21:00:00Z'; // 8am Fri 11 Dec in Sydney, 4pm Thu 10 Dec in New York
    expect(say('yesterday', at, 'Australia/Sydney')).toBe('2026-12-10');
    expect(say('yesterday', at, 'America/New_York')).toBe('2026-12-09');
    expect(say('on Monday', at, 'Australia/Sydney')).toBe('2026-12-07');
  });
  it('an invalid zone falls back to Sydney rather than throwing', () => {
    expect(say('yesterday', '2026-12-10T21:00:00Z', 'Not/AZone')).toBe('2026-12-10');
  });
});

describe('a fee and a day in either order, joined or separate (board row 578)', () => {
  const now = new Date('2026-12-11T03:00:00Z'); // Fri 11 Dec Sydney
  const base = 'I bought 3 shares of NVDA at $120';
  const cases: Array<[string, string, number | undefined]> = [
    ['with a $5 fee yesterday', '2026-12-10', 5],
    ['yesterday with a $5 fee', '2026-12-10', 5],
    ['with a $5 fee today', '2026-12-11', 5],
    ['today with a $5 fee', '2026-12-11', 5],
    ['with a $5 fee on Monday', '2026-12-07', 5],
    ['on Monday with a $5 fee', '2026-12-07', 5],
    ['with a $5 fee on 2 Dec', '2026-12-02', 5],
    ['on 2 Dec with a $5 fee', '2026-12-02', 5],
    ['with $5 brokerage yesterday', '2026-12-10', 5],
    ['yesterday, a $5 fee', '2026-12-10', 5],
  ];
  it.each(cases)('%s', (tail, day, fee) => {
    expect(parseTradeLogIntent(`${base} ${tail}`, { now })).toMatchObject({ symbol: 'NVDA', shares: 3, price: 120, fee, tradedOn: day });
  });
  it('the reported sentence', () => {
    expect(parseTradeLogIntent('I bought 3 NVDA at 120 with a $5 fee yesterday', { now })).toMatchObject({ fee: 5, tradedOn: '2026-12-10' });
  });
  it('still rejects two fees or two days', () => {
    expect(parseTradeLogIntent(`${base} with a $5 fee and a $4 fee yesterday`, { now })).toBeNull();
    expect(parseTradeLogIntent(`${base} yesterday on Monday`, { now })).toBeNull();
  });
});
