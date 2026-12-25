/** What Portfolio's pictures read: a line for each holding from its daily closes, an index line, and the day's pushes. */
import { describe, expect, it } from 'vitest';
import { dayPushes, holdingLines, indexLine, latestMove, LINE_SPANS, namesBySize, PERIOD_SPANS, rangeFor, timeWeightedLine } from '@/lib/portfolio-lines';
import type { IndexSeries } from '@/lib/portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, marketValue: 1500, currency: 'USD', purchaseDate: '2026-11-03', ...patch }) as PortfolioHolding;

const series = (rows: Array<[string, number]>): IndexSeries => ({ dates: rows.map(([day]) => day), closes: rows.map(([, close]) => close) });

/** Close to a figure, so a division is not failed on its last binary digit. */
const near = (values: Array<number | null>) => values.map((value) => (value === null ? null : Number(value.toFixed(6))));
const lineOf = (lines: NonNullable<ReturnType<typeof holdingLines>>, symbol: string) => lines.lines.find((line) => line.symbol === symbol)!;

describe('a line for each holding over a fixed period', () => {
  const nvda = series([['2026-11-20', 90], ['2026-11-23', 100], ['2026-12-08', 120], ['2026-12-23', 138]]);

  it('is the change from the close on the first day, one month back from the last close', () => {
    const lines = holdingLines([held({})], { NVDA: nvda }, 1.5, '1M')!;
    // 23 November is the day a month back and has a close, so the close of 20 November is not on the picture.
    expect(lines.days).toEqual(['2026-11-23', '2026-12-08', '2026-12-23']);
    expect(lines.lines).toHaveLength(1);
    expect(near(lines.lines[0]!.points)).toEqual([0, 20, 38]);
    expect(lines.lines[0]).toMatchObject({ symbol: 'NVDA', base: 100 });
    expect(lines.lines[0]!.changePct).toBeCloseTo(38, 6);
    expect(lines.leftOut).toEqual([]);
  });

  it('reads a week as seven days and a year as twelve months', () => {
    const week = series([['2026-12-15', 95], ['2026-12-16', 100], ['2026-12-21', 104], ['2026-12-23', 110]]);
    expect(holdingLines([held({})], { NVDA: week }, 1.5, '1W')!.days).toEqual(['2026-12-16', '2026-12-21', '2026-12-23']);
    const year = series([['2025-12-22', 40], ['2025-12-23', 50], ['2026-06-01', 75], ['2026-12-23', 100]]);
    const lines = holdingLines([held({ purchaseDate: '2025-01-06' })], { NVDA: year }, 1.5, '1Y')!;
    expect(lines.days).toEqual(['2025-12-23', '2026-06-01', '2026-12-23']);
    expect(near(lines.lines[0]!.points)).toEqual([0, 50, 100]);
  });

  it('measures a month back to the last day of a shorter month', () => {
    const march = series([['2026-02-27', 99], ['2026-02-28', 100], ['2026-03-16', 104], ['2026-03-31', 110]]);
    const lines = holdingLines([held({ purchaseDate: '2026-01-05' })], { NVDA: march }, 1.5, '1M')!;
    expect(lines.days).toEqual(['2026-02-28', '2026-03-16', '2026-03-31']);
    expect(near(lines.lines[0]!.points)).toEqual([0, 4, 10]);
  });

  it('measures from the last close before a period that starts on a weekend', () => {
    // Sunday 22 November is a month back from Tuesday 22 December, so the Friday close is the start.
    const weekend = series([['2026-11-19', 80], ['2026-11-20', 100], ['2026-11-23', 110], ['2026-12-22', 121]]);
    const lines = holdingLines([held({})], { NVDA: weekend }, 1.5, '1M')!;
    expect(lines.days).toEqual(['2026-11-20', '2026-11-23', '2026-12-22']);
    // Monday's 10% is in the figure: 100 to 121, and not 110 to 121.
    expect(near(lines.lines[0]!.points)).toEqual([0, 10, 21]);
    expect(lines.lines[0]).toMatchObject({ base: 100, from: '2026-11-20', late: null });
  });

  it('measures from the last close before a period that starts on a holiday', () => {
    // A week back from Friday 1 January 2027 is Christmas Day, when neither market trades.
    const christmas = series([['2026-12-23', 90], ['2026-12-24', 100], ['2026-12-28', 105], ['2027-01-01', 110]]);
    const lines = holdingLines([held({})], { NVDA: christmas }, 1.5, '1W')!;
    expect(lines.days).toEqual(['2026-12-24', '2026-12-28', '2027-01-01']);
    expect(near(lines.lines[0]!.points)).toEqual([0, 5, 10]);
    expect(near(indexLine(christmas, lines.days)!.points)).toEqual([0, 5, 10]);
  });

  it('starts each market on its own last close when only one of them was shut', () => {
    // A week back from Monday 4 January is Monday 28 December: New York traded, Sydney was shut from Christmas Eve on.
    const nyse = series([['2026-12-24', 98], ['2026-12-28', 100], ['2027-01-04', 104]]);
    const asx = series([['2026-12-24', 50], ['2026-12-29', 51], ['2027-01-04', 55]]);
    const lines = holdingLines([held({}), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 100 })], { NVDA: nyse, 'BHP.AX': asx }, 1.5, '1W')!;
    expect(lines.days).toEqual(['2026-12-28', '2026-12-29', '2027-01-04']);
    expect(near(lineOf(lines, 'NVDA').points)).toEqual([0, 0, 4]);
    expect(near(lineOf(lines, 'BHP.AX').points)).toEqual([0, 2, 10]);
    expect(lineOf(lines, 'BHP.AX').late).toBeNull();
  });

  it('starts a share bought inside the period on the day it was bought, and says so', () => {
    const lines = holdingLines([held({ purchaseDate: '2026-12-08', averagePrice: 125 })], { NVDA: nvda }, 1.5, '1M')!;
    // The whole month stays on the axis, so the line is not stretched back over days it was not held.
    expect(lines.days).toEqual(['2026-11-23', '2026-12-08', '2026-12-23']);
    // From that day's close of 120, not from the 125 paid.
    expect(near(lines.lines[0]!.points)).toEqual([null, 0, 15]);
    expect(lines.lines[0]).toMatchObject({ base: 120, from: '2026-12-08', late: 'bought' });
  });

  it('starts a share bought twice on its first purchase, and draws the whole period when a purchase has no day', () => {
    const lots = [held({ purchaseDate: '2026-12-08' }), held({ purchaseDate: '2026-11-03' })];
    expect(holdingLines(lots, { NVDA: nvda }, 1.5, '1M')!.lines[0]).toMatchObject({ from: '2026-11-23', late: null });
    const unsure = [held({ purchaseDate: '2026-12-08' }), held({ purchaseDate: null })];
    expect(holdingLines(unsure, { NVDA: nvda }, 1.5, '1M')!.lines[0]).toMatchObject({ from: '2026-11-23', late: null });
  });

  it('has no line for a share bought on the last day read, or after it', () => {
    for (const purchaseDate of ['2026-12-23', '2026-12-24']) {
      const lines = holdingLines([held({ purchaseDate })], { NVDA: nvda }, 1.5, '1M')!;
      expect(lines.lines).toEqual([]);
      expect(lines.leftOut).toEqual([{ symbol: 'NVDA', reason: 'new' }]);
    }
  });

  it('gives each line its own last close, since two markets can end a day apart', () => {
    const asx = series([['2026-11-23', 40], ['2026-12-23', 41], ['2026-12-24', 42]]);
    const lines = holdingLines([held({}), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 100 })], { NVDA: nvda, 'BHP.AX': asx }, 1.5, '1M')!;
    expect(lineOf(lines, 'NVDA').to).toBe('2026-12-23');
    expect(lineOf(lines, 'BHP.AX').to).toBe('2026-12-24');
  });

  it('carries a share across a day only the other market traded on', () => {
    // 24 December: Sydney traded, New York had not yet.
    const bhp = series([['2026-12-21', 40], ['2026-12-22', 41], ['2026-12-23', 41], ['2026-12-24', 42]]);
    const amd = series([['2026-12-21', 200], ['2026-12-22', 210], ['2026-12-23', 220]]);
    const lines = holdingLines([held({ symbol: 'AMD' }), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 420 })], { AMD: amd, 'BHP.AX': bhp }, 1.5, '1W')!;
    expect(lines.days).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
    expect(near(lineOf(lines, 'AMD').points)).toEqual([0, 5, 10, 10]);
    expect(near(lineOf(lines, 'BHP.AX').points)).toEqual([0, 2.5, 2.5, 5]);
  });

  it('starts a share listed part way through on its own first close, and carries that day', () => {
    const fresh = series([['2026-12-08', 50], ['2026-12-23', 60]]);
    // No purchase day saved, as a broker file brings it, so only its prices say when it starts.
    const lines = holdingLines([held({}), held({ symbol: 'NEW', marketValue: 600, purchaseDate: null })], { NVDA: nvda, NEW: fresh }, 1.5, '1M')!;
    expect(near(lineOf(lines, 'NEW').points)).toEqual([null, 0, 20]);
    expect(lineOf(lines, 'NEW')).toMatchObject({ base: 50, from: '2026-12-08', late: 'listed' });
    expect(lineOf(lines, 'NVDA')).toMatchObject({ from: '2026-11-23', late: null });
  });

  it('gives every holding a line, the largest first, with the lots of one share added together', () => {
    const flat = series([['2026-11-23', 100], ['2026-12-23', 110]]);
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const book = names.map((symbol, place) => held({ symbol, marketValue: 1000 + place * 1000 }));
    const lines = holdingLines(book, Object.fromEntries(names.map((symbol) => [symbol, flat])), 1.5, '1M')!;
    expect(lines.lines.map((line) => line.symbol)).toEqual(['H', 'G', 'F', 'E', 'D', 'C', 'B', 'A']);

    const lots = [held({ symbol: 'SMALL', marketValue: 900 }), held({ symbol: 'SMALL', marketValue: 900 }), held({ symbol: 'MID', marketValue: 1200 })];
    expect(holdingLines(lots, { SMALL: flat, MID: flat }, 1.5, '1M')!.lines.map((line) => line.symbol)).toEqual(['SMALL', 'MID']);
  });

  it('orders a US share against an Australian one in one currency', () => {
    const flat = series([['2026-11-23', 100], ['2026-12-23', 110]]);
    // 1,000 US dollars is 1,500 Australian at 1.5, so it is the larger of the two.
    const book = [held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 1200 }), held({ marketValue: 1000 })];
    expect(holdingLines(book, { NVDA: flat, 'BHP.AX': flat }, 1.5, '1M')!.lines.map((line) => line.symbol)).toEqual(['NVDA', 'BHP.AX']);
  });
});

