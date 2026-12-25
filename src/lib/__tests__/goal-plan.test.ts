import { describe, expect, it } from 'vitest';
import { daysBetween, formatDay, formatRate, formatSpan, isDay, monthsBetween, pathValueOn, readGoal, standingOn, valueAfter, type GoalPlan } from '../goal';

/** $10,000 to double in ten years with nothing added: the rate is 2^(1/10) - 1, by hand 7.1773%. */
const doubling: GoalPlan = { kind: 'amount', targetValue: 20000, targetDate: '2036-01-01', startAmount: 10000, startDate: '2026-01-01', monthlyAddition: 0, currency: 'USD' };
const plan = (change: Partial<GoalPlan>): GoalPlan => ({ ...doubling, ...change });

describe('a calendar day', () => {
  it.each(['2027-02-28', '2028-02-29', '2035-12-31'])('%s is a day', (day) => expect(isDay(day)).toBe(true));
  it.each(['2027-02-29', '2027-02-30', '2027-13-01', '2027-00-10', '2027-2-3', '31 Dec 2035', '', null, 20351231])('%s is not a day', (day) => expect(isDay(day)).toBe(false));

  it('is written the way a reader reads it', () => {
    expect(formatDay('2035-12-31')).toBe('31 Dec 2035');
    expect(formatDay('2027-02-03')).toBe('3 Feb 2027');
    expect(formatDay('soon')).toBe('soon');
  });
});

describe('days between two days', () => {
  it.each([['2026-12-24', '2026-12-25', 1], ['2026-12-24', '2026-12-24', 0], ['2027-01-01', '2026-12-31', -1], ['2028-02-28', '2028-03-01', 2]])('%s to %s is %d', (from, to, days) => {
    expect(daysBetween(from, to)).toBe(days);
  });

  it('is nothing when either is not a day', () => {
    expect(daysBetween('today', '2026-12-25')).toBeNull();
    expect(daysBetween('2026-12-24', '2026-02-30')).toBeNull();
  });
});

describe('a rate and a length of time, as a reader reads them', () => {
  it.each([[10.1598, '10.2%'], [7.1773, '7.2%'], [8, '8%'], [10, '10%'], [0.5, '0.5%'], [19.96, '20%'], [60.72, '61%'], [41.42, '41%'], [100, '100%']])('%d is %s', (pct, text) => {
    expect(formatRate(pct)).toBe(text);
  });

  it.each([[60, '5 years'], [12, '1 year'], [7, '7 months'], [1, '1 month'], [0.2, '1 month'], [65, '5 years and 5 months'], [13, '1 year and 1 month'], [119.6, '10 years']])('%d months is %s', (months, text) => {
    expect(formatSpan(months)).toBe(text);
  });
});

describe('months between two days', () => {
  it.each([
    ['2026-01-15', '2026-07-15', 6],
    ['2026-01-01', '2036-01-01', 120],
    // The 31st has no twin in February: the month ends on its last day.
    ['2026-01-31', '2026-02-28', 1],
    // A leap day's year ends on 28 February.
    ['2024-02-29', '2025-02-28', 12],
  ])('%s to %s is %d', (from, to, months) => expect(monthsBetween(from, to)).toBe(months));

  it('counts part of a month by its days', () => {
    // 15 Jan to 30 Jan is 15 of the 31 days to 15 Feb.
    expect(monthsBetween('2026-01-15', '2026-01-30')).toBeCloseTo(15 / 31, 10);
    // One whole month to 28 Feb, then 1 of the 31 days to 31 Mar.
    expect(monthsBetween('2026-01-31', '2026-03-01')).toBeCloseTo(1 + 1 / 31, 10);
  });

  it.each([['2026-07-15', '2026-07-15'], ['2026-07-15', '2026-01-15'], ['2026-07-15', 'later'], ['never', '2026-07-15']])('%s to %s is none', (from, to) => {
    expect(monthsBetween(from, to)).toBe(0);
  });
});

