/** How far down from the top: one share, everything held, the reader's own limit and which holding took the money. */
import { describe, expect, it } from 'vitest';
import { deepestSince, fallFrom, holdingsFall, pastLimit, shareFall, spanStart } from '@/lib/below-peak';
import type { IndexSeries } from '@/lib/portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'MADE', quantity: 10, averagePrice: 100, marketValue: 1000, currency: 'USD', purchaseDate: '2026-12-01', ...patch }) as PortfolioHolding;
const series = (rows: Array<[string, number]>): IndexSeries => ({ dates: rows.map(([day]) => day), closes: rows.map(([, close]) => close) });
const round = (values: number[]) => values.map((value) => Number(value.toFixed(6)));

const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07'];

describe('the fall from the highest close', () => {
  it('is 0 on every new high and never above it', () => {
    const fall = fallFrom(days, [100, 120, 90, 108, 150])!;
    expect(round(fall.depths)).toEqual([0, 0, -25, -10, 0]);
    expect(fall).toMatchObject({ now: 0, peakDay: '2026-12-07', toGetBackPct: 0 });
  });

  it('needs a bigger rise than the fall to get back', () => {
    const fall = fallFrom(days, [100, 200, 180, 170, 160])!;
    expect(fall.now).toBeCloseTo(-20, 6);
    expect(fall.toGetBackPct).toBeCloseTo(25, 6);
    expect(fall.peakDay).toBe('2026-12-02');
  });

  it('names the last day the high was reached', () => {
    expect(fallFrom(days, [100, 120, 90, 120, 110])!.peakDay).toBe('2026-12-04');
  });

  it('leaves out a day with no figure, and says nothing from one close', () => {
    expect(fallFrom(days, [null, 100, null, 90, Number.NaN])!.days).toEqual(['2026-12-02', '2026-12-04']);
    expect(fallFrom(days, [null, 100, null, null, null])).toBeNull();
    expect(shareFall(null)).toBeNull();
  });
});

describe('the deepest fall in a period', () => {
  const fall = fallFrom(['2025-01-02', '2025-02-03', '2026-05-01', '2026-08-03', '2026-12-01'], [100, 50, 200, 160, 190])!;

  it('gives the day, and the day of the high it fell from', () => {
    expect(deepestSince(fall, spanStart(fall, '5Y'))).toEqual({ pct: -50, day: '2025-02-03', peakDay: '2025-01-02' });
  });

  it('looks only at the days asked about, while the high can be older', () => {
    expect(spanStart(fall, '6M')).toBe('2026-06-01');
    const recent = deepestSince(fall, spanStart(fall, '6M'))!;
    expect(recent).toMatchObject({ day: '2026-08-03', peakDay: '2026-05-01' });
    expect(recent.pct).toBeCloseTo(-20, 6);
    // The figure for now is the same in every period.
    expect(fall.now).toBeCloseTo(-5, 6);
  });

  it('starts at the first close when there is less than the period asked for', () => {
    const young = fallFrom(days, [100, 90, 95, 96, 97])!;
    expect(spanStart(young, '1Y')).toBe('2026-12-01');
    expect(spanStart(young, 'Held')).toBe('2026-12-01');
  });

  it('is nothing when it never closed below its high', () => {
    expect(deepestSince(fallFrom(days, [1, 2, 3, 4, 5])!, '2026-12-01')).toBeNull();
  });
});

describe('past the limit the reader set', () => {
  it('starts at the first close past it, and is still open', () => {
    expect(pastLimit(fallFrom(days, [100, 85, 79, 81, 75])!, 20)).toEqual({ from: '2026-12-07', until: null });
    expect(pastLimit(fallFrom(days, [100, 85, 79, 78, 75])!, 20)).toEqual({ from: '2026-12-03', until: null });
  });

  it('ends at the first close back inside it', () => {
    expect(pastLimit(fallFrom(days, [100, 70, 75, 85, 90])!, 20)).toEqual({ from: '2026-12-02', until: '2026-12-04' });
  });

  it('has not gone past at exactly the limit', () => {
    expect(pastLimit(fallFrom(days, [100, 80, 80, 80, 80])!, 20)).toBeNull();
  });
});