describe('a line for each holding since it was bought', () => {
  const nvda = series([['2026-10-30', 95], ['2026-11-03', 102], ['2026-12-01', 118], ['2026-12-23', 138]]);
  const bhp = series([['2026-03-02', 41], ['2026-11-03', 44], ['2026-12-23', 42]]);

  it('starts each line on its own purchase day and measures it from the price paid', () => {
    const book = [held({}), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 420, averagePrice: 40, purchaseDate: '2026-03-02' })];
    const lines = holdingLines(book, { NVDA: nvda, 'BHP.AX': bhp }, 1.5, 'Bought')!;
    expect(lines.days).toEqual(['2026-03-02', '2026-10-30', '2026-11-03', '2026-12-01', '2026-12-23']);
    expect(lineOf(lines, 'BHP.AX').base).toBe(40);
    expect(near(lineOf(lines, 'BHP.AX').points)).toEqual([2.5, 2.5, 10, 10, 5]);
    // NVDA was not held before 3 November, and its line is against the 100 paid, not that day's close of 102.
    expect(lineOf(lines, 'NVDA').base).toBe(100);
    expect(near(lineOf(lines, 'NVDA').points)).toEqual([null, null, 2, 18, 38]);
  });

  it('measures a share bought twice from the average price paid, starting on the first purchase', () => {
    // 10 at 100 and 30 at 120 is 4,600 for 40 shares: 115 each.
    const lots = [held({}), held({ quantity: 30, averagePrice: 120, purchaseDate: '2026-12-01' })];
    const lines = holdingLines(lots, { NVDA: nvda }, 1.5, 'Bought')!;
    expect(lines.days).toEqual(['2026-11-03', '2026-12-01', '2026-12-23']);
    expect(lines.lines[0]!.base).toBe(115);
    expect(lines.lines[0]!.changePct).toBeCloseTo(20, 6);
  });

  it('leaves out a share with no purchase day, no cost saved or an unchecked split, and still draws its fixed periods', () => {
    const book = [
      held({}),
      held({ symbol: 'NODATE', purchaseDate: null }),
      held({ symbol: 'NOCOST', averagePrice: 0 }),
      held({ symbol: 'SPLIT', splitCheck: 'failed' }),
      held({ symbol: 'WAIT', splitCheck: 'pending' }),
    ];
    const closes = { NVDA: nvda, NODATE: nvda, NOCOST: nvda, SPLIT: nvda, WAIT: nvda };
    const bought = holdingLines(book, closes, 1.5, 'Bought')!;
    expect(bought.lines.map((line) => line.symbol)).toEqual(['NVDA']);
    expect(bought.leftOut).toEqual([
      { symbol: 'NOCOST', reason: 'cost' },
      { symbol: 'NODATE', reason: 'date' },
      { symbol: 'SPLIT', reason: 'split' },
      { symbol: 'WAIT', reason: 'checking' },
    ]);
    expect(holdingLines(book, closes, 1.5, '1M')!.lines).toHaveLength(5);
  });

  it('leaves out a share bought well before the first price read, and not one bought days before it', () => {
    // The first close read is 30 October 2026.
    const early = holdingLines([held({ purchaseDate: '2021-05-03' })], { NVDA: nvda }, 1.5, 'Bought')!;
    expect(early.lines).toEqual([]);
    expect(early.leftOut).toEqual([{ symbol: 'NVDA', reason: 'early' }]);
    // An allotment a week before the first day of trading is still that share's own line.
    expect(holdingLines([held({ purchaseDate: '2026-10-23' })], { NVDA: nvda }, 1.5, 'Bought')!.lines[0]).toMatchObject({ from: '2026-10-30', base: 100 });
  });
});