describe('what a start and a monthly addition come to', () => {
  it('grows the start by the yearly rate over twelve months', () => {
    expect(valueAfter(1000, 0, 10, 12)).toBeCloseTo(1100, 6);
    expect(valueAfter(1000, 0, 10, 24)).toBeCloseTo(1210, 6);
  });

  it('adds each month with no growth', () => {
    expect(valueAfter(0, 100, 0, 12)).toBe(1200);
    expect(valueAfter(1000, 100, 0, 6)).toBe(1600);
  });

  it('grows each addition from the end of its month', () => {
    // 1% a month is 12.6825% a year; twelve additions of 100 come to 100 x (1.01^12 - 1) / 0.01.
    const yearly = (Math.pow(1.01, 12) - 1) * 100;
    expect(valueAfter(0, 100, yearly, 12)).toBeCloseTo(1268.2503, 3);
  });

  it('lands no addition in a part month, and grows what is there', () => {
    expect(valueAfter(0, 100, 10, 0.5)).toBe(0);
    expect(valueAfter(1000, 100, 10, 12.5)).toBeCloseTo(valueAfter(1000, 100, 10, 12) * Math.pow(1.1, 0.5 / 12), 6);
  });
});

describe('the growth an amount goal needs', () => {
  it('is the steady yearly rate that reaches the figure on the date', () => {
    const read = readGoal(doubling);
    expect(read.status).toBe('needs');
    expect(read.yearlyPct).toBeCloseTo(7.1773, 3);
    expect(read).toMatchObject({ endAmount: 20000, months: 120, paidIn: 10000, fromGrowth: 10000, veryHigh: false, highLines: [] });
    expect(read.lines).toEqual(['Reaching US$20,000 by 1 Jan 2036 needs about 7.2% a year.', 'You would put in US$10,000 and growth has to add US$10,000.']);
  });

  it('counts the monthly additions as the reader\'s own money', () => {
    const yearly = (Math.pow(1.01, 12) - 1) * 100;
    const read = readGoal(plan({ startAmount: 0, monthlyAddition: 100, targetValue: 1268.25, targetDate: '2027-01-01' }));
    expect(read.yearlyPct).toBeCloseTo(yearly, 2);
    expect(read).toMatchObject({ status: 'needs', paidIn: 1200 });
    expect(read.fromGrowth).toBeCloseTo(68.25, 6);
  });

  it('writes the amounts in the plan\'s own currency', () => {
    expect(readGoal(plan({ currency: 'AUD' })).lines).toEqual(['Reaching A$20,000 by 1 Jan 2036 needs about 7.2% a year.', 'You would put in A$10,000 and growth has to add A$10,000.']);
  });

  it('says so calmly when the rate is very high: the rate, then the same fact as arithmetic', () => {
    // Doubling in two years is 41.4% a year.
    const read = readGoal(plan({ targetDate: '2028-01-01' }));
    expect(read.yearlyPct).toBeCloseTo(41.4214, 3);
    expect(read.veryHigh).toBe(true);
    expect(read.highLines).toEqual(['41% a year is very high.', 'It asks your money to grow about 2 times over in 2 years.']);
    expect(read.lines).toEqual(['Reaching US$20,000 by 1 Jan 2028 needs about 41% a year.', 'You would put in US$10,000 and growth has to add US$10,000.', ...read.highLines]);
  });

  it('says a very high rate over a short time as a percent, not as times over', () => {
    // 10,000 to 12,000 in one year is 20% a year.
    const read = readGoal(plan({ targetValue: 12000, targetDate: '2027-01-01' }));
    expect(read.yearlyPct).toBeCloseTo(20, 6);
    expect(read.highLines).toEqual(['20% a year is very high.', 'It asks your money to grow by about 20% in 1 year.']);
  });

  it('is not called very high at the line itself, only above it', () => {
    // 10,000 at exactly 15% for a year is 11,500; a dollar more needs a little over 15%.
    expect(readGoal(plan({ targetValue: 11490, targetDate: '2027-01-01' }))).toMatchObject({ status: 'needs', veryHigh: false, highLines: [] });
    expect(readGoal(plan({ targetValue: 11510, targetDate: '2027-01-01' })).veryHigh).toBe(true);
  });

  it('never says the goal will be met', () => {
    for (const each of [doubling, plan({ targetDate: '2028-01-01' }), plan({ kind: 'yearly_rate', targetValue: 8 })]) {
      expect(readGoal(each).lines.join(' ')).not.toMatch(/you will|will reach|guarantee|on track to/i);
    }
  });
});

