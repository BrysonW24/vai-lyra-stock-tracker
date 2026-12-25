/** Every stock as a dot (chart-scatter-v3.html): where each name goes, and that none is dropped. */
import { describe, expect, it } from 'vitest';
import { chipsThatFit, dotLabels, measures, nearestDot, offWords, wholeMove, type Dot } from '@/lib/market/dot-plot';
import type { ScanListRow } from '@/lib/market/scan-list';
import { costScale, moveScale, scanWords, stockDots } from '@/lib/market/stock-dots';
import type { NoFigure } from '@/lib/sec/company-value';
import type { SignalRow } from '@/types/scanner';

const row = (symbol: string, threeMonthMove: number | null, cost: number | NoFigure, lostPerShare?: number) =>
  ({ symbol, threeMonthMove, lostPerShare, pricePerDollarOfProfit: typeof cost === 'number' ? { value: cost } : { value: null, reason: cost } }) as unknown as ScanListRow;
/** Twelve on the chart, costing 10 to 65 in fives. */
const TWELVE = Array.from({ length: 12 }, (_, i) => row(`N${String.fromCharCode(65 + i)}`, i % 2 ? -10 + i : 20 - i, 10 + 5 * i));
const symbols = (names: ReadonlyArray<{ symbol: string }>) => names.map(({ symbol }) => symbol);

describe('where each name goes', () => {
  const plot = stockDots([...TWELVE, row('BIG', 30, 412), row('LOSS', 18, 'loss', 0.37), row('NEW', null, 20), row('ABRD', 5, 'foreign_accounts')]);

  it('adds up to the whole scan, each name once', () => {
    const all = [...plot.dots, ...plot.off, ...plot.loss, ...plot.missing];
    expect(all).toHaveLength(plot.total);
    expect(new Set(symbols(all)).size).toBe(16);
    expect([symbols(plot.off), symbols(plot.loss), symbols(plot.missing)]).toEqual([['BIG'], ['LOSS'], ['ABRD', 'NEW']]);
  });

  it('puts a dot at its own two figures', () => {
    const { cost, move } = plot;
    for (const dot of plot.dots) {
      expect(cost.start + (dot.left / 100) * (cost.end - cost.start)).toBeCloseTo(dot.cost, 9);
      expect(move.end - (dot.top / 100) * (move.end - move.start)).toBeCloseTo(dot.move, 9);
    }
  });

  it('takes the middle over every name that made a profit, the ones off the chart and with no move included', () => {
    // 10 to 65 in fives, 20 again and 412: fourteen, so the mean of the seventh and eighth.
    expect(plot.middle).toBe(37.5);
  });

  it('counts the names that rose and cost less than the middle, the largest rise first', () => {
    const rose = TWELVE.filter((one) => one.threeMonthMove! > 0 && one.pricePerDollarOfProfit.value! < 37.5);
    expect(symbols(plot.corner).sort()).toEqual(symbols(rose).sort());
    expect(plot.corner.map((name) => name.move)).toEqual([...plot.corner.map((name) => name.move!)].sort((a, b) => b - a));
  });

  it('says why a name with a figure missing is not drawn, and never draws it at 0', () => {
    expect(plot.missing.map((name) => name.why)).toEqual(['Profit: files as a foreign company, without the quarterly US reports this needs', 'No price from three months ago']);
    expect(plot.dots.some((dot) => ['NEW', 'ABRD'].includes(dot.symbol))).toBe(false);
  });

  it('draws no middle and counts no corner with fewer than ten on the chart', () => {
    const few = stockDots(TWELVE.slice(0, 3));
    expect([few.dots.length, few.middle, few.corner]).toEqual([3, null, []]);
    // Ten names with a profit, and the dearest is past the end of the scale: nine on the chart.
    const nine = stockDots(TWELVE.slice(0, 10));
    expect([nine.dots.length, nine.off.length, nine.middle]).toEqual([9, 1, null]);
    const eleven = stockDots(TWELVE.slice(0, 11));
    expect([eleven.dots.length, eleven.middle]).toEqual([11, 35]);
  });

  it('counts a cheap name that rose past the top, and says it is above the chart', () => {
    const far = stockDots([...Array.from({ length: 38 }, (_, i) => row(`Q${i}`, (i % 9) - 4, 10 + i)), row('MOON', 400, 11)]);
    expect(symbols(far.off)).toEqual(['MOON']);
    expect([far.corner[0]!.symbol, far.above]).toEqual(['MOON', 1]);
    expect(offWords(far)).toEqual([`Past +${far.move.end}%`]);
  });

  it('holds with one name, and with none that can be placed', () => {
    expect(stockDots([row('ONE', 0, 5)]).dots).toHaveLength(1);
    expect(stockDots([row('LOSS', null, 'loss')])).toMatchObject({ total: 1, dots: [], middle: null });
  });
});

describe('the scales', () => {
  it('are the drawing\'s own for its figures', () => {
    expect(moveScale([44, 38, 26, -21])).toEqual({ start: -30, end: 50, ticks: [-20, 0, 20, 40] });
    expect(costScale([10, 13, 28, 46, 64, 65, 66, 62, 61, 412])).toEqual({ start: 5, end: 70, ticks: [10, 20, 30, 40, 50, 60] });
  });

  it('always hold 0, whichever way every name went', () => {
    for (const moves of [[3, 9], [-3, -9], [0], [0.4]]) {
      const { start, end, ticks } = moveScale(moves);
      expect(start).toBeLessThan(0);
      expect(end).toBeGreaterThan(0);
      expect(ticks).toContain(0);
    }
  });
});

