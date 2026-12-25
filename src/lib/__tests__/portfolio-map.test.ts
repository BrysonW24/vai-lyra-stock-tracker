import { describe, expect, it } from 'vitest';
import { holdingsMap } from '@/lib/portfolio-map';
import { convert, type FxRates } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

const fx: FxRates = { asOf: '23 Dec', usdPer: { AUD: 0.5 } };
const held = (symbol: string, marketValue: number, more: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ symbol, quantity: 1, averagePrice: 1, currentPrice: marketValue, marketValue, unrealisedPnl: 0, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', ...more }) as PortfolioHolding;
const read = (holdings: PortfolioHolding[], currencies: string[], rate: FxRates | null = fx) =>
  holdingsMap({ holdings, currencies, into: (amount, from, to) => convert(amount, from, to, rate), moveOf: (holding) => (holding.symbol === 'QUIET' ? null : 1) });

describe('what you hold as a map', () => {
  it('sizes each name by its worth in the one currency, its lots together, with shares that add to the whole', () => {
    const { maps, notes } = read([held('NVDA', 100), held('BHP.AX', 100), held('NVDA', 50)], ['AUD']);
    expect(maps).toHaveLength(1);
    expect(maps[0]!.names.map(({ symbol, weight, share }) => [symbol, weight, share])).toEqual([['NVDA', 300, 75], ['BHP.AX', 100, 25]]);
    expect(notes).toEqual([]);
  });

  it('never puts two currencies with no rate on one map, and says a name that is alone in its own', () => {
    const { maps, notes } = read([held('NVDA', 100), held('AAPL', 100), held('BHP.AX', 100)], ['USD', 'AUD'], null);
    expect(maps.map((map) => [map.currency, map.names.map((name) => name.symbol)])).toEqual([['USD', ['NVDA', 'AAPL']]]);
    expect(notes).toEqual(['BHP.AX is your only name in AUD']);
  });

  it('leaves a name out whole when one lot has no price or its share count is unclear, and says why', () => {
    const { maps, notes } = read([held('NVDA', 100), held('AAPL', 100), held('TSLA', 50), held('TSLA', Number.NaN, { currentPrice: Number.NaN }), held('AMZN', 80, { splitUnclear: true })], ['USD']);
    expect(maps[0]!.names.map((name) => name.symbol)).toEqual(['NVDA', 'AAPL']);
    expect(notes).toEqual(['TSLA not drawn: no price', 'AMZN not drawn: share count unclear after a split']);
  });

  it('sizes nothing by a share count that has not been checked for splits, and says that is why', () => {
    const { maps, notes } = read([held('NVDA', 100), held('AAPL', 100), held('KO', 50, { splitCheck: 'failed' }), held('MSFT', 50, { splitCheck: 'pending' })], ['USD']);
    expect(maps[0]!.names.map((name) => name.symbol)).toEqual(['NVDA', 'AAPL']);
    expect(notes).toEqual(['KO not drawn: share splits could not be read', 'MSFT not drawn: checking share splits']);
  });

  it('keeps a name with no move at its size, and draws no map for one name', () => {
    expect(read([held('NVDA', 100), held('QUIET', 100)], ['USD']).maps[0]!.names.map((name) => name.move)).toEqual([1, null]);
    expect(read([held('NVDA', 100)], ['USD']).maps).toEqual([]);
  });
});