describe('an amount goal with no rate to show', () => {
  it('a target the start already meets needs no growth', () => {
    const read = readGoal(plan({ startAmount: 25000 }));
    expect(read).toMatchObject({ status: 'already_there', yearlyPct: 0, endAmount: 20000, fromGrowth: 0 });
    expect(read.lines).toEqual(['You already have US$20,000 or more.']);
  });

  it('additions that reach the figure need no growth', () => {
    // 10,000 plus 120 additions of 100 is 22,000.
    const read = readGoal(plan({ monthlyAddition: 100 }));
    expect(read).toMatchObject({ status: 'additions_reach_it', yearlyPct: 0, endAmount: 20000, paidIn: 22000, fromGrowth: 0 });
    expect(read.lines).toEqual(['What you add reaches US$20,000 by 1 Jan 2036 with no growth at all.']);
  });

  it.each(['2026-01-01', '2025-06-30'])('a date of %s has passed before the plan starts', (targetDate) => {
    const read = readGoal(plan({ targetDate }));
    expect(read).toMatchObject({ status: 'date_passed', yearlyPct: null, endAmount: null, months: 0 });
    expect(read.lines).toEqual(['That date has passed.', 'Choose a later one.']);
  });

  it('nothing to start from and nothing added is nothing to grow', () => {
    const read = readGoal(plan({ startAmount: 0 }));
    expect(read).toMatchObject({ status: 'nothing_to_grow', yearlyPct: null, endAmount: null });
    expect(read.lines).toEqual(['With nothing to start from and nothing added each month there is nothing to grow.', 'Enter a starting amount or a monthly amount.']);
  });

  it('a zero start with a date before the first addition is nothing to grow either', () => {
    const read = readGoal(plan({ startAmount: 0, monthlyAddition: 500, targetDate: '2026-01-20' }));
    expect(read.status).toBe('nothing_to_grow');
    expect(read.lines).toEqual(['No monthly amount lands before that date, so there is nothing to grow.', 'Choose a later date or enter a starting amount.']);
  });

  it('a zero start with additions has a rate', () => {
    const read = readGoal(plan({ startAmount: 0, monthlyAddition: 100, targetValue: 20000 }));
    expect(read.status).toBe('needs');
    // 120 additions of 100 are 12,000, so growth has to supply the other 8,000.
    expect(read).toMatchObject({ paidIn: 12000, fromGrowth: 8000 });
    expect(valueAfter(0, 100, read.yearlyPct as number, 120)).toBeCloseTo(20000, 4);
  });

  it('a figure no steady rate reaches is said to be out of range, with no number', () => {
    // A million times the start in one year.
    const read = readGoal(plan({ startAmount: 100, targetValue: 100_000_000, targetDate: '2027-01-01' }));
    expect(read).toMatchObject({ status: 'out_of_range', yearlyPct: null, endAmount: null, fromGrowth: null });
    expect(read.lines).toEqual(['No steady yearly rate reaches US$100,000,000 by 1 Jan 2027 from here.', 'A later date or a larger monthly amount would bring it into range.']);
  });

  it.each([
    { targetValue: Number.NaN },
    { targetValue: 0 },
    { startAmount: -1 },
    { monthlyAddition: Number.POSITIVE_INFINITY },
    { targetDate: '2036-02-30' },
    { startDate: 'today' },
    { kind: 'percent' as GoalPlan['kind'] },
  ])('a plan with %o is unreadable, not worked out', (change) => {
    expect(readGoal(plan(change))).toMatchObject({ status: 'unreadable', yearlyPct: null, endAmount: null, lines: ['This goal could not be read.'] });
  });
});

describe('a yearly rate goal', () => {
  const rate = plan({ kind: 'yearly_rate', targetValue: 10, targetDate: '2028-01-01', startAmount: 1000 });

  it('shows what the stated rate comes to by the date', () => {
    const read = readGoal(rate);
    expect(read).toMatchObject({ status: 'stated', yearlyPct: 10, veryHigh: false, months: 24, paidIn: 1000 });
    expect(read.endAmount).toBeCloseTo(1210, 6);
    expect(read.fromGrowth).toBeCloseTo(210, 6);
    expect(read.lines).toEqual(['10% a year would come to about US$1,210 by 1 Jan 2028, if every year matched it.', 'You would put in US$1,000.']);
  });

  it('says a very high stated rate is very high', () => {
    const read = readGoal({ ...rate, targetValue: 40 });
    expect(read.veryHigh).toBe(true);
    // 1.4 x 1.4 is 1.96.
    expect(read.highLines).toEqual(['40% a year is very high.', 'It asks your money to grow about 2 times over in 2 years.']);
    expect(read.lines).toEqual(['40% a year would come to about US$1,960 by 1 Jan 2028, if every year matched it.', 'You would put in US$1,000.', ...read.highLines]);
  });

  it('has nothing to grow from a zero start with nothing added', () => {
    expect(readGoal({ ...rate, startAmount: 0 }).status).toBe('nothing_to_grow');
  });
});