describe('everything held, as one line', () => {
  const made = series([[days[0]!, 100], [days[1]!, 120], [days[2]!, 108], [days[3]!, 90], [days[4]!, 96]]);

  it('falls with the shares', () => {
    const { fall, leftOut, cutShort } = holdingsFall([held({})], { MADE: made }, 1.5, 'USD')!;
    expect(round(fall!.depths)).toEqual([0, 0, -10, -25, -20]);
    expect(fall!.peakDay).toBe('2026-12-02');
    expect(leftOut).toEqual([]);
    expect(cutShort).toBe(false);
  });

  it('does not take money added for a gain, nor hide a fall behind it', () => {
    const flat = series(days.map((day) => [day, 50]));
    // A purchase far larger than the first, made on the way down.
    const { fall } = holdingsFall([held({}), held({ symbol: 'CALM', quantity: 1000, marketValue: 50000, purchaseDate: '2026-12-04' })], { MADE: made, CALM: flat }, 1.5, 'USD')!;
    expect(fall!.peakDay).toBe('2026-12-02');
    expect(fall!.depths[3]).toBeCloseTo(-25, 6);
    expect(fall!.now).toBeLessThan(-24);
    expect(fall!.now).toBeGreaterThan(-25);
  });

  it('starts from the purchase and not from the first close read', () => {
    const longer = series([['2026-11-02', 500], ...days.map((day, at): [string, number] => [day, made.closes[at]!])]);
    expect(holdingsFall([held({})], { MADE: longer }, 1.5, 'USD')!.fall!.now).toBeCloseTo(-20, 6);
  });

  it('says when the prices do not go back to the purchase', () => {
    const { fall, cutShort } = holdingsFall([held({ purchaseDate: '2019-03-01' })], { MADE: made }, 1.5, 'USD')!;
    expect(cutShort).toBe(true);
    expect(fall!.now).toBeCloseTo(-20, 6);
  });

  it('names what it leaves out, and is no figure at all when that is everything', () => {
    const some = holdingsFall([held({}), held({ symbol: 'NODAY', purchaseDate: undefined })], { MADE: made, NODAY: made }, 1.5, 'USD')!;
    expect(some.fall!.now).toBeCloseTo(-20, 6);
    expect(some.leftOut.map((row) => row.symbol)).toEqual(['NODAY']);
    expect(holdingsFall([held({ purchaseDate: undefined })], { MADE: made }, 1.5, 'USD')?.fall ?? null).toBeNull();
    expect(holdingsFall([held({})], {}, 1.5, 'USD')?.fall ?? null).toBeNull();
  });

  it('leaves out a share whose prices stopped long ago, and does not carry it flat at its old price', () => {
    const live = series([['2025-01-20', 100], ['2025-01-22', 100], ['2026-06-01', 80], ['2026-12-23', 50]]);
    const stopped = series([['2025-01-20', 100], ['2025-01-22', 100]]);
    const book = [held({ purchaseDate: '2025-01-20' }), held({ symbol: 'GONE', purchaseDate: '2025-01-20' })];
    const both = holdingsFall(book, { MADE: live, GONE: stopped }, null, 'USD')!;
    expect(both.fall!.now).toBeCloseTo(-50, 6);
    expect(both.leftOut).toEqual([{ symbol: 'GONE', reason: 'closes', partly: false }]);
    expect(both.sincePeak!.names).toEqual([{ symbol: 'MADE', money: -500 }]);
  });

  it('keeps a share whose last close is only days behind the others', () => {
    const live = series([['2026-12-01', 100], ['2026-12-18', 100], ['2026-12-23', 50]]);
    const behind = series([['2026-12-01', 100], ['2026-12-18', 100]]);
    const both = holdingsFall([held({}), held({ symbol: 'SLOW' })], { MADE: live, SLOW: behind }, null, 'USD')!;
    expect(both.leftOut).toEqual([]);
    expect(both.fall!.now).toBeCloseTo(-25, 6);
  });
});

describe('which holding took the money since the high', () => {
  const down = series([[days[0]!, 100], [days[1]!, 120], [days[2]!, 110], [days[3]!, 100], [days[4]!, 90]]);
  const up = series([[days[0]!, 10], [days[1]!, 10], [days[2]!, 10], [days[3]!, 10], [days[4]!, 12]]);

  it('puts the largest loss first, and the names add up to the whole', () => {
    const since = holdingsFall([held({ symbol: 'UPCO', marketValue: 120 }), held({})], { MADE: down, UPCO: up }, 1.5, 'USD')!.sincePeak!;
    expect(since.names).toEqual([{ symbol: 'MADE', money: -300 }, { symbol: 'UPCO', money: 20 }]);
    expect(since.money).toBe(-280);
  });

  it('counts shares bought after the high from the close of their own day', () => {
    const since = holdingsFall([held({}), held({ quantity: 5, purchaseDate: '2026-12-04' })], { MADE: down }, 1.5, 'USD')!.sincePeak!;
    // Ten shares from 120 and five from 100, both to 90.
    expect(since.names).toEqual([{ symbol: 'MADE', money: -350 }]);
  });

  it('gives the money in the currency asked for, and none without a rate', () => {
    expect(holdingsFall([held({})], { MADE: down }, 1.5, 'AUD')!.sincePeak!.money).toBeCloseTo(-450, 6);
    expect(holdingsFall([held({})], { MADE: down }, null, 'AUD')!.sincePeak).toBeNull();
  });

  it('is nothing at the high itself', () => {
    expect(holdingsFall([held({ symbol: 'UPCO' })], { UPCO: up }, 1.5, 'USD')!.sincePeak).toBeNull();
  });
});
