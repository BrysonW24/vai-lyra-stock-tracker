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
    pricedOn: () => ({ day: '2026-12-23', open: false }),
    companyOf: () => undefined,
    hrefOf: () => undefined,
    ...patch,
  });

describe('a tile for each holding', () => {
  it('prints the change over the period, the price now and the day’s move', () => {
    const { words, tiles } = card({ companyOf: () => 'NVIDIA', hrefOf: () => '/tickers/NVDA' });
    // 120 a week ago to 132.
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({ symbol: 'NVDA', company: 'NVIDIA', since: '+10.0%', sinceTone: 'up', price: 'US$141.20', day: '+0.8% today', dayTone: 'up', slot: 0, href: '/tickers/NVDA' });
    expect(tiles[0]!.values!.map((point) => Math.round(point!))).toEqual([0, 5, 7, 10]);
    expect(words).toEqual(['Over 1 week, to Wed 23 Dec.', 'The dashed line is the price a week ago.']);
  });

  it('names the first and last day of each line it draws, and no days where there is no line', () => {
    // The week asked for, which this share has a close on at both ends.
    expect(card({}).tiles[0]!.days).toEqual({ from: '2026-12-16', to: '2026-12-23' });
    // Bought inside the week: the line starts on the day it was bought, and that is the day named.
    expect(card({ holdings: [held({ purchaseDate: '2026-12-18' })] }).tiles[0]!.days).toEqual({ from: '2026-12-18', to: '2026-12-23' });
    // Too short for a line, bought too recently, and prices not read: nothing is drawn, so no days are named.
    expect(card({ holdings: [held({ purchaseDate: '2026-12-21' })] }).tiles[0]!.days).toBeUndefined();
    expect(card({ holdings: [held({ purchaseDate: '2026-12-23' })] }).tiles[0]!.days).toBeUndefined();
    expect(card({ closes: null }).tiles[0]!.days).toBeUndefined();
    // Every tile with days has a line, and the other way round.
    for (const tile of card({ span: 'Bought' }).tiles) expect(tile.days !== undefined).toBe(tile.values !== undefined);
  });

  it('measures since you bought from the price paid', () => {
    const { words, tiles } = card({ span: 'Bought', holdings: [held({ averagePrice: 110 })] });
    // Paid 110, now 132.
    expect(tiles[0]!.since).toBe('+20.0%');
    expect(words).toEqual(['Since you bought, to Wed 23 Dec.', 'The dashed line is the price you paid.']);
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
    expect(tiles[0]).toMatchObject({ since: 'Bought Wed 23 Dec', note: 'Too recent for a line', sinceTone: 'flat', price: 'US$141.20', day: '+0.8% today' });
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
    // Too short to draw, but its percent is printed, so the card still says the day it runs to.
    expect(words).toEqual(['Over 1 week, to Wed 23 Dec.']);
  });

  it('needs no exchange rate, and one holding with no prices costs no other its line', () => {
    const holdings = [held({ symbol: 'CBA.AX', currency: 'AUD', currentPrice: 171.5 }), held({}), held({ symbol: 'BHP.AX', currency: 'AUD', currentPrice: 40 })];
    const { tiles } = card({ holdings, order: ['NVDA', 'CBA.AX', 'BHP.AX'], closes: { NVDA: nvda, 'CBA.AX': nvda, 'BHP.AX': null } });
    expect(tiles.map((tile) => [tile.symbol, tile.since, tile.price])).toEqual([
      ['NVDA', '+10.0%', 'US$141.20'],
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
    expect(tiles[0]).toMatchObject({ since: 'No daily prices read', price: 'US$141.20', day: '+0.8% today' });
    expect(words).toEqual(['Over 1 week.']);
  });

  it('names a day other than today by its three letters, and gives a flat day no sign', () => {
    expect(card({ whenOf: () => 'on Wednesday' }).tiles[0]!.day).toBe('+0.8% on Wed');
    // A move whose day is not known is not printed.
    expect(card({ whenOf: () => null, pricedOn: () => null }).tiles[0]).toMatchObject({ day: 'Day not known', dayTone: 'flat' });
    expect(card({ moveOf: () => 0.01 }).tiles[0]).toMatchObject({ day: '0.0% today', dayTone: 'flat' });
  });

  it('says a purchase date is missing where only since you bought needs one', () => {
    const undated = [held({ purchaseDate: undefined })];
    expect(card({ span: 'Bought', holdings: undated }).tiles[0]!.since).toBe('No purchase date');
    expect(card({ holdings: undated }).tiles[0]!.since).toBe('+10.0%');
  });

  it('gives the price its day when the move was not read', () => {
    expect(card({ moveOf: () => null }).tiles[0]).toMatchObject({ price: 'US$141.20', day: 'Price 23 Dec', dayTone: 'flat' });
    expect(card({ moveOf: () => null, pricedOn: () => ({ day: '2026-12-23', open: true }) }).tiles[0]!.day).toBe('Price today');
    expect(card({ moveOf: () => null, pricedOn: () => null }).tiles[0]!.day).toBe('Day not known');
    // Every line a tile can print under its price fits the 15 letters a small phone has room for.
    for (const tile of [card({ moveOf: () => -12.3, whenOf: () => 'on Wednesday' }), card({ moveOf: () => null }), card({ moveOf: () => null, pricedOn: () => null }), card({ moveOf: () => -12.3, whenOf: () => null })]) {
      expect(tile.tiles[0]!.day!.length).toBeLessThanOrEqual(15);
    }
  });

  it('says the day the percents run to, and both days when two markets end a day apart', () => {
    const cba = series([['2026-12-15', 100], ['2026-12-16', 101], ['2026-12-17', 102], ['2026-12-18', 103], ['2026-12-21', 104], ['2026-12-22', 105], ['2026-12-24', 106]]);
    const two = card({
      holdings: [held({}), held({ symbol: 'CBA.AX', currency: 'AUD' })],
      order: ['NVDA', 'CBA.AX'],
      closes: { NVDA: nvda, 'CBA.AX': cba },
    });
    expect(two.words[0]).toBe("Over 1 week, to 23 Dec or 24 Dec, each holding's last close.");
    // A line too short to draw still has a percent, so the card still says its day.
    const short = card({ holdings: [held({ purchaseDate: '2026-12-21' })] });
    expect(short.tiles[0]!.values).toBeUndefined();
    expect(short.words).toEqual(['Over 1 week, to Wed 23 Dec.']);
  });

  it('never calls a day still trading a close, and names every last day truly', () => {
    const cba = series([['2026-12-15', 100], ['2026-12-16', 101], ['2026-12-17', 102], ['2026-12-18', 103], ['2026-12-21', 104], ['2026-12-22', 105], ['2026-12-24', 106]]);
    const two = { holdings: [held({}), held({ symbol: 'CBA.AX', currency: 'AUD' })], order: ['NVDA', 'CBA.AX'] };
    // Sydney is trading on the 24th while New York closed on the 23rd.
    const open = { ...cba, lastDayFinished: false };
    expect(card({ ...two, closes: { NVDA: nvda, 'CBA.AX': open } }).words[0]).toBe("Over 1 week, to 23 Dec or 24 Dec, each holding's last price.");
    // Three holdings whose last days are the 22nd, 23rd and 24th.
    const halted = series([['2026-12-15', 50], ['2026-12-16', 51], ['2026-12-17', 52], ['2026-12-18', 53], ['2026-12-21', 54], ['2026-12-22', 55]]);
    const three = card({ holdings: [...two.holdings, held({ symbol: 'AMD' })], order: ['NVDA', 'CBA.AX', 'AMD'], closes: { NVDA: nvda, 'CBA.AX': cba, AMD: halted } });
    expect(three.words[0]).toBe("Over 1 week, to a day between 22 Dec and 24 Dec, each holding's last close.");
    // One day, with one of the two still trading on it.
    const sameDay = card({ ...two, closes: { NVDA: { ...nvda, lastDayFinished: false }, 'CBA.AX': series(nvda.dates.map((day, place) => [day, 100 + place] as [string, number])) } });
    expect(sameDay.words[0]).toBe('Over 1 week, to Wed 23 Dec, some still trading.');
    expect(card({ closes: { NVDA: { ...nvda, lastDayFinished: false } } }).words[0]).toBe('Over 1 week, to Wed 23 Dec so far.');
  });

  it('fits a move from more than a week ago, which has a date for its day', () => {
    const old = card({ moveOf: () => -12.3, whenOf: () => 'on Mon 14 Dec' }).tiles[0]!.day!;
    expect(old).toBe('-12.3% 14 Dec');
    expect(old.length).toBeLessThanOrEqual(15);
  });
});
