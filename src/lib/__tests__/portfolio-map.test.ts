import { describe, expect, it } from 'vitest';
import { holdingsMap, largestOf } from '@/lib/portfolio-map';
import { convert, rowWeightText, withPortfolioWeights, type FxRates } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

const fx: FxRates = { asOf: '23 Dec', usdPer: { AUD: 0.5 } };
const held = (symbol: string, marketValue: number, more: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ symbol, quantity: 1, averagePrice: 1, currentPrice: marketValue, marketValue, unrealisedPnl: 0, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', ...more }) as PortfolioHolding;
const read = (holdings: PortfolioHolding[], currencies: string[], rate: FxRates | null = fx) =>
  holdingsMap({ holdings, currencies, into: (amount, from, to) => convert(amount, from, to, rate), moveOf: (holding) => (holding.symbol === 'QUIET' ? null : 1) });

describe('what you hold as a map', () => {
  it('sizes each name by its worth in the one currency, its lots together', () => {
    const { maps, notes } = read([held('NVDA', 100), held('BHP.AX', 100), held('NVDA', 50)], ['AUD']);
    expect(maps).toHaveLength(1);
    expect(maps[0]!.names.map(({ symbol, weight }) => [symbol, weight])).toEqual([['NVDA', 300], ['BHP.AX', 100]]);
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

describe('its share and the names beside it', () => {
  const mapped = (holdings: PortfolioHolding[], currencies: string[], rate: FxRates | null = fx) => read(holdings, currencies, rate).maps.flatMap((map) => map.names);
  /** The share as the list's own row prints it: "40% of book", "62% of AUD". */
  const asRow = (name: ReturnType<typeof mapped>[number]) => name.share && `${Math.round(name.share.pct)}% of ${name.share.of ?? 'book'}`;

  it.each([
    ['one left off the map while its splits are unread', [held('NVDA', 100), held('AAPL', 100), held('KO', 50, { splitCheck: 'failed' })], ['USD'], ['40% of book', '40% of book']],
    ['weights the scan wrote before today', [held('NVDA', 100, { portfolioWeight: 70 }), held('AAPL', 100, { portfolioWeight: 30 })], ['USD'], ['70% of book', '30% of book']],
    ['two currencies put together at a rate', [held('NVDA', 300), held('AAPL', 100), held('BHP.AX', 50), held('CBA.AX', 50)], ['AUD'], ['75% of USD', '25% of USD', '50% of AUD', '50% of AUD']],
    ['two currencies kept apart', [held('NVDA', 300), held('AAPL', 100), held('BHP.AX', 60), held('CBA.AX', 40)], ['USD', 'AUD'], ['75% of USD', '25% of USD', '60% of AUD', '40% of AUD']],
  ])('gives each name the share its own row in the list prints: %s', (_what, holdings, currencies, expected) => {
    const listed = withPortfolioWeights(holdings);
    const names = mapped(listed, currencies, currencies.length > 1 ? null : fx);
    expect(names.map(asRow)).toEqual(expected);
    expect(names.map(asRow)).toEqual(names.map(({ symbol }) => rowWeightText(listed.find((row) => row.symbol === symbol)!)));
  });

  it("adds a name's lots together, and gives no share when the list has none", () => {
    expect(mapped(withPortfolioWeights([held('NVDA', 30), held('NVDA', 30), held('AAPL', 40)]), ['USD']).map(asRow)).toEqual(['60% of book', '40% of book']);
    expect(mapped([held('NVDA', 100, { portfolioWeight: Number.NaN }), held('AAPL', 100, { portfolioWeight: Number.NaN })], ['USD']).map(asRow)).toEqual([null, null]);
  });

  it('keeps room for the second currency beside a long first one', () => {
    const usd = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((symbol, index) => held(symbol, 100 - index));
    const { maps } = read([...usd, held('BHP.AX', 90), held('CBA.AX', 80)], ['USD', 'AUD'], null);
    expect(largestOf(maps, 6).map((name) => name.symbol)).toEqual(['A', 'B', 'C', 'D', 'BHP.AX', 'CBA.AX']);
  });
});