describe('one figure since bought, the chart and the list', () => {
  const closes = series([['2026-03-02', 41], ['2026-12-22', 44], ['2026-12-23', 45]]);
  // 100 shares at 40 is 4,000, and 100 to buy them is 4,100: 41 each. The row's price is 45.10, so they are worth 4,510.
  // 4,510 over 4,100 is 1.10, a gain of 10%. Without the fee it would read 12.75%, and on the last close 9.8%.
  const bhp = (patch: Partial<PortfolioHolding> = {}) =>
    held({ symbol: 'BHP.AX', currency: 'AUD', quantity: 100, averagePrice: 40, brokerageFee: 100, marketValue: 4510, purchaseDate: '2026-03-02', priceBarDay: '2026-12-23', ...patch });
  const bought = (book: PortfolioHolding[]) => holdingLines(book, { 'BHP.AX': closes }, null, 'Bought')!;

  it('counts the buying fee in what was paid, and ends on the price the row shows', () => {
    const line = bought([bhp()]).lines[0]!;
    expect(line.base).toBe(41);
    // 41 is what was paid; 44 is 3 more, 7.317%.
    expect(near(line.points)).toEqual([0, 7.317073, 10]);
    expect(line.to).toBe('2026-12-23');
  });

  it('adds the day of a price newer than the last close', () => {
    const lines = bought([bhp({ priceBarDay: '2026-12-24', priceFinal: false })]);
    expect(lines.days).toEqual(['2026-03-02', '2026-12-22', '2026-12-23', '2026-12-24']);
    // The close of the 23rd stays a point of its own: 45 over 41.
    expect(near(lines.lines[0]!.points)).toEqual([0, 7.317073, 9.756098, 10]);
    expect(lines.lines[0]).toMatchObject({ to: '2026-12-24', lastDayOpen: true });
  });

  it('ends on an older price\'s own day, not on a later close', () => {
    const lines = bought([bhp({ marketValue: 4305, priceBarDay: '2026-12-22' })]);
    // 4,305 over 4,100 is 5%.
    expect(near(lines.lines[0]!.points)).toEqual([0, 5]);
    expect(lines.lines[0]!.to).toBe('2026-12-22');
  });

  it('reads the day off the price\'s own time on its exchange', () => {
    // 05:10 on the 23rd in London is 4:10pm in Sydney: the session of the 23rd.
    expect(bought([bhp({ priceBarDay: undefined, priceAsOf: '2026-12-23T05:10:00Z' })]).lines[0]).toMatchObject({ to: '2026-12-23', changePct: expect.closeTo(10, 6) });
  });

  it('adds the fees of every purchase', () => {
    // 4,100 and 60 at 45 with 100 to buy them, 2,800: 6,900 for 160 shares. At 45.10 they are worth 7,216, up 4.5797%.
    const line = bought([bhp(), bhp({ quantity: 60, averagePrice: 45, marketValue: 2706, purchaseDate: '2026-12-22' })]).lines[0]!;
    expect(line.changePct).toBeCloseTo((316 / 6900) * 100, 6);
  });

  it('keeps the daily closes when no day came with the price', () => {
    expect(near(bought([bhp({ priceBarDay: undefined })]).lines[0]!.points)).toEqual([0, 7.317073, 9.756098]);
  });

  it('says a share bought on its last price\'s day is too new for a line, not that its prices could not be read', () => {
    const lines = bought([bhp({ purchaseDate: '2026-12-23' })]);
    expect(lines.lines).toEqual([]);
    expect(lines.leftOut).toEqual([{ symbol: 'BHP.AX', reason: 'new' }]);
  });

  it('leaves a week, a month and a year on daily closes, with no fee in them', () => {
    const line = holdingLines([bhp()], { 'BHP.AX': closes }, null, '1W')!.lines[0]!;
    // Measured from 2 March, the last close on or before the day a week back: 45 over 41.
    expect(line.base).toBe(41);
    expect(line.changePct).toBeCloseTo((4 / 41) * 100, 6);
  });
});

