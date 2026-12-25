import { describe, expect, it } from 'vitest';
import { EXAMPLE_PLAN, FALL_YEARS_DRAWN, MOST_YEARS, allAtOnce, equalSpreadLoss, feeTaken, growthByYear, halvedLoss, madeUpFall, marketPictures, marketYears, nameShares, picturePlan, type PicturePlan } from '@/lib/goal-pictures';

const example: PicturePlan = { ...EXAMPLE_PLAN, currency: 'AUD', example: true, shortened: false };
/** A history of whole years from January: each year is eleven level months and one month of `move`. */
const yearsOf = (firstYear: number, moves: number[]) => ({ firstMonth: `${firstYear}-01`, moves: moves.flatMap((move) => [...Array.from({ length: 11 }, () => 1), move]) });

describe('the plan the pictures are drawn from', () => {
  it('is the reader’s own goal when it has a rate above nought and a year or more to run', () => {
    expect(picturePlan({ startAmount: 82_000, monthlyAmount: 500, yearlyPct: 10.2, months: 96, currency: 'AUD' }, 'USD')).toEqual({ startAmount: 82_000, monthlyAmount: 500, yearlyPct: 10.2, years: 8, currency: 'AUD', example: false, shortened: false });
  });

  it('draws a long goal to its most years and no further', () => {
    expect(picturePlan({ startAmount: 1, monthlyAmount: 0, yearlyPct: 5, months: 480, currency: 'AUD' }, 'AUD')).toMatchObject({ years: MOST_YEARS, shortened: true });
  });

  it('is the example, in the reader’s currency, with no goal or a goal with no growth to draw', () => {
    const own = { startAmount: 82_000, monthlyAmount: 500, yearlyPct: 10.2 as number | null, months: 96 as number | null, currency: 'AUD' };
    for (const goal of [null, { ...own, yearlyPct: null }, { ...own, yearlyPct: 0 }, { ...own, months: null }, { ...own, months: 3 }, { ...own, startAmount: 0, monthlyAmount: 0 }]) {
      expect(picturePlan(goal, 'USD')).toEqual({ startAmount: 10_000, monthlyAmount: 0, yearlyPct: 8, years: 8, currency: 'USD', example: true, shortened: false });
    }
  });
});

describe('cards 1 to 4, arithmetic on the plan', () => {
  it('card 1: growth alone adds more each year at the same rate', () => {
    const growth = growthByYear(example);
    expect(growth).toHaveLength(8);
    // 10,000 at 8%: 800 in year 1, and 8% of 10,000 x 1.08^7 in year 8.
    expect(growth[0]).toBeCloseTo(800, 4);
    expect(growth[7]).toBeCloseTo(1371.06, 1);
    for (let year = 1; year < growth.length; year += 1) expect(growth[year]!).toBeGreaterThan(growth[year - 1]!);
  });

  it('card 1: what is put in each month is not counted as growth', () => {
    // At no growth at all, a plan that only adds has grown by nothing.
    for (const grown of growthByYear({ ...example, yearlyPct: 0, monthlyAmount: 100 })) expect(grown).toBeCloseTo(0, 6);
  });

  it('card 2: the same money on day one, against month by month', () => {
    expect(allAtOnce(example)).toBeNull();
    // With no growth the two end level: 2,400 either way over two years.
    expect(allAtOnce({ ...example, startAmount: 0, monthlyAmount: 100, yearlyPct: 0, years: 2 })).toEqual({ added: 2400, monthly: [0, 1200, 2400], atOnce: [2400, 2400, 2400], ahead: 0 });
    // With growth, all at once starts higher and ends higher.
    const grown = allAtOnce({ ...example, startAmount: 1000, monthlyAmount: 100, years: 2 })!;
    expect(grown.atOnce[0]).toBe(3400);
    expect(grown.monthly[0]).toBe(1000);
    expect(grown.ahead).toBeGreaterThan(0);
    expect(grown.ahead).toBeCloseTo(grown.atOnce[2]! - grown.monthly[2]!, 6);
  });

  it('card 3: what a yearly fee has taken by each year’s end, growing each year', () => {
    const taken = feeTaken(example, 1);
    // 10,000 at 8% against 7%: 100 after a year, 11,664 less 11,449 after two.
    expect(taken[0]).toBeCloseTo(100, 4);
    expect(taken[1]).toBeCloseTo(215, 4);
    for (let year = 1; year < taken.length; year += 1) expect(taken[year]! - taken[year - 1]!).toBeGreaterThan(taken[year - 1]! - (taken[year - 2] ?? 0));
    // A larger fee takes more, and no fee takes nothing.
    expect(feeTaken(example, 2)[7]!).toBeGreaterThan(taken[7]!);
    expect(feeTaken(example, 0)[7]).toBeCloseTo(0, 6);
  });

  it('card 4: one share halving takes half its part off the whole', () => {
    expect(halvedLoss(38)).toBe(19);
    expect([1, 10, 25].map(equalSpreadLoss)).toEqual([50, 5, 2]);
  });
});