describe('the samples on the setup drawing (goal-setup-v3)', () => {
  // The drawing's reader has A$82,000 and adds A$500 a month, from the end of June 2026.
  const drawn = (change: Partial<GoalPlan>): GoalPlan => ({ kind: 'amount', targetValue: 250000, targetDate: '2034-06-30', startAmount: 82000, startDate: '2026-06-30', monthlyAddition: 500, currency: 'AUD', ...change });

  it('A$250,000 by June 2034 needs 10.2% a year, and growth has to add A$120,000', () => {
    const read = readGoal(drawn({}));
    expect(read).toMatchObject({ status: 'needs', months: 96, paidIn: 130000, fromGrowth: 120000, veryHigh: false });
    expect(read.lines).toEqual(['Reaching A$250,000 by 30 Jun 2034 needs about 10.2% a year.', 'You would put in A$130,000 and growth has to add A$120,000.']);
  });

  it('8% a year would come to A$218,000', () => {
    const read = readGoal(drawn({ kind: 'yearly_rate', targetValue: 8 }));
    expect(read.endAmount).toBeCloseTo(217903.59, 1);
    expect(read.lines).toEqual(['8% a year would come to about A$218,000 by 30 Jun 2034, if every year matched it.', 'You would put in A$130,000.']);
  });

  it('A$1,000,000 by June 2031 needs 61% a year, said in the drawing\'s own words', () => {
    const read = readGoal(drawn({ targetValue: 1_000_000, targetDate: '2031-06-30' }));
    expect(read).toMatchObject({ status: 'needs', paidIn: 112000, fromGrowth: 888000, veryHigh: true });
    expect(read.highLines).toEqual(['61% a year is very high.', 'It asks your money to grow about 11 times over in 5 years.']);
  });
});

describe('one sentence a line', () => {
  it('no line of a read or a standing runs two sentences together', () => {
    const drawn: GoalPlan = { kind: 'amount', targetValue: 1_000_000, targetDate: '2031-06-30', startAmount: 82000, startDate: '2026-06-30', monthlyAddition: 500, currency: 'AUD' };
    const plans = [doubling, drawn, plan({ kind: 'yearly_rate', targetValue: 40 }), plan({ startAmount: 0 }), plan({ targetDate: '2025-01-01' }), plan({ startAmount: 100, targetValue: 100_000_000, targetDate: '2027-01-01' })];
    const lines = plans.flatMap((each) => [...readGoal(each).lines, ...standingOn(each, '2031-01-01', 15000).lines, ...standingOn(each, '2040-01-01', 15000).lines]);
    expect(lines.length).toBeGreaterThan(20);
    for (const line of lines) expect(line, line).not.toMatch(/[.!?] +[A-Z]/);
  });
});

describe('where the path sits on a day', () => {
  it('starts at the starting amount and ends at the figure', () => {
    expect(pathValueOn(doubling, '2026-01-01')).toBe(10000);
    expect(pathValueOn(doubling, '2025-03-01')).toBe(10000);
    expect(pathValueOn(doubling, '2036-01-01')).toBe(20000);
    expect(pathValueOn(doubling, '2040-06-01')).toBe(20000);
  });

  it('follows the steady rate between', () => {
    // Half way through a doubling is the square root of two.
    expect(pathValueOn(doubling, '2031-01-01')).toBeCloseTo(10000 * Math.SQRT2, 4);
  });

  it('with additions that need no growth, is what has been put in so far, up to the figure', () => {
    const adding = plan({ monthlyAddition: 100 });
    expect(pathValueOn(adding, '2027-01-01')).toBe(11200);
    expect(pathValueOn(adding, '2035-12-01')).toBe(20000);
  });

  it('for a rate goal, ends at what the rate comes to', () => {
    const rate = plan({ kind: 'yearly_rate', targetValue: 10, targetDate: '2028-01-01', startAmount: 1000 });
    expect(pathValueOn(rate, '2027-01-01')).toBeCloseTo(1100, 6);
    expect(pathValueOn(rate, '2029-01-01')).toBeCloseTo(1210, 6);
  });

  it('is nothing when the plan has no path or the day is not a day', () => {
    expect(pathValueOn(plan({ startAmount: 0 }), '2031-01-01')).toBeNull();
    expect(pathValueOn(plan({ targetDate: '2025-01-01' }), '2031-01-01')).toBeNull();
    expect(pathValueOn(doubling, 'tomorrow')).toBeNull();
  });
});