describe('what the lines leave out', () => {
  const nvda = series([['2026-11-23', 100], ['2026-12-23', 138]]);

  it('names a holding with no closes, no price, or a currency with no rate here', () => {
    const book = [held({}), held({ symbol: 'NOBARS' }), held({ symbol: 'UNPRICED', marketValue: Number.NaN }), held({ symbol: 'VOD.L', currency: 'GBP' })];
    const lines = holdingLines(book, { NVDA: nvda, NOBARS: null, UNPRICED: nvda, 'VOD.L': nvda }, 1.5, '1M')!;
    expect(lines.lines.map((line) => line.symbol)).toEqual(['NVDA']);
    expect(lines.leftOut).toEqual([
      { symbol: 'UNPRICED', reason: 'price' },
      { symbol: 'VOD.L', reason: 'rate' },
      { symbol: 'NOBARS', reason: 'closes' },
    ]);
  });

  it('gives the split, not a missing price, as the reason for a share count that is unclear', () => {
    const book = [held({}), held({ symbol: 'AMD', marketValue: Number.NaN, purchaseDate: undefined, splitUnclear: true })];
    const out = { symbol: 'AMD', reason: 'unclear' };
    expect(holdingLines(book, { NVDA: nvda, AMD: nvda }, 1.5, '1M')!.leftOut).toEqual([out]);
    expect(timeWeightedLine(book, { NVDA: nvda, AMD: nvda }, null, 1.5, '1M')!.leftOut).toEqual([{ ...out, partly: false }]);
    // Alone, there is no line to draw and nothing to say here, as with a price not read.
    expect(timeWeightedLine(book.slice(1), { AMD: nvda }, null, 1.5, '1M')).toBeNull();
  });

  it('leaves out a US share when there is no rate, and keeps the Australian one', () => {
    const bhp = series([['2026-11-23', 40], ['2026-12-23', 42]]);
    const lines = holdingLines([held({}), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 420 })], { NVDA: nvda, 'BHP.AX': bhp }, null, '1M')!;
    expect(lines.lines.map((line) => line.symbol)).toEqual(['BHP.AX']);
    expect(lines.leftOut).toEqual([{ symbol: 'NVDA', reason: 'rate' }]);
  });

  it('leaves out a share with no close inside the period, instead of a flat line at its old price', () => {
    const gone = series([['2025-01-02', 10], ['2025-01-03', 11]]);
    // Whether the purchase is before its last price or long after it, the prices had stopped: it is not a recent purchase.
    for (const purchaseDate of ['2024-06-03', '2026-11-03', null]) {
      const lines = holdingLines([held({}), held({ symbol: 'GONE', marketValue: 100, purchaseDate })], { NVDA: nvda, GONE: gone }, 1.5, '1M')!;
      expect(lines.lines.map((line) => line.symbol)).toEqual(['NVDA']);
      expect(lines.leftOut).toEqual([{ symbol: 'GONE', reason: 'closes' }]);
    }
  });

  it('says which lines end on a day still trading, so the screen does not call that figure a close', () => {
    const book = [held({}), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 900 })];
    const trading = { ...series([['2026-11-23', 40], ['2026-12-24', 42]]), lastDayFinished: false };
    const lines = holdingLines(book, { NVDA: { ...nvda, lastDayFinished: true }, 'BHP.AX': trading }, 1.5, '1M')!;
    expect(lineOf(lines, 'BHP.AX').lastDayOpen).toBe(true);
    expect(lineOf(lines, 'NVDA').lastDayOpen).toBe(false);
    // A series with no word on its last day is not called open.
    expect(holdingLines([held({})], { NVDA: nvda }, 1.5, '1M')!.lines[0]!.lastDayOpen).toBe(false);
  });

  it('draws nothing when no holding can be drawn', () => {
    expect(holdingLines([], {}, 1.5, '1M')).toBeNull();
    expect(holdingLines([held({})], {}, 1.5, '1M')).toBeNull();
    expect(holdingLines([held({})], { NVDA: series([['2026-12-23', 138]]) }, 1.5, '1M')).toBeNull();
  });
});

