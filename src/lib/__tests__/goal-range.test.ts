import { describe, expect, it } from 'vitest';
import { rangeWords, replayPlan, type MarketHistory, type RangePlan } from '../goal-range';

/** Made-up moves, the first in Jan 1990. */
const history = (moves: number[]): MarketHistory => ({ firstMonth: '1990-01', moves });
const steady = (n: number, move: number) => new Array<number>(n).fill(move);
const uneven = (n: number) => Array.from({ length: n }, (_, i) => 1.005 + 0.04 * Math.sin(i * 1.7) + 0.01 * Math.sin(i / 23));
const plan = (over: Partial<RangePlan> = {}): RangePlan => ({ startAmount: 1000, monthlyAmount: 0, years: 1, ...over });
function ready(moves: number[], wanted: RangePlan) {
  const range = replayPlan(history(moves), wanted);
  if (range.status !== 'ready') throw new Error(range.status);
  return range;
}
/** The slow way: one stretch at a time. */
const ends = (moves: number[], { startAmount, monthlyAmount, years }: RangePlan) =>
  Array.from({ length: moves.length - years * 12 + 1 }, (_, s) => moves.slice(s, s + years * 12).reduce((held, move) => held * move + monthlyAmount, startAmount));

describe('replayPlan', () => {
  it('gives the separate count and the dates, and never how many overlapping stretches it replayed', () => {
    const range = ready(uneven(250), plan({ years: 5 }));
    expect(range).toMatchObject({ separate: 4, firstMonth: '1990-01', lastMonth: '2010-10' });
    expect(Object.values(range)).not.toContain(191);
  });
  it('adds each month at its end, after the move', () => {
    const { points } = ready(steady(240, 1.01), plan({ monthlyAmount: 100 }));
    const expected = 1000 * 1.01 ** 12 + (100 * (1.01 ** 12 - 1)) / 0.01;
    expect(points).toHaveLength(13);
    expect(points[1]!.middle).toBeCloseTo(1110, 2);
    expect(points[12]!.worst).toBeCloseTo(expected, 2);
    expect(points[12]!.best).toBeCloseTo(expected, 2);
  });
  it('keeps the months in order: a fall after the deposits costs more than one before them', () => {
    const fallFirst = [0.5, ...steady(11, 1)];
    const fallLast = [...steady(11, 1), 0.5];
    const wanted = plan({ startAmount: 0, monthlyAmount: 100 });
    const { points, worstBegan, bestBegan } = ready([...fallFirst, ...fallLast], wanted);
    expect(points[12]).toMatchObject({ worst: 650, best: 1200 });
    expect([worstBegan, bestBegan]).toEqual(['1991-01', '1990-01']);
  });
  it('matches a slow count, from the worst stretch to the best', () => {
    const moves = uneven(200);
    const wanted = plan({ years: 2, monthlyAmount: 50 });
    const range = ready(moves, wanted);
    const slow = ends(moves, wanted);
    const last = range.points[24]!;
    expect(last.worst).toBeCloseTo(Math.min(...slow), 2);
    expect(last.best).toBeCloseTo(Math.max(...slow), 2);
    expect(slow.filter((end) => end < last.middle - 0.01).length).toBe(slow.filter((end) => end > last.middle + 0.01).length);
  });
  it('draws nothing from one separate stretch, and draws from two', () => {
    expect(replayPlan(history(uneven(479)), plan({ years: 20 }))).toMatchObject({ status: 'only_one', separate: 1 });
    expect(replayPlan(history(uneven(480)), plan({ years: 20 }))).toMatchObject({ status: 'ready', separate: 2 });
    expect(replayPlan(history(uneven(239)), plan({ years: 20 }))).toMatchObject({ status: 'too_short', separate: 0 });
  });
  it('gives a goal too near or too far its own answer', () => {
    for (const years of [0.5, 11.4 / 12, 30.05, 100]) expect(replayPlan(history(uneven(1204)), plan({ years }))).toEqual({ status: 'outside_years' });
  });
  it('holds its limits to the nearest month, as it does the replay', () => {
    expect(replayPlan(history(uneven(1204)), plan({ years: 0.999 }))).toEqual(replayPlan(history(uneven(1204)), plan({ years: 1 })));
    expect(replayPlan(history(uneven(1204)), plan({ years: 30.001 }))).toEqual(replayPlan(history(uneven(1204)), plan({ years: 30 })));
  });
  it.each([
    ['no time left', { years: 0 }],
    ['a length that is not a number', { years: Number.NaN }],
    ['nothing to replay', { startAmount: 0 }],
    ['money below nought', { monthlyAmount: -1 }],
  ])('refuses %s', (_, over) => {
    expect(replayPlan(history(uneven(1200)), plan(over))).toEqual({ status: 'unreadable' });
  });
  it.each([
    ['no months', { firstMonth: '1990-01', moves: [] }],
    ['a move of nought', { firstMonth: '1990-01', moves: [...steady(40, 1), 0] }],
    ['a first month that is not one', { firstMonth: '1990-13', moves: steady(40, 1) }],
  ])('refuses a history with %s', (_, broken) => {
    expect(replayPlan(broken, plan())).toEqual({ status: 'unreadable' });
  });
});

