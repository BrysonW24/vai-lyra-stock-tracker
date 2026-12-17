import { describe, expect, it } from 'vitest';
import { tradingViewSymbol as tv } from '@/lib/tradingview-symbol';

describe('tradingViewSymbol', () => {
  it.each([
    ['AAPL', 'NASDAQ', 'NASDAQ:AAPL'],
    ['AMKR', 'NasdaqGS', 'NASDAQ:AMKR'],
    ['QQQ', 'NasdaqGM', 'NASDAQ:QQQ'],
    ['XYZ', 'NasdaqCM', 'NASDAQ:XYZ'],
    ['NVDA', 'NMS', 'NASDAQ:NVDA'],
    ['JPM', 'NYSE', 'NYSE:JPM'],
    ['jpm', ' nyse ', 'NYSE:JPM'],
  ])('%s on %s is %s', (symbol, exchange, expected) => expect(tv(symbol, exchange)).toBe(expected));

  it('drops the exchange suffix: an ASX name is ASX:BHP, never NASDAQ:BHP.AX', () => {
    expect(tv('BHP.AX', 'ASX')).toBe('ASX:BHP');
    expect(tv('BHP.AX', null)).toBe('ASX:BHP');
    expect(tv('BHP.AX', 'Unknown')).toBe('ASX:BHP');
    expect(tv('VOD.L')).toBe('LSE:VOD');
    expect(tv('SHOP.TO', 'TSX')).toBe('TSX:SHOP');
  });

  it('writes a US share class with a dot', () => {
    expect(tv('BRK-B', 'NYSE')).toBe('NYSE:BRK.B');
    expect(tv('BF-B', 'NYSE')).toBe('NYSE:BF.B');
    expect(tv('BRK.B', 'NYSE')).toBe('NYSE:BRK.B');
  });

  it('gives null when the suffix and the exchange disagree', () => {
    expect(tv('BHP.AX', 'NASDAQ')).toBeNull();
    expect(tv('BHP.AX', 'NYSE')).toBeNull();
    expect(tv('VOD.L', 'ASX')).toBeNull();
  });

  it('never draws a bare symbol or defaults to NASDAQ', () => {
    expect(tv('AAPL')).toBeNull();
    expect(tv('AAPL', null)).toBeNull();
    expect(tv('AAPL', '')).toBeNull();
    expect(tv('AAPL', 'Unknown')).toBeNull();
  });

  it('gives null for an exchange spelling Lyra cannot place, including NYSE Arca funds', () => {
    expect(tv('SPY', 'NYSEArca')).toBeNull();
    expect(tv('SPY', 'PCX')).toBeNull();
    expect(tv('ZZZ', 'XYZ')).toBeNull();
    expect(tv('ZZZ', 'Pink Sheets')).toBeNull();
  });

  it('gives null for an inactive name, and for a malformed symbol', () => {
    expect(tv('ANSS', 'NASDAQ', { active: false })).toBeNull();
    expect(tv('AAPL', 'NASDAQ', { active: true })).toBe('NASDAQ:AAPL');
    expect(tv('AA PL', 'NASDAQ')).toBeNull();
    expect(tv('', 'NASDAQ')).toBeNull();
    expect(tv('^GSPC', 'NASDAQ')).toBeNull();
  });
});
