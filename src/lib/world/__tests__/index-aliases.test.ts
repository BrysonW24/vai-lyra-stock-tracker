import { describe, expect, it } from 'vitest';
import { instrumentsMentioned } from '../instruments';

const found = (text: string) => instrumentsMentioned(text).map((i) => i.symbol);

describe('the four continent-table indices', () => {
  it.each([
    ['how is the TSX', '^GSPTSE'],
    ['how did Canada go', '^GSPTSE'],
    ['Brazil today', '^BVSP'],
    ['and Mexico?', '^MXX'],
    ['New Zealand close', '^NZ50'],
  ])('%s', (text, symbol) => {
    expect(found(text)).toContain(symbol);
  });
  it('reads S&P/TSX as Toronto, not the S&P 500', () => {
    expect(found('S&P/TSX close')).toEqual(['^GSPTSE']);
    expect(found('S&P 500 close')).toContain('^GSPC');
  });
});