describe('ahead or behind, and by how much', () => {
  // On 1 Jan 2031 the path says 14,142.
  const day = '2031-01-01';

  it('ahead by the gap above the path', () => {
    const standing = standingOn(doubling, day, 15000);
    expect(standing.status).toBe('ahead');
    expect(standing.expected).toBeCloseTo(14142.14, 2);
    expect(standing.difference).toBeCloseTo(857.86, 2);
    expect(standing.lines).toEqual(['You have US$15,000.', 'The path says US$14,142 by now: US$858 ahead.']);
  });

  it('behind by the gap below it', () => {
    const standing = standingOn(doubling, day, 13000);
    expect(standing.status).toBe('behind');
    expect(standing.difference).toBeCloseTo(-1142.14, 2);
    expect(standing.lines).toEqual(['You have US$13,000.', 'The path says US$14,142 by now: US$1,142 behind.']);
  });

  it.each([14142, 14280, 14005])('%d is on the path, within one percent of it', (current) => {
    const standing = standingOn(doubling, day, current);
    expect(standing.status).toBe('on_path');
    expect(standing.lines).toEqual([`You have US$${current.toLocaleString('en-US')}.`, 'The path says US$14,142 by now, so you are on it.']);
  });

  it.each([[14290, 'ahead'], [13995, 'behind']])('%d is just outside it: %s', (current, status) => {
    expect(standingOn(doubling, day, current).status).toBe(status);
  });

  it('a reader at or past the figure has reached it, on any day', () => {
    for (const on of ['2027-01-01', day, '2040-01-01']) {
      expect(standingOn(doubling, on, 20500)).toMatchObject({ status: 'reached', expected: 20000, difference: 500, lines: ['You have US$20,500, at or past your goal of US$20,000.'] });
    }
    expect(standingOn(doubling, day, 20000).status).toBe('reached');
  });

  it('after the date, says how far short the reader is', () => {
    expect(standingOn(doubling, '2036-06-01', 18000)).toMatchObject({
      status: 'date_passed', expected: 20000, difference: -2000,
      lines: ['The date you set, 1 Jan 2036, has passed.', 'You have US$18,000, US$2,000 short of your goal of US$20,000.'],
    });
  });

  it('on the date itself the reader is still measured against the path', () => {
    expect(standingOn(doubling, '2036-01-01', 18000)).toMatchObject({ status: 'behind', expected: 20000, difference: -2000 });
  });

  it('a rate goal after its date is measured against what the path came to', () => {
    const rate = plan({ kind: 'yearly_rate', targetValue: 10, targetDate: '2028-01-01', startAmount: 1000 });
    expect(standingOn(rate, '2028-03-01', 1300).lines).toEqual(['The date you set, 1 Jan 2028, has passed.', 'You have US$1,300, US$90 past the US$1,210 the path came to.']);
    expect(standingOn(rate, '2028-03-01', 1000).lines).toEqual(['The date you set, 1 Jan 2028, has passed.', 'You have US$1,000, US$210 short of the US$1,210 the path came to.']);
    // A rate goal has no figure to reach early: far above the path is ahead, not reached.
    expect(standingOn(rate, '2027-01-01', 5000).status).toBe('ahead');
  });

  it('a reader who started at the figure and fell below it is behind it', () => {
    const met = plan({ startAmount: 25000 });
    expect(standingOn(met, day, 19000)).toMatchObject({ status: 'behind', expected: 20000, difference: -1000 });
    expect(standingOn(met, day, 26000).status).toBe('reached');
  });

  it('a plan with no path gives its own reason and compares nothing', () => {
    expect(standingOn(plan({ startAmount: 0 }), day, 500)).toMatchObject({ status: 'no_path', expected: null, difference: null, lines: [expect.stringContaining('nothing to grow'), 'Enter a starting amount or a monthly amount.'] });
    expect(standingOn(plan({ targetDate: '2025-01-01' }), day, 500)).toMatchObject({ status: 'no_path', lines: ['That date has passed.', 'Choose a later one.'] });
    expect(standingOn(plan({ targetValue: Number.NaN }), day, 500)).toMatchObject({ status: 'no_path', lines: ['This goal could not be read.'] });
  });

  it.each([Number.NaN, -5, Number.POSITIVE_INFINITY])('a figure of %d is not compared', (current) => {
    expect(standingOn(doubling, day, current)).toEqual({ status: 'no_figure', expected: null, difference: null, lines: ['There is no figure to compare with the path.'] });
  });

  it('says two figures and a gap, and nothing about what to do', () => {
    for (const current of [13000, 14142, 15000, 20500]) {
      expect(standingOn(doubling, day, current).lines.join(' ')).not.toMatch(/should|buy|sell|you will|on track to|guarantee/i);
    }
  });
});