describe('an index over the same days', () => {
  const sp500 = series([['2026-11-20', 4900], ['2026-11-23', 5000], ['2026-12-08', 5250], ['2026-12-23', 5550]]);

  it('is the change from the first day drawn, carried across a day it did not trade', () => {
    const line = indexLine(sp500, ['2026-11-23', '2026-12-08', '2026-12-23', '2026-12-24'])!;
    expect(near(line.points)).toEqual([0, 5, 11, 11]);
    expect(line.base).toBe(5000);
    expect(line.changePct).toBeCloseTo(11, 6);
  });

  it('is not drawn when it was not read, or for fewer than two days', () => {
    expect(indexLine(null, ['2026-11-23', '2026-12-23'])).toBeNull();
    expect(indexLine(sp500, ['2026-12-23'])).toBeNull();
  });

  it('asks for closes that reach back past the start of every period', () => {
    // A year of closes starts the day after the day a year is measured from, so the year asks for the longer read.
    expect(LINE_SPANS.map((span) => [span, rangeFor(span)])).toEqual([['1W', '1y'], ['1M', '1y'], ['1Y', '5y'], ['Bought', '5y']]);
  });
});

describe('what moved the book on the day', () => {
  const move = (percents: Record<string, number | null>) => (holding: PortfolioHolding) => percents[holding.symbol] ?? null;

  it('gives each holding its part of the move in percentage points, the largest lift first', () => {
    // NVDA was 1000 and is 1100 US dollars: 1500 then 1650 Australian. BHP was 1500 and is 1470.
    const book = [held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 1470 }), held({ marketValue: 1100 })];
    const result = dayPushes(book, move({ NVDA: 10, 'BHP.AX': -2 }), 1.5)!;
    expect(result.pushes.map((push) => push.symbol)).toEqual(['NVDA', 'BHP.AX']);
    expect(result.pushes[0]!.points).toBeCloseTo(5, 6);
    expect(result.pushes[1]!.points).toBeCloseTo(-1, 6);
    // The pushes add to the book's move: 3000 to 3120.
    expect(result.totalPct).toBeCloseTo(4, 6);
    // The same in Australian dollars, each holding's and the book's.
    expect(result.pushes.map((push) => Number(push.money.toFixed(6)))).toEqual([150, -30]);
    expect(result.totalMoney).toBeCloseTo(120, 6);
    expect(result.leftOut).toEqual([]);
  });

  it('adds the lots of one share into one push', () => {
    const result = dayPushes([held({ marketValue: 550 }), held({ marketValue: 550 })], move({ NVDA: 10 }), 1.5)!;
    expect(result.pushes).toHaveLength(1);
    expect(result.pushes[0]!.points).toBeCloseTo(10, 6);
  });

  it('names a holding with no move read instead of counting it as unmoved', () => {
    const book = [held({ marketValue: 1100 }), held({ symbol: 'AMD', marketValue: 5000 }), held({ symbol: 'VOD.L', currency: 'GBP' })];
    const result = dayPushes(book, move({ NVDA: 10, AMD: null, 'VOD.L': 3 }), 1.5)!;
    // AMD's 5000 is not in the sum, so NVDA's push is its own whole move.
    expect(result.pushes).toEqual([{ symbol: 'NVDA', points: expect.closeTo(10, 6), money: expect.closeTo(150, 6) }]);
    expect(result.leftOut).toEqual(['AMD', 'VOD.L']);
  });

  it('has no figure when no holding has a move', () => {
    expect(dayPushes([held({})], move({ NVDA: null }), 1.5)).toBeNull();
    expect(dayPushes([], move({}), 1.5)).toBeNull();
  });

  it('reads an index move from its last two closes, with the day it is for', () => {
    const closes = series([['2026-12-21', 5000], ['2026-12-22', 5500], ['2026-12-23', 5522]]);
    expect(latestMove(closes)).toEqual({ changePct: expect.closeTo(0.4, 6), session: '2026-12-23', finished: true });
    // While that session is still trading the move is of the day so far, and says so.
    expect(latestMove({ ...closes, lastDayFinished: false })).toMatchObject({ session: '2026-12-23', finished: false });
    expect(latestMove(series([['2026-12-23', 5522]]))).toBeNull();
    expect(latestMove(null)).toBeNull();
  });
});