describe('cards 5 and 6, the market’s calendar years', () => {
  it('multiplies each whole calendar year’s months together, and leaves out a part year at either end', () => {
    // From July 1926: six months that are not a year, then 1927 and 1928 whole, then five months of 1929.
    const history = { firstMonth: '1926-07', moves: [...Array.from({ length: 6 }, () => 1.5), ...Array.from({ length: 12 }, () => 1.01), ...Array.from({ length: 12 }, () => 0.99), ...Array.from({ length: 5 }, () => 1.5)] };
    const years = marketYears(history);
    expect(years.map(({ year }) => year)).toEqual([1927, 1928]);
    expect(years[0]!.pct).toBeCloseTo(12.6825, 3);
    expect(years[1]!.pct).toBeCloseTo(-11.3615, 3);
    expect(marketYears(yearsOf(1950, [1]))).toEqual([{ year: 1950, pct: 0 }]);
    expect(marketYears({ firstMonth: 'never', moves: [1] })).toEqual([]);
  });

  it('counts the years that fell, the steady rate over all of them, and how the years spread', () => {
    // Five years of -15%, then fifteen of +25%.
    const read = marketPictures(yearsOf(2000, [...Array.from({ length: 5 }, () => 0.85), ...Array.from({ length: 15 }, () => 1.25)]))!;
    expect(read).toMatchObject({ firstYear: 2000, lastYear: 2019, count: 20, fell: 5, rose: 15, nearAverage: 0 });
    // Not the plain mean of the twenty (15%): the one rate that ends in the same place.
    expect(read.averagePct).toBeCloseTo(13.51, 1);
    expect(read.latest).toHaveLength(FALL_YEARS_DRAWN);
    expect(read.worstLatest?.year).toBe(2000);
    expect(read.worstLatest?.pct).toBeCloseTo(-15, 6);
    expect(read.spread).toEqual([{ from: -20, count: 5 }, { from: -10, count: 0 }, { from: 0, count: 0 }, { from: 10, count: 0 }, { from: 20, count: 15 }]);
  });

  it('names no worst year when none of the latest fell, and says nothing with too few years', () => {
    expect(marketPictures(yearsOf(2000, Array.from({ length: 20 }, () => 1.05)))!.worstLatest).toBeNull();
    expect(marketPictures(yearsOf(2000, Array.from({ length: 19 }, () => 1.05)))).toBeNull();
  });
});

describe('the second limit’s made-up year', () => {
  it('starts at its peak and ends exactly at the reader’s limit below it, never deeper', () => {
    const line = madeUpFall(25);
    expect(line).toHaveLength(12);
    expect(line[0]).toBe(0);
    expect(line.at(-1)).toBe(-25);
    expect(Math.min(...line)).toBe(-25);
    expect(Math.max(...line)).toBe(0);
    expect(madeUpFall(0)).toEqual(Array.from({ length: 12 }, () => 0));
  });
});

describe('each name’s part of what is held', () => {
  it('adds the lots of one name, leaves out what has no worth, and puts the largest first', () => {
    const shares = nameShares([
      { holding: { symbol: 'AAA' }, value: 100 },
      { holding: { symbol: 'BBB' }, value: 500 },
      { holding: { symbol: 'AAA' }, value: 300 },
      { holding: { symbol: 'CCC' }, value: 0 },
      { holding: { symbol: 'DDD' }, value: Number.NaN },
      { holding: { symbol: 'EEE' }, value: 100 },
    ]);
    expect(shares).toEqual([{ symbol: 'BBB', pct: 50 }, { symbol: 'AAA', pct: 40 }, { symbol: 'EEE', pct: 10 }]);
    expect(nameShares([])).toEqual([]);
    expect(nameShares([{ holding: { symbol: 'AAA' }, value: 0 }])).toEqual([]);
  });
});
