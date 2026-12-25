import { describe, expect, it } from 'vitest';
import { tilesCard, type TilesInput } from '@/lib/portfolio-tiles';
import type { IndexSeries } from '@/lib/portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

const series = (rows: Array<[string, number]>): IndexSeries => ({ dates: rows.map(([day]) => day), closes: rows.map(([, close]) => close) });
const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 141.2, marketValue: 1412, currency: 'USD', purchaseDate: '2026-11-02', ...patch }) as PortfolioHolding;

// A week back from Wednesday 23 December is Wednesday 16 December.
const nvda = series([['2026-11-02', 100], ['2026-11-16', 105], ['2026-12-01', 110], ['2026-12-16', 120], ['2026-12-18', 126], ['2026-12-21', 129], ['2026-12-23', 132]]);
const card = (patch: Partial<TilesInput>) =>
  tilesCard({
    holdings: [held({})],
    order: ['NVDA'],
    closes: { NVDA: nvda },
    span: '1W',
    slotOf: () => 0,
    moveOf: () => 0.8,
    whenOf: () => 'today',
    companyOf: () => undefined,
    hrefOf: () => undefined,
    ...patch,
  });

describe('a tile for each holding', () => {
  it('prints the change over the period, the price now and the day’s move', () => {
    const { words, tiles } = card({ companyOf: () => 'NVIDIA', hrefOf: () => '/tickers/NVDA' });
    // 120 a week ago to 132.
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({ symbol: 'NVDA', company: 'NVIDIA', since: '+10.0%', sinceTone: 'up', price: '$141.20', day: '+0.8% today', dayTone: 'up', slot: 0, href: '/tickers/NVDA' });
    expect(tiles[0]!.values!.map((point) => Math.round(point!))).toEqual([0, 5, 7, 10]);
    expect(words).toEqual(['Over 1 week.', 'The dashed line is the price a week ago.']);
  });

  it('measures since you bought from the price paid', () => {
    const { words, tiles } = card({ span: 'Bought', holdings: [held({ averagePrice: 110 })] });
    // Paid 110, now 132.
    expect(tiles[0]!.since).toBe('+20.0%');
    expect(words).toEqual(['Since you bought.', 'The dashed line is the price you paid.']);
    // The first close, 100, was under the price paid: the dashed line still sits at 110.
    expect(tiles[0]!.start).toBe(0);
    expect(tiles[0]!.values![0]).toBeLessThan(0);
  });

  it('says from when for a share bought inside the period, and starts its line there', () => {
    const { words, tiles } = card({ holdings: [held({ purchaseDate: '2026-12-18' })] });
    // 126 on the day it was bought to 132.
    expect(tiles[0]).toMatchObject({ since: '+4.8%', note: 'Bought 18 Dec' });
    expect(tiles[0]!.values![0]).toBeNull();
    // Its dashed line is not the price a week ago, so the card does not say so.
    expect(words[1]).toBe('The dashed line is where each line starts.');
  });

  it('says a share was bought too recently, and draws nothing for it', () => {
    const { words, tiles } = card({ holdings: [held({ purchaseDate: '2026-12-23' })] });
    expect(tiles[0]).toMatchObject({ since: 'Bought Wed 23 Dec', note: 'Too recent for a line', sinceTone: 'flat', price: '$141.20', day: '+0.8% today' });
    expect(tiles[0]!.values).toBeUndefined();
    expect(words).toEqual(['Over 1 week.']);
  });

  it('gives the figure but no line for a few days since you bought', () => {
    const { tiles } = card({ span: 'Bought', holdings: [held({ purchaseDate: '2026-12-18', averagePrice: 126 })] });
    expect(tiles[0]).toMatchObject({ since: '+4.8%', note: 'Too short for a line' });
    expect(tiles[0]!.values).toBeUndefined();
  });

  it('draws no line for two closes inside a week, and still says from when', () => {
    // 129 on the day it was bought to 132: a line of two closes would fill the tile as a climb.
    const { words, tiles } = card({ holdings: [held({ purchaseDate: '2026-12-21' })] });
    expect(tiles[0]).toMatchObject({ since: '+2.3%', note: 'Bought 21 Dec, too short for a line' });
    expect(tiles[0]!.values).toBeUndefined();
    expect(words).toEqual(['Over 1 week.']);
  });

  it('needs no exchange rate, and one holding with no prices costs no other its line', () => {
    const holdings = [held({ symbol: 'CBA.AX', currency: 'AUD', currentPrice: 171.5 }), held({}), held({ symbol: 'BHP.AX', currency: 'AUD', currentPrice: 40 })];
    const { tiles } = card({ holdings, order: ['NVDA', 'CBA.AX', 'BHP.AX'], closes: { NVDA: nvda, 'CBA.AX': nvda, 'BHP.AX': null } });
    expect(tiles.map((tile) => [tile.symbol, tile.since, tile.price])).toEqual([
      ['NVDA', '+10.0%', '$141.20'],
      ['CBA.AX', '+10.0%', 'A$171.50'],
      ['BHP.AX', 'No daily prices read', 'A$40.00'],
    ]);
  });

  it('draws one tile for a share bought more than once', () => {
    const { tiles } = card({ span: 'Bought', holdings: [held({ averagePrice: 100 }), held({ averagePrice: 120, purchaseDate: '2026-12-01' })] });
    // Paid 110 a share on average.
    expect(tiles.map((tile) => tile.since)).toEqual(['+20.0%']);
  });

  it('never prints a nought for a move or a price that was not read', () => {
    const { tiles } = card({ holdings: [held({ currentPrice: Number.NaN, marketValue: Number.NaN })], moveOf: () => null });
    expect(tiles[0]).toMatchObject({ since: 'No price', price: 'Not priced', day: 'Move not read', dayTone: 'flat' });
    expect(tiles[0]!.values).toBeUndefined();
  });

  it('keeps every tile with its price when the daily prices could not be read', () => {
    const { words, tiles } = card({ closes: null });
    expect(tiles[0]).toMatchObject({ since: 'No daily prices read', price: '$141.20', day: '+0.8% today' });
    expect(words).toEqual(['Over 1 week.']);
  });

  it('names a day other than today by its three letters, and gives a flat day no sign', () => {
    expect(card({ whenOf: () => 'on Wednesday' }).tiles[0]!.day).toBe('+0.8% on Wed');
    expect(card({ whenOf: () => 'last session' }).tiles[0]!.day).toBe('+0.8% last session');
    expect(card({ moveOf: () => 0.01 }).tiles[0]).toMatchObject({ day: '0.0% today', dayTone: 'flat' });
  });

  it('says a purchase date is missing where only since you bought needs one', () => {
    const undated = [held({ purchaseDate: undefined })];
    expect(card({ span: 'Bought', holdings: undated }).tiles[0]!.since).toBe('No purchase date');
    expect(card({ holdings: undated }).tiles[0]!.since).toBe('+10.0%');
  });
});