describe('the order a page gives colours in', () => {
  const nvda = series([['2026-11-20', 90], ['2026-11-23', 100], ['2026-12-08', 120], ['2026-12-23', 138]]);

  it('is every holding once, the largest first, then the names with no worth known', () => {
    const book = [held({ marketValue: 100 }), held({ symbol: 'CBA.AX', currency: 'AUD', marketValue: 900 }), held({ symbol: 'AMD', marketValue: Number.NaN }), held({ marketValue: 100 })];
    // 200 US dollars at 1.5 is 300 Australian dollars, under CBA's 900.
    expect(namesBySize(book, 1.5)).toEqual(['CBA.AX', 'NVDA', 'AMD']);
  });

  it('needs no exchange rate for a book in one currency, so its lines still draw', () => {
    const book = [held({ marketValue: 100 }), held({ symbol: 'AMD', marketValue: 900 })];
    expect(namesBySize(book, null)).toEqual(['AMD', 'NVDA']);
    const lines = holdingLines(book, { NVDA: nvda, AMD: nvda }, null, '1M')!;
    expect(lines.lines.map((line) => line.symbol)).toEqual(['AMD', 'NVDA']);
    expect(lines.leftOut).toEqual([]);
  });

  it('still leaves the US dollar shares out of a book in two currencies when the rate was not read', () => {
    const book = [held({}), held({ symbol: 'CBA.AX', currency: 'AUD' })];
    const lines = holdingLines(book, { NVDA: nvda, 'CBA.AX': nvda }, null, '1M')!;
    expect(lines.lines.map((line) => line.symbol)).toEqual(['CBA.AX']);
    expect(lines.leftOut).toEqual([{ symbol: 'NVDA', reason: 'rate' }]);
  });
});