describe('the words', () => {
  it('print each figure whole, and one that is missing as not known', () => {
    expect(measures({ symbol: 'MU', move: 44.4, cost: 19.2 })).toBe('+44% in 3 months · $19 per $1 of profit');
    expect(measures({ symbol: 'INTC', move: 18, cost: null, lost: 0.37 })).toBe('+18% in 3 months · lost US$0.37 a share');
    expect(measures({ symbol: 'NEW', move: null, cost: 20 })).toBe('3-month move not known · $20 per $1 of profit');
    expect([wholeMove(0.4), wholeMove(-0.02), wholeMove(-19)]).toEqual(['+0.4%', '0.0%', '-19%']);
  });
});

describe('a press', () => {
  const dots = [{ symbol: 'A', left: 50, top: 50 }, { symbol: 'B', left: 60, top: 50 }] as Dot[];
  const size = { width: 200, height: 200 };

  it('takes the nearest dot within 22 points, and none past that', () => {
    expect(nearestDot(dots, { x: 108, y: 100 }, size)?.symbol).toBe('A');
    expect(nearestDot(dots, { x: 112, y: 100 }, size)?.symbol).toBe('B');
    expect(nearestDot(dots, { x: 100, y: 122 }, size)?.symbol).toBe('A');
    expect(nearestDot(dots, { x: 100, y: 123 }, size)).toBeNull();
  });
});

describe('the names on the dots', () => {
  const size = { width: 222, height: 260 };
  const dot = (symbol: string, left: number, top: number) => ({ symbol, left, top }) as Dot;
  const none = { most: 6, held: new Set<string>(), picked: null, middle: null };

  it('name the ones that stand alone and leave a crowd bare', () => {
    const crowd = Array.from({ length: 9 }, (_, i) => dot(`C${i}`, 20 + 3 * (i % 3), 60 + 3 * Math.floor(i / 3)));
    expect(symbols(dotLabels([...crowd, dot('FAR', 70, 15)], size, none))).toEqual(['FAR']);
  });

  it('always name the pressed one, and the one held where there is room', () => {
    const pair = [dot('AAA', 50, 50), dot('BBB', 52, 50), dot('HELD', 20, 20), dot('NEXT', 24, 24)];
    const named = symbols(dotLabels(pair, size, { ...none, held: new Set(['HELD']), picked: 'AAA' }));
    expect(named).toEqual(['AAA', 'HELD']);
  });

  it('keep off the edges and the middle line', () => {
    expect(dotLabels([dot('EDGE', 98, 50)], size, none)).toEqual([{ symbol: 'EDGE', side: 'left' }]);
    expect(dotLabels([dot('LINE', 45, 50)], size, { ...none, middle: 52 })[0]?.side).toBe('left');
  });
});

describe('a strip', () => {
  it('shows every name that fits on its line, and keeps room for the count when they do not', () => {
    expect(chipsThatFit(['PLTR', 'TSLA'], 154)).toBe(2);
    expect(chipsThatFit(['PLTR', 'TSLA', 'AMD', 'ARM'], 396)).toBe(4);
    expect(chipsThatFit(['V', 'TSLA', 'AMD', 'ARM'], 154)).toBe(1);
    expect(chipsThatFit(['PLTR', 'TSLA', 'AMD', 'ARM'], 60)).toBe(0);
  });

  it('goes by the letters, not by how many there are, so wide names never run onto a second line', () => {
    // By the letter table, WDAY adds up to 45, SNOW to 47 and RIVN to 38. With their sides and the gap, WDAY and SNOW are over 154.
    expect(chipsThatFit(['WDAY', 'SNOW'], 154, 14)).toBe(0);
    expect(chipsThatFit(['RIVN', 'SNOW'], 154, 14)).toBe(2);
    expect(chipsThatFit(['RIVN', 'SNOW'], 154, 16)).toBeLessThan(2);
  });

  it('gives a one-letter name the 44 a finger needs', () => {
    expect(chipsThatFit(['S', 'V', 'F'], 148, 14)).toBe(3);
    expect(chipsThatFit(['S', 'V', 'F'], 147, 14)).toBeLessThan(3);
  });
});

it('names a day only when every price is from it', () => {
  const on = (sessionDate: string, priceFinal = true, symbol = 'X') => ({ symbol, sessionDate, priceFinal }) as unknown as SignalRow;
  expect(scanWords([on('2026-12-23'), on('2026-12-23')])).toEqual({ sub: '2 US names · Wed 23 Dec', source: 'Prices: Yahoo Finance, Wed close' });
  expect(scanWords([on('2026-12-23', false)])).toEqual({ sub: '1 US name · Wed 23 Dec', source: 'Prices: Yahoo Finance, session open' });
  expect(scanWords([on('2026-12-23'), on('2026-12-24', true, 'CBA.AX')])).toEqual({ sub: '2 names · different days', source: "Prices: Yahoo Finance, each name's last price" });
});
