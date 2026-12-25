import { describe, expect, it } from 'vitest';
import { BOARD_INSTRUMENTS } from '@/lib/world/instruments';
import { SHORT_INDEX_NAME, shortIndexName } from '@/lib/world/short-names';

describe('short names for indexes', () => {
  it('names only instruments the board has, each shorter than its own name', () => {
    for (const [symbol, short] of Object.entries(SHORT_INDEX_NAME)) {
      const instrument = BOARD_INSTRUMENTS.find((entry) => entry.symbol === symbol);
      expect(instrument, symbol).toBeTruthy();
      expect(short.length, symbol).toBeLessThan(instrument!.label.length);
    }
  });

  it('finds the same short name by symbol and, for a row with no symbol, by the name the board gives', () => {
    for (const symbol of Object.keys(SHORT_INDEX_NAME)) {
      const { label } = BOARD_INSTRUMENTS.find((entry) => entry.symbol === symbol)!;
      expect(shortIndexName(symbol, label)).toBe(SHORT_INDEX_NAME[symbol]);
      expect(shortIndexName(null, label), label).toBe(SHORT_INDEX_NAME[symbol]);
      expect(shortIndexName(undefined, label), label).toBe(SHORT_INDEX_NAME[symbol]);
    }
  });

  it('leaves every other name whole', () => {
    expect(shortIndexName('^GSPC', 'S&P 500')).toBe('S&P 500');
    expect(shortIndexName(null, 'Nikkei 225')).toBe('Nikkei 225');
    expect(shortIndexName('NOT-ON-THE-BOARD', 'Some index')).toBe('Some index');
  });
});
