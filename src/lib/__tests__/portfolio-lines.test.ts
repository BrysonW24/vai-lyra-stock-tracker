/** What Portfolio's pictures read: a line for each holding from its daily closes, an index line, and the day's pushes. */
import { describe, expect, it } from 'vitest';
import { dayPushes, holdingLines, indexLine, latestMove, LINE_SPANS, rangeFor } from '@/lib/portfolio-lines';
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
    // The close of 20 November is before the month, so it is not a day on the picture.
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
    const lines = holdingLines([held({})], { NVDA: year }, 1.5, '1Y')!;
    expect(lines.days).toEqual(['2025-12-23', '2026-06-01', '2026-12-23']);
    expect(near(lines.lines[0]!.points)).toEqual([0, 50, 100]);
  });

  it('measures a month back to the last day of a shorter month', () => {
    const march = series([['2026-02-27', 99], ['2026-02-28', 100], ['2026-03-16', 104], ['2026-03-31', 110]]);
    const lines = holdingLines([held({})], { NVDA: march }, 1.5, '1M')!;
    expect(lines.days).toEqual(['2026-02-28', '2026-03-16', '2026-03-31']);
    expect(near(lines.lines[0]!.points)).toEqual([0, 4, 10]);
  });

  it('draws the share\'s own price over the period, whenever it was bought', () => {
    // Bought on 10 December for 125 a share: the month still starts at the close of 23 November.
    const lines = holdingLines([held({ purchaseDate: '2026-12-10', averagePrice: 125 })], { NVDA: nvda }, 1.5, '1M')!;
    expect(near(lines.lines[0]!.points)).toEqual([0, 20, 38]);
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

  it('starts a share listed part way through on its own first close', () => {
    const fresh = series([['2026-12-08', 50], ['2026-12-23', 60]]);
    const lines = holdingLines([held({}), held({ symbol: 'NEW', marketValue: 600 })], { NVDA: nvda, NEW: fresh }, 1.5, '1M')!;
    expect(near(lineOf(lines, 'NEW').points)).toEqual([null, 0, 20]);
    expect(lineOf(lines, 'NEW').base).toBe(50);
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
    ];
    const closes = { NVDA: nvda, NODATE: nvda, NOCOST: nvda, SPLIT: nvda };
    const bought = holdingLines(book, closes, 1.5, 'Bought')!;
    expect(bought.lines.map((line) => line.symbol)).toEqual(['NVDA']);
    expect([...bought.leftOut].sort()).toEqual(['NOCOST', 'NODATE', 'SPLIT']);
    expect(holdingLines(book, closes, 1.5, '1M')!.lines).toHaveLength(4);
  });
});

describe('what the lines leave out', () => {
  const nvda = series([['2026-11-23', 100], ['2026-12-23', 138]]);

  it('names a holding with no closes, no price, or a currency with no rate here', () => {
    const book = [held({}), held({ symbol: 'NOBARS' }), held({ symbol: 'UNPRICED', marketValue: Number.NaN }), held({ symbol: 'VOD.L', currency: 'GBP' })];
    const lines = holdingLines(book, { NVDA: nvda, NOBARS: null, UNPRICED: nvda, 'VOD.L': nvda }, 1.5, '1M')!;
    expect(lines.lines.map((line) => line.symbol)).toEqual(['NVDA']);
    expect([...lines.leftOut].sort()).toEqual(['NOBARS', 'UNPRICED', 'VOD.L']);
  });

  it('leaves out a US share when there is no rate, and keeps the Australian one', () => {
    const bhp = series([['2026-11-23', 40], ['2026-12-23', 42]]);
    const lines = holdingLines([held({}), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 420 })], { NVDA: nvda, 'BHP.AX': bhp }, null, '1M')!;
    expect(lines.lines.map((line) => line.symbol)).toEqual(['BHP.AX']);
    expect(lines.leftOut).toEqual(['NVDA']);
  });

  it('leaves out a share with no close inside the period, instead of a flat line at its old price', () => {
    const gone = series([['2025-01-02', 10], ['2025-01-03', 11]]);
    const lines = holdingLines([held({}), held({ symbol: 'GONE', marketValue: 100 })], { NVDA: nvda, GONE: gone }, 1.5, '1M')!;
    expect(lines.lines.map((line) => line.symbol)).toEqual(['NVDA']);
    expect(lines.leftOut).toEqual(['GONE']);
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

  it('asks for a year of closes for the fixed periods and five for since bought', () => {
    expect(LINE_SPANS.map((span) => [span, rangeFor(span)])).toEqual([['1W', '1y'], ['1M', '1y'], ['1Y', '1y'], ['Bought', '5y']]);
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
    expect(result.pushes.map((push) => Number(push.aud.toFixed(6)))).toEqual([150, -30]);
    expect(result.totalAud).toBeCloseTo(120, 6);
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
    expect(result.pushes).toEqual([{ symbol: 'NVDA', points: expect.closeTo(10, 6), aud: expect.closeTo(150, 6) }]);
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
