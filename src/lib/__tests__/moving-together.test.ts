/** How your holdings have moved together: pairs by week, what they share, the worst days, and past market falls on today's shares. Every expected figure is worked by hand. */
import { describe, expect, it } from 'vitest';
import { fallOnHoldings, fellTogether, marketFalls, movedTogether, sharedExposures, worstDays } from '@/lib/moving-together';
import type { IndexSeries } from '@/lib/portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

const held = (symbol: string, marketValue: number, patch: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ symbol, quantity: 10, averagePrice: 1, marketValue, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', ...patch }) as PortfolioHolding;
const series = (rows: Array<[string, number]>): IndexSeries => ({ dates: rows.map(([day]) => day), closes: rows.map(([, close]) => close) });

/** Weekdays in a row, the last of them Thursday 24 December 2026. */
function weekdays(count: number): string[] {
  const days: string[] = [];
  for (let at = Date.UTC(2026, 11, 24); days.length < count; at -= 86_400_000) {
    const day = new Date(at);
    if (day.getUTCDay() % 6 !== 0) days.unshift(day.toISOString().slice(0, 10));
  }
  return days;
}
/** Prices from daily moves, repeated for as long as asked: 1 is up 1% on the log scale, -1 down the same. */
const priced = (moves: number[], count: number) => {
  let level = 0;
  return Array.from({ length: count }, (_, at) => 100 * Math.exp((level += at === 0 ? 0 : moves[(at - 1) % moves.length]!) / 100));
};
/** One move a week, on its first day, so a week counted from any day holds exactly one of them. */
const aWeekEach = (moves: number[]) => moves.flatMap((move) => [move, 0, 0, 0, 0]);

describe('two holdings, week by week', () => {
  // 205 closes hold 40 separate weeks, whichever of the five days they are counted back from.
  const days = weekdays(205);
  const of = (moves: number[]) => ({ dates: days, closes: priced(aWeekEach(moves), 205) });
  const two = [held('AAA', 200), held('BBB', 100)];
  const pair = (one: number[], other: number[]) => movedTogether(two, { AAA: of(one), BBB: of(other) }, 1.5, '1Y')!.pairs[0]!;

  it('is 1 for the same moves at twice the size, and -1 for the opposite ones', () => {
    expect(pair([1, 1, -1, -1], [2, 2, -2, -2])).toMatchObject({ symbols: ['AAA', 'BBB'], link: 'close', sameWay: 40, weeks: 40, days: 205, from: days[0], to: '2026-12-24' });
    expect(pair([1, 1, -1, -1], [2, 2, -2, -2]).strength).toBeCloseTo(1, 9);
    expect(pair([1, 1, -1, -1], [-1, -1, 1, 1])).toMatchObject({ link: 'opposite', sameWay: 0 });
  });

  it('works out a partial link by hand', () => {
    // A: + + - -, average 0, spread 1. B: + + - +, average 0.5, spread 0.75. Together (1 + 1 + 1 - 1) / 4 = 0.5.
    // 0.5 / sqrt(1 x 0.75) = 0.5774, and three weeks in four went the same way.
    const partly = pair([1, 1, -1, -1], [1, 1, -1, 1]);
    expect(partly.strength).toBeCloseTo(0.5774, 4);
    expect(partly).toMatchObject({ link: 'partly', sameWay: 30, weeks: 40 });
    // On Fisher's scale 0.6585, give or take 1.96 / sqrt(37) = 0.3222.
    expect(partly.low).toBeCloseTo(0.3242, 3);
    expect(partly.high).toBeCloseTo(0.7533, 3);
  });

  it('finds no link where there is none, though half the weeks went the same way', () => {
    const none = pair([1, 1, -1, -1], [1, -1, 1, -1]);
    expect(none.strength).toBeCloseTo(0, 9);
    expect(none).toMatchObject({ link: 'none', sameWay: 20 });
  });

  it('says nothing from 29 weeks and something from 30', () => {
    const closes = (count: number) => ({ dates: days.slice(-count), closes: priced([1, -2, 3], count) });
    const from = (count: number) => movedTogether(two, { AAA: closes(count), BBB: closes(count) }, 1.5, '1Y')!;
    expect(from(150)).toMatchObject({ pairs: [], tooFew: [{ symbols: ['AAA', 'BBB'], weeks: 29, days: 150 }] });
    expect(from(151).pairs).toHaveLength(1);
  });

  it('leaves out a day still trading, and names a holding with no closes read', () => {
    const open = { ...of([1, -1]), lastDayFinished: false };
    const read = movedTogether([...two, held('CCC', 50)], { AAA: open, BBB: open, CCC: null }, 1.5, '1Y')!;
    expect(read.pairs[0]).toMatchObject({ days: 204, to: '2026-12-23' });
    expect(read.notRead).toEqual(['CCC']);
  });

  it('counts a year from the last close, or all five years', () => {
    const long = weekdays(600);
    const closes = { AAA: { dates: long, closes: priced([1, -2, 3], 600) }, BBB: { dates: long, closes: priced([1, -2, 3], 600) } };
    const year = movedTogether(two, closes, 1.5, '1Y')!.pairs[0]!;
    // 24 December 2025 to 24 December 2026: 52 weeks of five weekdays, and one day.
    expect(year).toMatchObject({ from: '2025-12-24', days: 262, weeks: 52 });
    expect(movedTogether(two, closes, 1.5, '5Y')!.pairs[0]).toMatchObject({ from: long[0], days: 600, weeks: 119 });
  });

  it('has no pair in one name bought twice', () => {
    expect(movedTogether([held('AAA', 100), held('AAA', 50)], { AAA: of([1]) }, 1.5, '1Y')).toBeNull();
  });
});

describe('a US share and an ASX share', () => {
  const days = weekdays(206);
  const moves = [3, -1, 2, -4, 1, -2, 5];
  const us = priced(moves, 206);
  // The ASX share does each day what the US share did the session before: the news reaches Sydney the next morning.
  const asx = { dates: days.slice(1), closes: us.slice(0, -1) };
  const book = [held('AAA', 100), held('BBB.AX', 100)];

  it('sets an ASX close beside the last US close before it, not the one on the same date', () => {
    const [pair] = movedTogether(book, { AAA: { dates: days, closes: us }, 'BBB.AX': asx }, 1.5, '1Y')!.pairs;
    expect(pair!.strength).toBeCloseTo(1, 9);
    expect(pair).toMatchObject({ link: 'close', sameWay: pair!.weeks, days: 205 });
  });

  it('carries the last US close over a US holiday, and drops days with none for over five days', () => {
    const without = (gone: string[]) => {
      const kept = days.map((day, at) => [day, us[at]!] as [string, number]).filter(([day]) => !gone.includes(day));
      return movedTogether(book, { AAA: series(kept), 'BBB.AX': asx }, 1.5, '1Y')!.pairs[0]!.days;
    };
    expect(without(['2026-11-26'])).toBe(205);
    // No US close from Monday 2 to Friday 13 November: the last is Friday 30 October, so the ASX days from
    // Thursday 5 to Monday 16 November, eight weekdays, are six days or more after it.
    expect(without(['02', '03', '04', '05', '06', '09', '10', '11', '12', '13'].map((day) => `2026-11-${day}`))).toBe(197);
  });
});

describe('what the holdings share', () => {
  it('gives the biggest of each kind, by worth in Australian dollars', () => {
    // US$200 at 1.5 is A$300 each for NVDA and AMD; A$200 each for CBA and NAB. A$1,000 in all.
    const { biggest, leftOut } = sharedExposures([held('CBA.AX', 200), held('NVDA', 200), held('AMD', 200), held('NAB.AX', 200)], 1.5);
    const kind = (name: string) => biggest.find((row) => row.kind === name)!;
    expect(kind('listed')).toMatchObject({ name: 'US', symbols: ['AMD', 'NVDA'] });
    expect(kind('listed').percent).toBeCloseTo(60, 9);
    expect(kind('currency')).toMatchObject({ name: 'USD', symbols: ['AMD', 'NVDA'] });
    expect(kind('sector')).toMatchObject({ name: 'Technology', symbols: ['AMD', 'NVDA'] });
    expect(kind('theme').percent).toBeCloseTo(60, 9);
    expect(leftOut).toEqual([]);
  });

  it('shares nothing where one name stands alone, however big it is', () => {
    const { biggest } = sharedExposures([held('NVDA', 900), held('CBA.AX', 10), held('NAB.AX', 10)], 1.5);
    expect(biggest.map(({ kind, name }) => [kind, name])).toEqual([['sector', 'Financials'], ['listed', 'ASX'], ['currency', 'AUD']]);
  });

  it('does not call a London share a US one, and says why a holding is not counted', () => {
    const { biggest, leftOut } = sharedExposures([held('AAA', 10), held('VOD.L', 10), held('BBB', 10, { marketValue: Number.NaN }), held('CCC', 10, { currency: 'GBP' })], 1.5);
    expect(biggest.map(({ kind }) => kind)).toEqual(['currency']);
    expect(leftOut).toEqual([{ symbol: 'BBB', reason: 'price' }, { symbol: 'CCC', reason: 'rate' }]);
  });
});

describe('past market falls', () => {
  const index = series([['2025-01-02', 100], ['2025-01-03', 120], ['2025-01-06', 108], ['2025-01-07', 90], ['2025-01-08', 100], ['2025-01-09', 126], ['2025-01-10', 119.7], ['2025-01-13', 130], ['2025-01-14', 110.5]]);

  it('finds each fall of 10% or more, the deepest first, and leaves out a small one', () => {
    // 90 is 25% below 120. 119.7 is 5% below 126. 110.5 is 15% below 130, and still down.
    const falls = marketFalls(index)!;
    expect(falls.map(({ pct }) => Number(pct.toFixed(6)))).toEqual([-25, -15]);
    expect(falls[0]).toMatchObject({ from: '2025-01-03', to: '2025-01-07', days: 2, backOn: '2025-01-09', highKnown: true });
    expect(falls[1]).toMatchObject({ from: '2025-01-13', to: '2025-01-14', days: 1, backOn: null });
  });

  it('says when the high may be older than the history, and tells no falls from no closes', () => {
    expect(marketFalls(series([['2025-01-02', 100], ['2025-01-03', 80]]))![0]).toMatchObject({ highKnown: false });
    expect(marketFalls(series([['2025-01-02', 100], ['2025-01-03', 95]]))).toEqual([]);
    expect(marketFalls(series([]))).toBeNull();
  });
});

describe("a past fall on today's shares", () => {
  const fall = { from: '2025-01-03', to: '2025-01-07' };
  const us = series([['2025-01-02', 190], ['2025-01-03', 200], ['2025-01-06', 180], ['2025-01-07', 150], ['2025-01-08', 160]]);
  const asx = series([['2025-01-02', 9], ['2025-01-03', 10], ['2025-01-06', 12], ['2025-01-07', 11], ['2025-01-08', 9]]);
  const book = [held('AAA', 1000), held('BBB.AX', 500)];

  it('moves each share by its own price, an ASX share by its next close', () => {
    // AAA is A$1,500 today. 200 to 150 is a quarter: A$375.
    // BBB.AX answers New York the next session: 12 on Monday 6 to 9 on Wednesday 8, a quarter of A$500 = A$125.
    const read = fallOnHoldings(book, { AAA: us, 'BBB.AX': asx }, 1.5, fall, 'US')!;
    if (read.status !== 'ready') throw new Error('expected a figure');
    expect(read.names.map(({ symbol, money }) => [symbol, Number(money.toFixed(2))])).toEqual([['AAA', -375], ['BBB.AX', -125]]);
    expect(read.money).toBeCloseTo(-500, 9);
    // Of A$2,000.
    expect(read.pct).toBeCloseTo(-25, 9);
    expect(read).toMatchObject({ coveredPct: 100, leftOut: [] });
  });

  it('sets a fall in Sydney beside the US close before each day', () => {
    // AAA: 190 on Thursday 2 to 180 on Monday 6. BBB.AX: its own days, 10 to 11.
    const read = fallOnHoldings(book, { AAA: us, 'BBB.AX': asx }, 1.5, fall, 'ASX')!;
    if (read.status !== 'ready') throw new Error('expected a figure');
    expect(read.names.map(({ symbol, pct }) => [symbol, Number(pct.toFixed(4))])).toEqual([['AAA', -5.2632], ['BBB.AX', 10]]);
  });

  it('has no figure when prices then cover under half of the money, and says who is missing', () => {
    const late = series([['2026-01-02', 5], ['2026-01-05', 6]]);
    expect(fallOnHoldings(book, { AAA: late, 'BBB.AX': asx }, 1.5, fall, 'US')).toEqual({ status: 'not_enough', coveredPct: 25, leftOut: [{ symbol: 'AAA', reason: 'then' }] });
    expect(fallOnHoldings(book, { AAA: us, 'BBB.AX': late }, 1.5, fall, 'US')).toMatchObject({ status: 'ready', coveredPct: 75, leftOut: [{ symbol: 'BBB.AX', reason: 'then' }] });
  });

  it('does not say a share was not trading when its closes could not be read', () => {
    expect(fallOnHoldings(book, { AAA: null, 'BBB.AX': asx }, 1.5, fall, 'US')).toEqual({ status: 'not_enough', coveredPct: 25, leftOut: [{ symbol: 'AAA', reason: 'read' }] });
    expect(fallOnHoldings(book, { AAA: us }, 1.5, fall, 'US')).toMatchObject({ status: 'ready', coveredPct: 75, leftOut: [{ symbol: 'BBB.AX', reason: 'read' }] });
  });

  it('needs a worth today, and today\'s rate for a US share', () => {
    expect(fallOnHoldings([held('AAA', Number.NaN)], { AAA: us }, 1.5, fall, 'US')).toBeNull();
    expect(fallOnHoldings(book, { AAA: us, 'BBB.AX': asx }, null, fall, 'US')).toMatchObject({ status: 'ready', coveredPct: 100, leftOut: [{ symbol: 'AAA', reason: 'rate' }] });
  });
});

describe('the worst days', () => {
  // Friday 18 September to Thursday 24 December 2026. Prices stand at 100 but for the falls each test names.
  const days = weekdays(70);
  const flat = (falls: Record<string, number>, on = days) => {
    let price = 100;
    return { dates: on, closes: on.map((day) => (price *= 1 + (falls[day] ?? 0) / 100)) };
  };
  const without = (day: string) => days.filter((one) => one !== day);
  // A$1,500 and A$500.
  const book = [held('AAA', 1000), held('BBB.AX', 500)];
  const read = (closes: Parameters<typeof worstDays>[1], holdings = book, asxDays = days) => {
    const found = worstDays(holdings, closes, 1.5, asxDays)!;
    if (found.status !== 'ready') throw new Error('expected days');
    return found;
  };
  const rounded = (found: ReturnType<typeof read>) => found.worst.map(({ day, pct, moves }) => [day, Number(pct.toFixed(6)), ...moves.map((move) => move.pct === null ? null : Number(move.pct.toFixed(6)))]);

  it('sets each ASX day beside the New York day that closed that morning', () => {
    // New York falls 10% on Tuesday 10 November, the ASX share 2% the next day: A$150 and A$10 of A$2,000.
    const found = read({ AAA: flat({ '2026-11-10': -10 }), 'BBB.AX': flat({ '2026-11-11': -2 }) });
    expect(rounded(found)).toEqual([['2026-11-11', -8, -10, -2]]);
    expect(found).toMatchObject({ leastCoveredPct: 100, leftOut: [] });
    // 70 days are 69 moves, and on the first of them New York has no close before to move from.
    expect(found.days).toHaveLength(68);
  });

  it('takes a US move once when New York is shut the next day', () => {
    // Down 10% on Wednesday 25 November, then Thanksgiving. The ASX has the fall on Thursday 26. On Friday 27 the
    // US share is a blank, and the ASX share's 4% is A$20 of all A$2,000.
    const found = read({ AAA: flat({ '2026-11-25': -10 }, without('2026-11-26')), 'BBB.AX': flat({ '2026-11-27': -4 }) });
    expect(rounded(found)).toEqual([['2026-11-26', -7.5, -10, 0], ['2026-11-27', -1, null, -4]]);
    expect(found.worst[1]).toMatchObject({ coveredPct: 100, fell: 1, unknown: 0 });
  });

  it('puts the US days an ASX holiday missed into the next ASX day', () => {
    // The ASX is shut on Wednesday 4 November. New York falls 10% on Tuesday 3 and again on Wednesday 4.
    // 0.9 x 0.9 = 0.81, so Thursday 5 has 19% of A$1,500 = A$285.
    const open = without('2026-11-04');
    const found = read({ AAA: flat({ '2026-11-03': -10, '2026-11-04': -10 }), 'BBB.AX': flat({}, open) }, book, open);
    expect(rounded(found)).toEqual([['2026-11-05', -14.25, -19, 0]]);
  });

  it('weighs every day by today\'s money', () => {
    // The second fall is from a lower price, and still 10% of the same A$1,500.
    const found = read({ AAA: flat({ '2026-10-06': -10, '2026-11-10': -10 }), 'BBB.AX': flat({}) });
    expect(rounded(found)).toEqual([['2026-11-11', -7.5, -10, 0], ['2026-10-07', -7.5, -10, 0]]);
  });

  it('leaves a share blank before it was listed, and says how much of the money is left', () => {
    const late = { AAA: flat({ '2026-10-06': -10 }), 'BBB.AX': flat({}, days.slice(-30)) };
    const found = read(late);
    expect(found.worst[0]).toMatchObject({ day: '2026-10-07', coveredPct: 75, fell: 1, unknown: 1, moves: [{ symbol: 'AAA' }, { symbol: 'BBB.AX', pct: null }] });
    // Of the A$1,500 that had a price.
    expect(found.worst[0]!.pct).toBeCloseTo(-10, 9);
    expect(found).toMatchObject({ leastCoveredPct: 75, leftOut: [] });
    // Had the new share been most of the money, only its own 29 days would have a figure.
    expect(worstDays([held('AAA', 100), held('BBB.AX', 500)], late, 1.5, days)).toEqual({ status: 'not_enough', count: 29, leftOut: [] });
  });

  it('does not make one day of a long stretch without prices', () => {
    // No ASX close from Monday 2 to Friday 13 November, then 40% lower.
    const kept = days.filter((day) => day < '2026-11-02' || day > '2026-11-13');
    const found = read({ AAA: flat({}), 'BBB.AX': flat({ '2026-11-16': -40 }, kept) });
    expect(found.worst).toEqual([]);
    expect(found.days.find(({ day }) => day === '2026-11-16')).toMatchObject({ unknown: 1, coveredPct: 75 });
  });

  it('names a share whose closes could not be read', () => {
    expect(read({ AAA: flat({}), 'BBB.AX': null })).toMatchObject({ leastCoveredPct: 75, leftOut: [{ symbol: 'BBB.AX', reason: 'read' }] });
    expect(worstDays(book, { AAA: null, 'BBB.AX': flat({}) }, 1.5, days)).toEqual({ status: 'not_enough', count: 0, leftOut: [{ symbol: 'AAA', reason: 'read' }] });
  });

  it('uses a one-market book\'s own days', () => {
    expect(rounded(read({ AAA: flat({ '2026-11-10': -10 }) }, [held('AAA', 1000)]))).toEqual([['2026-11-10', -10, -10]]);
    expect(rounded(read({ 'BBB.AX': flat({ '2026-11-10': -10 }) }, [held('BBB.AX', 500)]))).toEqual([['2026-11-10', -10, -10]]);
  });

  it('says nothing from 59 days and something from 60, and leaves out a day still trading', () => {
    const closes = (count: number, patch = {}) => ({ AAA: { ...flat({}, days.slice(-count)), ...patch } });
    const alone = [held('AAA', 1000)];
    expect(worstDays(alone, closes(60), 1.5, [])).toEqual({ status: 'not_enough', count: 59, leftOut: [] });
    expect(worstDays(alone, closes(61), 1.5, [])).toMatchObject({ status: 'ready' });
    expect(worstDays(alone, closes(61, { lastDayFinished: false }), 1.5, [])).toMatchObject({ status: 'not_enough', count: 59 });
    // The index already has Thursday 24 December, and the ASX share does not: no day is made of New York alone.
    const open = read({ AAA: flat({ '2026-12-23': -10 }), 'BBB.AX': { ...flat({}), lastDayFinished: false } });
    expect(open.days[open.days.length - 1]!.day).toBe('2026-12-23');
    expect(open.worst).toEqual([]);
  });

  it('gives ten days at most, the deepest first', () => {
    const falls = Object.fromEntries(days.slice(1, 13).map((day, at) => [day, -(at + 1)]));
    const found = read({ AAA: flat(falls) }, [held('AAA', 1000)]);
    expect(found.worst.map(({ pct }) => Math.round(pct))).toEqual([-12, -11, -10, -9, -8, -7, -6, -5, -4, -3]);
  });

  it('counts the days most of them fell, and neither way when a price is missing', () => {
    const day = (fell: number, unknown: number) => ({ day: '', pct: 0, coveredPct: 100, moves: [], fell, unknown });
    // With three names needed: yes, no, could be, yes, and no even with the one not known.
    expect(fellTogether([day(3, 0), day(2, 0), day(2, 1), day(3, 1), day(1, 1)], 3)).toEqual({ times: 2, of: 4 });
  });
});
