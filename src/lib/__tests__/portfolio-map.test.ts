import { describe, expect, it } from 'vitest';
import { holdingsMap, largestOf, mapDays } from '@/lib/portfolio-map';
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

describe('its share, its day and the names beside it', () => {
  const shares = (holdings: PortfolioHolding[], currencies = ['USD']) => read(holdings, currencies).maps.flatMap((map) => map.names.map((name) => [name.symbol, name.share]));

  it('counts a share of every priced holding, so a name left off the map does not raise the rest', () => {
    expect(shares([held('NVDA', 100), held('AAPL', 100), held('KO', 50, { splitCheck: 'failed' })])).toEqual([['NVDA', 40], ['AAPL', 40]]);
  });

  it("prints the list's own weight where the list has one, lots together", () => {
    const book = [held('NVDA', 60, { portfolioWeight: 31 }), held('NVDA', 60, { portfolioWeight: 30 }), held('AAPL', 100, { portfolioWeight: 39 })];
    expect(shares(book)).toEqual([['NVDA', 61], ['AAPL', 39]]);
  });

  it('gives no share when a priced holding cannot be put in the same currency', () => {
    expect(shares([held('NVDA', 100), held('AAPL', 100), held('VOD.L', 100, { currency: 'GBP' })])).toEqual([['NVDA', null], ['AAPL', null]]);
  });

  it('names a day only when every move is from it, and a session open only when all are', () => {
    const wed = { day: '2026-12-23', open: false };
    const thu = { day: '2026-12-24', open: false };
    expect(mapDays([wed, wed])).toEqual({ day: '2026-12-23', each: false, soFar: false, open: false });
    expect(mapDays([thu, { ...wed, open: true }])).toEqual({ day: null, each: true, soFar: true, open: false });
    expect(mapDays([thu, { ...thu, open: true }])).toEqual({ day: '2026-12-24', each: false, soFar: true, open: false });
    expect(mapDays([{ ...thu, open: true }, { ...thu, open: true }]).open).toBe(true);
    expect(mapDays([wed, null]).each).toBe(true);
    expect(mapDays([])).toEqual({ day: null, each: false, soFar: false, open: false });
  });

  it('keeps room for the second currency beside a long first one', () => {
    const usd = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((symbol, index) => held(symbol, 100 - index));
    const { maps } = read([...usd, held('BHP.AX', 90), held('CBA.AX', 80)], ['USD', 'AUD'], null);
    expect(largestOf(maps, 6).map((name) => name.symbol)).toEqual(['A', 'B', 'C', 'D', 'BHP.AX', 'CBA.AX']);
  });
});
