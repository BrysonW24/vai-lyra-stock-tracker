import { describe, expect, it } from 'vitest';
import {
  AnswerInput, depositQuestion, depositToAsk, dueDay, monthsFromRows, nextDeposit,
  type DepositMonth,
} from '../goal-deposits';
import type { SavedGoal } from '../goal-input';

const goal = (over: Partial<SavedGoal> = {}): SavedGoal => ({
  kind: 'amount', targetValue: 250000, targetDate: null, startAmount: 82000, startDate: '2026-12-24', monthlyAddition: 500, additionDay: 1, currency: 'AUD', ...over,
});
const kept = (month: string, over: Partial<DepositMonth> = {}): DepositMonth => ({
  month, agreedAmount: 500, currency: 'AUD', dueOn: month, askedOn: `${month.slice(0, 8)}02`, answer: null, reason: null, answeredOn: null, ...over,
});
const doubled = (month: string, answeredOn: string) => kept(month, { answer: 'double_next', answeredOn });

describe('the day it is due', () => {
  it.each([
    ['2027-01-01', 1, '2027-01-01'],
    ['2027-01-01', 31, '2027-01-31'],
    ['2027-02-01', 31, '2027-02-28'],
    ['2028-02-01', 30, '2028-02-29'],
    ['2027-04-01', 31, '2027-04-30'],
  ])('in %s on day %i is %s', (month, day, expected) => expect(dueDay(month, day)).toBe(expected));
});

describe('the question', () => {
  it('waits until the day has passed, then asks', () => {
    expect(depositToAsk(goal(), [], '2027-01-01')).toBeNull();
    expect(depositToAsk(goal(), [], '2027-01-02')).toEqual({ month: '2027-01-01', dueOn: '2027-01-01', amount: 500, currency: 'AUD', doubled: false });
  });

  it('is not asked for a day before the goal was set, or on the day it was set', () => {
    expect(depositToAsk(goal(), [], '2026-12-31')).toBeNull();
    expect(depositToAsk(goal({ additionDay: 24 }), [], '2026-12-25')).toBeNull();
  });

  it('is asked once: a month already asked about is not asked again, answered or not', () => {
    expect(depositToAsk(goal(), [kept('2027-01-01')], '2027-01-20')).toBeNull();
    // Moving the day later in the same month does not bring it back.
    expect(depositToAsk(goal({ additionDay: 15 }), [kept('2027-01-01')], '2027-01-20')).toBeNull();
  });

  it('asks someone away for months about the latest one only', () => {
    expect(depositToAsk(goal(), [kept('2027-01-01')], '2027-05-09')?.month).toBe('2027-05-01');
  });

  it('is never asked of someone who adds nothing each month', () => {
    expect(depositToAsk(goal({ monthlyAddition: 0 }), [], '2027-06-09')).toBeNull();
    expect(nextDeposit(goal({ monthlyAddition: 0 }), [], '2027-06-09')).toBeNull();
  });

  it.each([
    ['2027-01-01', 'The 1st has passed. Did you add it?'],
    ['2027-01-02', 'The 2nd has passed. Did you add it?'],
    ['2027-01-03', 'The 3rd has passed. Did you add it?'],
    ['2027-01-11', 'The 11th has passed. Did you add it?'],
    ['2027-01-22', 'The 22nd has passed. Did you add it?'],
    ['2027-02-28', 'The 28th has passed. Did you add it?'],
    ['2027-01-31', 'The 31st has passed. Did you add it?'],
  ])('for %s says "%s"', (dueOn, words) => expect(depositQuestion(dueOn).join(' ')).toBe(words));
});