describe('rangeWords', () => {
  const words = (moves: number[], wanted: RangePlan, currency = 'USD') => rangeWords(wanted, currency, replayPlan(history(moves), wanted));

  it('says the worst as plainly as the best, and keeps what is left out one tap down', () => {
    const moves = [0.5, ...steady(23, 1)];
    expect(words(moves, plan(), 'AUD')).toEqual({
      lead: [
        'The worst began in Jan 1990 and ended at A$500.',
        'The middle one ended at A$1,000.',
        'The best began in Feb 1990 and ended at A$1,000.',
        'US market history: 2 separate 1-year stretches since 1990.',
        'This is what happened before, not a forecast.',
      ],
      about: [
        'The range uses every 1-year stretch from Jan 1990 to Dec 1991.',
        'Most of them share months with each other, so they are not separate tries.',
        'Returns are for the whole US share market, in US dollars, with dividends put back in.',
        'They are before costs and tax.',
        'These amounts are not adjusted for inflation.',
        'Your goal is not in US dollars, so the exchange rate would add a swing this does not show.',
      ],
    });
  });
  it('says inflation is left out beside the range from 10 years on, and only once', () => {
    const line = 'These amounts are not adjusted for inflation.';
    const long = words(uneven(240), plan({ years: 10 }));
    const short = words(uneven(240), plan({ years: 9.5 }));
    expect(words(uneven(240), plan({ years: 9.97 }))).toEqual(long);
    expect([long.lead.includes(line), long.about.includes(line)]).toEqual([true, false]);
    expect([short.lead.includes(line), short.about.includes(line)]).toEqual([false, true]);
  });
  it('leaves the exchange rate line out for a US dollar goal', () => {
    expect(words(uneven(240), plan()).about.join(' ')).not.toContain('exchange rate');
  });
  it('writes a length that is not whole years', () => {
    expect(words(uneven(240), plan({ years: 7.5 })).lead).toContain('US market history: 2 separate stretches of 7 years 6 months since 1990.');
  });
  it('says there is only one to go on', () => {
    expect(words(uneven(300), plan({ years: 20 }))).toEqual({ lead: ["Only one separate 20-year stretch to go on, so there's no range to draw."], about: [] });
  });
  it('says which goals it covers when one is too far away', () => {
    expect(words(uneven(1204), plan({ years: 40 }))).toEqual({ lead: ['This range is only worked out for goals 1 to 30 years away.'], about: [] });
  });
  it('gives no rate, no odds and no promise', () => {
    const said = [words(steady(240, 1.01), plan()), words(uneven(240), plan({ years: 10 })), words(uneven(60), plan({ years: 10 })), words([], plan())];
    expect(JSON.stringify(said)).not.toMatch(/always|never|\ball\b|none|in 10\b|chance|probab|likely|odds|expect|will|%/i);
  });
});