describe('your holdings over a period as one line, time weighted', () => {
  const DAYS = ['2026-12-21', '2026-12-22', '2026-12-23'] as const;
  const over = (closes: [number, number, number]) => series(closes.map((close, place) => [DAYS[place]!, close] as [string, number]));
  const before = { purchaseDate: '2026-01-05' };

  it('is the share\'s own change when one holding was held all period', () => {
    const nvda = series([['2026-11-20', 90], ['2026-11-23', 100], ['2026-12-08', 120], ['2026-12-23', 138]]);
    const line = timeWeightedLine([held(before)], { NVDA: nvda }, null, 1.5, '1M')!;
    expect(line.days).toEqual(['2026-11-23', '2026-12-08', '2026-12-23']);
    expect(near(line.points)).toEqual([0, 20, 38]);
    expect(line.changePct).toBeCloseTo(38, 6);
    expect(line).toMatchObject({ span: '1M', from: '2026-11-23', index: null, leftOut: [], lastDayOpen: false });
  });

  it('measures a period that starts on a weekend or a holiday from the last close before it, on both sides', () => {
    // Sunday 22 November is a month back from Tuesday 22 December. Monday's move is in both lines.
    const share = series([['2026-11-19', 80], ['2026-11-20', 100], ['2026-11-23', 110], ['2026-12-22', 121]]);
    const index = series([['2026-11-20', 1000], ['2026-11-23', 1010], ['2026-12-22', 1020]]);
    const weekend = timeWeightedLine([held(before)], { NVDA: share }, index, 1.5, '1M')!;
    expect(weekend.days).toEqual(['2026-11-20', '2026-11-23', '2026-12-22']);
    expect(near(weekend.points)).toEqual([0, 10, 21]);
    expect(near(weekend.index!.points)).toEqual([0, 1, 2]);
    // Christmas Day is a week back from Friday 1 January.
    const christmas = series([['2026-12-23', 90], ['2026-12-24', 100], ['2026-12-28', 105], ['2027-01-01', 110]]);
    const holiday = timeWeightedLine([held(before)], { NVDA: christmas }, null, 1.5, '1W')!;
    expect(holiday).toMatchObject({ days: ['2026-12-24', '2026-12-28', '2027-01-01'], from: '2026-12-24' });
    expect(near(holiday.points)).toEqual([0, 5, 10]);
  });

  it('weighs each holding by what it was worth at the close before', () => {
    // NVDA is worth 1,000 and CBA 3,000, so NVDA's 10% moves the book 2.5% and CBA's 10% the rest of the way to 10%.
    const book = [held(before), held({ ...before, symbol: 'CBA.AX', currency: 'AUD' })];
    const line = timeWeightedLine(book, { NVDA: over([100, 110, 110]), 'CBA.AX': over([300, 300, 330]) }, null, 1, '1W')!;
    expect(near(line.points)).toEqual([0, 2.5, 10]);
  });

  it('does not count money put in as a gain', () => {
    // 5,000 of CBA is bought on the second day. The book is worth six times as much, and the line has not moved.
    const book = [held(before), held({ symbol: 'CBA.AX', currency: 'AUD', quantity: 100, purchaseDate: DAYS[1] })];
    const flat = timeWeightedLine(book, { NVDA: over([100, 100, 100]), 'CBA.AX': over([50, 50, 50]) }, null, 1, '1W')!;
    expect(near(flat.points)).toEqual([0, 0, 0]);
    expect(flat.changePct).toBeCloseTo(0, 6);
  });

  it('counts a purchase from the close of the day it was made', () => {
    // CBA doubled on the day it was bought: that was before it was held, so it is not in the line.
    // The next day it rises 10% as 5,000 of a 6,000 book.
    const book = [held(before), held({ symbol: 'CBA.AX', currency: 'AUD', quantity: 100, purchaseDate: DAYS[1] })];
    const line = timeWeightedLine(book, { NVDA: over([100, 100, 100]), 'CBA.AX': over([25, 50, 55]) }, null, 1, '1W')!;
    expect(near(line.points)).toEqual([0, 0, Number(((500 / 6000) * 100).toFixed(6))]);
    expect(line.leftOut).toEqual([]);
  });

  it('counts a second purchase of the same share from its own day', () => {
    // 10 shares held all week, 30 more bought on the second day: 10% then 10% is 21%, whatever was paid in.
    const book = [held(before), held({ quantity: 30, purchaseDate: DAYS[1] })];
    const line = timeWeightedLine(book, { NVDA: over([100, 110, 121]) }, null, 1.5, '1W')!;
    expect(near(line.points)).toEqual([0, 10, 21]);
  });

  it('starts both lines on the first day a holding was held', () => {
    const index = over([100, 110, 121]);
    const line = timeWeightedLine([held({ purchaseDate: DAYS[1] })], { NVDA: over([80, 100, 105]) }, index, 1.5, '1W')!;
    expect(line.from).toBe(DAYS[1]);
    expect(near(line.points)).toEqual([null, 0, 5]);
    // The index is measured from that day too, not from the start of the week.
    expect(near(line.index!.points)).toEqual([null, 0, 10]);
    expect(line.index!.changePct).toBeCloseTo(10, 6);
  });

  it('measures the index over the same days as the holdings', () => {
    const index = series([['2026-12-18', 90], [DAYS[0], 100], [DAYS[1], 102], [DAYS[2], 104]]);
    const line = timeWeightedLine([held(before)], { NVDA: over([100, 110, 121]) }, index, 1.5, '1W')!;
    expect(near(line.index!.points)).toEqual([0, 2, 4]);
    expect(timeWeightedLine([held(before)], { NVDA: over([100, 110, 121]) }, null, 1.5, '1W')!.index).toBeNull();
  });

  it('leaves out a holding with no purchase day, and names it: the days it was held are not known', () => {
    const book = [held(before), held({ symbol: 'AMD', quantity: 1000, purchaseDate: undefined })];
    const line = timeWeightedLine(book, { NVDA: over([100, 110, 121]), AMD: over([100, 50, 25]) }, null, 1.5, '1W')!;
    expect(near(line.points)).toEqual([0, 10, 21]);
    expect(line.leftOut).toEqual([{ symbol: 'AMD', reason: 'date', partly: false }]);
    // With nothing else held there is no line, and the reason is still given.
    const alone = timeWeightedLine([held({ purchaseDate: undefined })], { NVDA: over([100, 110, 121]) }, null, 1.5, '1W')!;
    expect(alone).toMatchObject({ changePct: null, from: null, leftOut: [{ symbol: 'NVDA', reason: 'date', partly: false }] });
  });

  it('says a share is partly in the line when only one of its purchases has a day', () => {
    const book = [held(before), held({ purchaseDate: undefined })];
    const line = timeWeightedLine(book, { NVDA: over([100, 110, 121]) }, null, 1.5, '1W')!;
    expect(near(line.points)).toEqual([0, 10, 21]);
    expect(line.leftOut).toEqual([{ symbol: 'NVDA', reason: 'date', partly: true }]);
  });

  it('leaves out a holding whose share count is in doubt after a split, so it cannot weigh the line wrongly', () => {
    // A 10 for 1 split not yet counted: 1 share saved where there are 10, so its 10% would be weighed at a tenth.
    const book = [held(before), held({ ...before, symbol: 'AMD', splitCheck: 'failed' }), held({ ...before, symbol: 'MU', splitCheck: 'pending' })];
    const line = timeWeightedLine(book, { NVDA: over([100, 100, 100]), AMD: over([100, 110, 121]), MU: over([100, 110, 121]) }, null, 1.5, '1W')!;
    expect(near(line.points)).toEqual([0, 0, 0]);
    expect(line.leftOut).toEqual([{ symbol: 'AMD', reason: 'split', partly: false }, { symbol: 'MU', reason: 'checking', partly: false }]);
  });

  it('names a purchase dated after the last close read, beside the holdings that are in the line', () => {
    const book = [held(before), held({ symbol: 'AMD', purchaseDate: '2026-12-24' })];
    const line = timeWeightedLine(book, { NVDA: over([100, 110, 121]), AMD: over([50, 60, 70]) }, null, 1.5, '1W')!;
    expect(near(line.points)).toEqual([0, 10, 21]);
    expect(line.leftOut).toEqual([{ symbol: 'AMD', reason: 'new', partly: false }]);
  });

  it('names each holding that is not in the line, with why', () => {
    const book = [
      held(before),
      held({ ...before, symbol: 'AMD', marketValue: Number.NaN }),
      held({ ...before, symbol: 'VOD.L', currency: 'GBP' }),
      held({ ...before, symbol: 'MU' }),
      held({ symbol: 'WES.AX', currency: 'AUD', purchaseDate: DAYS[2] }),
    ];
    const closes = { NVDA: over([100, 110, 121]), AMD: over([10, 11, 12]), 'VOD.L': over([70, 71, 72]), MU: null, 'WES.AX': over([60, 70, 71]) };
    const line = timeWeightedLine(book, closes, null, 1.5, '1W')!;
    expect(line.leftOut).toEqual([
      { symbol: 'AMD', reason: 'price', partly: false },
      { symbol: 'VOD.L', reason: 'rate', partly: false },
      { symbol: 'MU', reason: 'closes', partly: false },
      { symbol: 'WES.AX', reason: 'new', partly: false },
    ]);
    // What is left is NVDA alone.
    expect(near(line.points)).toEqual([0, 10, 21]);
  });

  it('needs no rate for a book in one currency', () => {
    const line = timeWeightedLine([held(before), held({ ...before, symbol: 'AMD' })], { NVDA: over([100, 110, 110]), AMD: over([100, 100, 100]) }, null, null, '1W')!;
    expect(near(line.points)).toEqual([0, 5, 5]);
    expect(line.leftOut).toEqual([]);
  });

  it('weighs two currencies at the one rate', () => {
    // 1,000 US dollars at 1.5 is 1,500 Australian dollars, the same as the CBA holding: half the book each.
    const book = [held(before), held({ ...before, symbol: 'CBA.AX', currency: 'AUD', quantity: 15 })];
    const line = timeWeightedLine(book, { NVDA: over([100, 110, 110]), 'CBA.AX': over([100, 100, 100]) }, null, 1.5, '1W')!;
    expect(near(line.points)).toEqual([0, 5, 5]);
  });

  it('carries a share\'s last close across a day its market was shut', () => {
    const nvda = series([[DAYS[0], 100], [DAYS[2], 110]]);
    const line = timeWeightedLine([held(before), held({ ...before, symbol: 'CBA.AX', currency: 'AUD' })], { NVDA: nvda, 'CBA.AX': over([100, 110, 110]) }, null, 1, '1W')!;
    expect(line.days).toEqual([...DAYS]);
    expect(near(line.points)).toEqual([0, 5, 10]);
  });

  it('says a holding bought on the last day is too short for a line', () => {
    const today = timeWeightedLine([held({ purchaseDate: DAYS[2] })], { NVDA: over([100, 110, 121]) }, over([100, 101, 102]), 1.5, '1W')!;
    expect(today.changePct).toBeNull();
    expect(today.from).toBe(DAYS[2]);
    expect(today.points).toEqual([null, null, 0]);
    expect(today.index).toBeNull();
    expect(today.leftOut).toEqual([{ symbol: 'NVDA', reason: 'new', partly: false }]);

    const after = timeWeightedLine([held({ purchaseDate: '2026-12-24' })], { NVDA: over([100, 110, 121]) }, null, 1.5, '1W')!;
    expect(after).toMatchObject({ changePct: null, from: null, points: [null, null, null] });
  });

  it('is null when no holding has both a price and closes', () => {
    expect(timeWeightedLine([held({ marketValue: Number.NaN })], { NVDA: over([100, 110, 121]) }, null, 1.5, '1W')).toBeNull();
    expect(timeWeightedLine([held(before)], { NVDA: null }, null, 1.5, '1W')).toBeNull();
    expect(timeWeightedLine([], {}, null, 1.5, '1W')).toBeNull();
  });

  it('reads 30 days as 30 days, not as a calendar month', () => {
    // Back from Thursday 30 April: 30 days is Tuesday 31 March and a month is Monday 30 March.
    const april = series([['2026-03-27', 99], ['2026-03-30', 100], ['2026-03-31', 104], ['2026-04-30', 110]]);
    expect(timeWeightedLine([held(before)], { NVDA: april }, null, 1.5, '30D')!.days).toEqual(['2026-03-31', '2026-04-30']);
    expect(timeWeightedLine([held(before)], { NVDA: april }, null, 1.5, '1M')!.days).toEqual(['2026-03-30', '2026-03-31', '2026-04-30']);
    expect([...PERIOD_SPANS]).toEqual(['1W', '30D', '1M', '1Y']);
    expect(rangeFor('30D')).toBe('1y');
  });

  it('says when the last point is of a day still trading', () => {
    const open = { ...over([100, 110, 121]), lastDayFinished: false };
    expect(timeWeightedLine([held(before)], { NVDA: open }, null, 1.5, '1W')!.lastDayOpen).toBe(true);
    expect(timeWeightedLine([held(before)], { NVDA: { ...open, lastDayFinished: true } }, null, 1.5, '1W')!.lastDayOpen).toBe(false);
  });
});