describe('doubling', () => {
  it('doubles the next month and only that one', () => {
    const months = [doubled('2027-01-01', '2027-01-03')];
    expect(nextDeposit(goal(), months, '2027-01-03')).toMatchObject({ dueOn: '2027-02-01', amount: 1000, doubled: true });
    expect(depositToAsk(goal(), months, '2027-02-02')).toMatchObject({ month: '2027-02-01', amount: 1000 });
    expect(nextDeposit(goal(), months, '2027-02-02')).toMatchObject({ dueOn: '2027-03-01', amount: 500, doubled: false });
  });

  it('never compounds: doubling a doubled month is still twice the usual amount', () => {
    const months = [doubled('2027-01-01', '2027-01-03'), doubled('2027-02-01', '2027-02-02'), doubled('2027-03-01', '2027-03-02')];
    expect(nextDeposit(goal(), months, '2027-03-02')).toMatchObject({ dueOn: '2027-04-01', amount: 1000 });
  });

  it('two old months answered on one day still come to twice, not three times', () => {
    const months = [doubled('2027-01-01', '2027-04-10'), doubled('2027-02-01', '2027-04-10')];
    expect(nextDeposit(goal(), months, '2027-04-10')).toMatchObject({ dueOn: '2027-05-01', amount: 1000 });
  });

  it('an answer given late doubles the next day still to come, never one that has passed', () => {
    const months = [doubled('2027-01-01', '2027-03-10'), kept('2027-03-01')];
    expect(nextDeposit(goal(), months, '2027-03-10')).toMatchObject({ dueOn: '2027-04-01', doubled: true });
    // Answered on the day itself: that day has not gone by.
    expect(nextDeposit(goal(), [doubled('2027-01-01', '2027-04-01')], '2027-04-01')).toMatchObject({ dueOn: '2027-04-01', doubled: true });
  });

  it('follows the day of the month when it is moved, and crosses a new year', () => {
    expect(nextDeposit(goal({ additionDay: 28 }), [doubled('2027-01-01', '2027-01-03')], '2027-01-10')).toMatchObject({ dueOn: '2027-02-28', doubled: true });
    expect(nextDeposit(goal(), [doubled('2027-12-01', '2027-12-02')], '2027-12-02')).toMatchObject({ dueOn: '2028-01-01', doubled: true });
  });

  it.each(['added', 'skipped'] as const)('%s leaves the next month as usual', (answer) => {
    expect(nextDeposit(goal(), [kept('2027-01-01', { answer, answeredOn: '2027-01-02' })], '2027-01-02')).toMatchObject({ amount: 500, doubled: false });
  });
});

describe('what comes in and out', () => {
  const row = { month: '2027-01-01', agreed_amount: '500', currency: 'AUD', due_on: '2027-01-01', asked_on: '2027-01-02', answer: null, reason: null, answered_on: null };

  it('reads stored rows, and refuses the whole history when one of them cannot be read', () => {
    expect(monthsFromRows([row])).toEqual([kept('2027-01-01')]);
    expect(monthsFromRows([row, { ...row, agreed_amount: '' }])).toBeNull();
    expect(monthsFromRows([{ ...row, answer: 'maybe' }])).toBeNull();
    expect(monthsFromRows(null)).toBeNull();
    expect(monthsFromRows([])).toEqual([]);
  });

  const sent = { today: '2027-01-02', month: '2027-01-01', answer: 'skipped' };
  it('takes a skipped month with a reason or without one', () => {
    expect(AnswerInput.safeParse(sent).success).toBe(true);
    expect(AnswerInput.safeParse({ ...sent, reason: 'Car repairs' }).success).toBe(true);
  });
  it.each([
    ['a reason for a month that was added', { answer: 'added', reason: 'why' }],
    ['a reason over 200 letters', { reason: 'a'.repeat(201) }],
    ['a month that is not its first day', { month: '2027-01-02' }],
    ['an answer Lyra does not have', { answer: 'maybe' }],
    ['an amount from the browser', { amount: 5 }],
  ])('refuses %s', (_what, over) => expect(AnswerInput.safeParse({ ...sent, ...over }).success).toBe(false));
});