describe('a goal with no date', () => {
  const start = { targetDate: null, startAmount: 82000, startDate: '2026-12-24', monthlyAddition: 500, currency: 'AUD' } as const;

  it('an amount has no rate and no path, and says what a date would add', () => {
    const goal = plan({ ...start, kind: 'amount', targetValue: 250000 });
    const read = readGoal(goal);
    expect(read).toMatchObject({ status: 'no_date', yearlyPct: null, endAmount: null, months: null, paidIn: null, fromGrowth: null });
    expect(read.lines).toEqual(['A$168,000 to go, with no date set.', 'Add a date to see the yearly growth it needs.']);
    expect(pathValueOn(goal, '2027-12-24')).toBeNull();
    // Nothing to be ahead of or behind, however long it takes.
    expect(standingOn(goal, '2040-01-01', 90000)).toMatchObject({ status: 'no_path', expected: null, difference: null });
    expect(standingOn(goal, '2040-01-01', 250000).status).toBe('reached');
  });

  it('a yearly rate has a path that goes on', () => {
    // 8% a year on $10,000 with nothing added: $10,800 after one year and $11,664 after two, by hand.
    const goal = plan({ kind: 'yearly_rate', targetValue: 8, targetDate: null });
    expect(readGoal(goal)).toMatchObject({ status: 'stated', yearlyPct: 8, endAmount: null, months: null, veryHigh: false });
    expect(readGoal(goal).lines).toEqual(['Your goal is 8% a year, with no end date.']);
    expect(pathValueOn(goal, '2025-06-01')).toBeCloseTo(10000, 6);
    expect(pathValueOn(goal, '2027-01-01')).toBeCloseTo(10800, 6);
    expect(pathValueOn(goal, '2028-01-01')).toBeCloseTo(11664, 6);
    expect(standingOn(goal, '2028-01-01', 11000)).toMatchObject({ status: 'behind' });
    expect(standingOn(goal, '2028-01-01', 12000)).toMatchObject({ status: 'ahead' });
    // With no date there is no day it can pass.
    expect(standingOn(goal, '2090-01-01', 11000).status).toBe('behind');
  });

  it('a very high rate is still said plainly, and a goal already met is met', () => {
    const high = readGoal(plan({ kind: 'yearly_rate', targetValue: 61, targetDate: null }));
    expect(high.veryHigh).toBe(true);
    expect(high.lines).toEqual(['Your goal is 61% a year, with no end date.', '61% a year is very high.']);
    expect(readGoal(plan({ targetValue: 10000, targetDate: null }))).toMatchObject({ status: 'already_there', yearlyPct: 0, endAmount: 10000 });
    expect(readGoal(plan({ startAmount: 0, targetDate: null })).status).toBe('nothing_to_grow');
  });

  it('a date that is not a day is still unreadable, never read as no date', () => {
    expect(readGoal(plan({ targetDate: '' })).status).toBe('unreadable');
    expect(readGoal(plan({ targetDate: '2027-02-30' })).status).toBe('unreadable');
  });
});
