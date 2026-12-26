import { describe, expect, it } from 'vitest';
import { heatMarket, groupName } from '@/lib/market/heat-map';
import { missingLines, moveTogether, priceFrom, rowDay, shadeOf, sideCount, titled, togetherWords } from '@/lib/market/heat-words';
import type { ScanListRow } from '@/lib/market/scan-list';
import type { SignalRow } from '@/types/scanner';

/** Thursday 24 December 2026, 1:00 UTC: Wednesday evening in New York. */
const NOW = new Date(Date.UTC(2026, 11, 24, 1));
const row = (symbol: string, worth: number | null, dayMove: number | null, price = 100) =>
  ({ symbol, companyName: `${symbol} Inc`, price, dayMove, threeMonthMove: null, companyValue: worth === null ? { value: null, reason: 'not_read_yet' } : { value: worth } }) as unknown as ScanListRow;
const signal = (symbol: string, sessionDate: string | null = '2026-12-23', priceFinal = true) => ({ symbol, sessionDate, priceFinal }) as unknown as SignalRow;
const marketOf = (rows: ScanListRow[], signals = rows.map(({ symbol }) => signal(symbol))) => heatMarket(rows, signals, NOW);

describe('the market as a map', () => {
  it('groups names by sector, largest first, with each sector\'s move weighted by what its names are worth', () => {
    const market = marketOf([row('XOM', 500, -1), row('AAPL', 3000, 1), row('MSFT', 1000, -3)]);
    expect(market.groups.map(({ key, name, weight, names }) => [key, name, weight, names.map((each) => each.symbol)])).toEqual([
      ['technology', 'Technology', 4000, ['AAPL', 'MSFT']],
      ['energy', 'Energy', 500, ['XOM']],
    ]);
    // Worth now against worth at the close before: 4000 against 3000/1.01 + 1000/0.97.
    expect(market.groups[0]!.move).toBeCloseTo((4000 / (3000 / 1.01 + 1000 / 0.97) - 1) * 100, 10);
    expect([market.when, market.day, market.open]).toEqual(['on Wednesday', 'Wed 23 Dec', false]);
  });

  it('never sizes a name with no company value: it is kept apart, with why', () => {
    const market = marketOf([row('AAPL', 3000, 1), row('SNOW', null, 2)]);
    expect(market.names.map((name) => name.symbol)).toEqual(['AAPL']);
    expect(market.unsized).toHaveLength(1);
    expect(market.unsized[0]).toMatchObject({ symbol: 'SNOW', group: 'technology' });
    expect(market.unsized[0]!.why).toMatch(/\w/);
  });

  it('greys a move from an older day or no day, and never counts it', () => {
    const rows = [row('AAPL', 3000, 1), row('MSFT', 1000, -3), row('XOM', 500, null)];
    const market = marketOf(rows, [signal('AAPL'), signal('MSFT', '2026-12-22'), signal('XOM')]);
    expect(market.names.map(({ symbol, move }) => [symbol, move])).toEqual([['AAPL', 1], ['MSFT', null], ['XOM', null]]);
    // Each price keeps its own day, so one from before the map's day can say so.
    expect(market.names.map(({ priceDay }) => priceFrom(priceDay))).toEqual(['Price from Wed 23 Dec', 'Price from Tue 22 Dec', 'Price from Wed 23 Dec']);
    expect(priceFrom(null)).toBe('Day not known');
    expect(sideCount(market.names)).toEqual({ count: 1, of: 1, did: 'rose' });
    expect(market.groups.find((group) => group.key === 'energy')!.move).toBeNull();
    expect(missingLines(market.names, 0)).toEqual(['2 names have no price yet']);
  });

  it('says today while the session is open', () => {
    const market = marketOf([row('AAPL', 3000, 1)], [signal('AAPL', '2026-12-23', false)]);
    expect([market.when, market.open]).toEqual(['today', true]);
  });

  it('puts a name no source gives a sector in a group of its own', () => {
    expect(marketOf([row('ZZZZQ', 10, 1)]).groups.map((group) => group.name)).toEqual(['No sector']);
    expect([groupName('technology'), groupName('none'), groupName('toString'), groupName('nope')]).toEqual(['Technology', 'No sector', null, null]);
  });
});

describe('what the map says', () => {
  const moves = (...all: Array<number | null>) => all.map((move) => ({ move, weight: 1 }));

  it('counts the larger side, and keeps the names together apart from it', () => {
    expect(sideCount(moves(-1, -0.2, 3))).toEqual({ count: 2, of: 3, did: 'fell' });
    expect(togetherWords(moves(-1, -0.2, 3))).toBe('Together they rose 0.6%');
    expect(sideCount(moves(1, 0.01, 2))).toEqual({ count: 2, of: 3, did: 'rose' });
    expect(sideCount(moves(0.01, -0.02))).toEqual({ count: 2, of: 2, did: 'did not move' });
    expect(togetherWords(moves(0.01, -0.02))).toBe('Together they did not move');
    expect([sideCount(moves(null)), togetherWords(moves(null)), moveTogether([])]).toEqual([null, null, null]);
  });

  it('colours by the figure as printed', () => {
    expect([0.96, 0.94, 0.05, 0.04, 0, -0.04, -0.94, -0.96, null].map(shadeOf)).toEqual(['up-strong', 'up', 'up', 'flat', 'flat', 'flat', 'down', 'down-strong', 'flat']);
  });

  it('names what is missing in words', () => {
    expect(missingLines(moves(1, null), 40)).toEqual(['1 name has no price yet', '40 not sized: no company value']);
    expect(missingLines(moves(1), 0)).toEqual([]);
    expect([titled('Technology', 'today'), titled('The market', 'last session')]).toEqual(['Technology today', 'The market, last session']);
  });

  it('shortens the day beside a move, and leaves any other words as they are', () => {
    expect(['on Thursday', 'on Wednesday', 'today', 'last session', 'on 16 Dec'].map(rowDay)).toEqual(['Thu', 'Wed', 'today', 'last session', 'on 16 Dec']);
  });
});
