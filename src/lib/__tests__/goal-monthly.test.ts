/** The words of the monthly amount: what the card asks, what it says after, and the months on Your goal. */
import { describe, expect, it } from 'vitest';
import type { DepositMonth } from '@/lib/goal-deposits';
import type { SavedGoal } from '@/lib/goal-input';
import { amountSaid, answerChoices, answeredNote, askLabel, dueLine, monthlyNow, nextLine, pathRestart, saidTotal, saidWords, typedAmount, usualLine } from '@/lib/goal-monthly';
import { readGoal, standingOn } from '@/lib/goal';
import { goalCardPlan } from '@/lib/goal-now';

const goal: SavedGoal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-23', monthlyAddition: 500, additionDay: 23, currency: 'AUD' };
const kept = (month: string, answer: DepositMonth['answer'], over: Partial<DepositMonth> = {}): DepositMonth => ({ month, agreedAmount: 500, currency: 'AUD', dueOn: `${month.slice(0, 8)}23`, askedOn: `${month.slice(0, 8)}24`, answer, reason: null, answeredOn: answer ? `${month.slice(0, 8)}24` : null, ...over });
/** The drawing's six months, newest first. */
const SIX = [
  kept('2026-12-01', 'skipped', { reason: 'car repairs' }),
  kept('2026-11-01', 'added', { agreedAmount: 1000 }),
  kept('2026-10-01', 'double_next'),
  kept('2026-09-01', null),
  kept('2026-08-01', 'added'),
  kept('2026-07-01', 'added'),
];

describe('what the goal card asks', () => {
  it('asks about the month whose day passed yesterday, in the agreed words, and says what is next', () => {
    const now = monthlyNow(goal, SIX.slice(1), '2026-12-24')!;
    expect(now.ask).toMatchObject({ month: '2026-12-01', amount: 500, question: ['The 23rd has passed.', 'Did you add it?'] });
    expect(askLabel(now.ask!)).toBe('Your A$500 for December');
    expect(nextLine(now.next!)).toBe('Next: A$500 on 23 Jan.');
    expect(usualLine(now)).toBe('A$500 on the 23rd of each month');
  });

  it('asks nothing on the day itself, about a month already asked, or of someone who adds nothing each month', () => {
    expect(monthlyNow(goal, SIX.slice(1), '2026-12-23')!.ask).toBeNull();
    expect(monthlyNow(goal, SIX, '2026-12-24')!.ask).toBeNull();
    expect(monthlyNow({ ...goal, monthlyAddition: 0 }, [], '2026-12-24')).toBeNull();
  });

  it('reaches the card only when the months were read', () => {
    const at = { saved: { state: 'saved' as const, goal }, live: true, baseCurrency: 'AUD', bookCurrency: 'AUD', equity: 91_400, note: null, uncounted: false, today: '2026-12-24' };
    expect(goalCardPlan(at)).not.toHaveProperty('monthly');
    expect(goalCardPlan({ ...at, months: null })).not.toHaveProperty('monthly');
    expect(goalCardPlan({ ...at, months: { months: SIX.slice(1), differs: true } })).toMatchObject({ monthly: { today: '2026-12-24', ask: { month: '2026-12-01' }, differs: true, restart: { plan: { startAmount: 91_400, startDate: '2026-12-24' } } } });
    // What they have is not known in the goal's currency: the question is still asked, and no path is moved.
    expect(goalCardPlan({ ...at, bookCurrency: 'USD', months: { months: SIX.slice(1), differs: false } })).toMatchObject({ monthly: { ask: { month: '2026-12-01' }, differs: false, restart: null } });
  });
});

describe('the note after an answer', () => {
  const ask = { month: '2026-12-01', amount: 500, currency: 'AUD' };
  const next = { month: '2027-01-01', dueOn: '2027-01-23', amount: 500, currency: 'AUD', doubled: false };
  it('says what was said, and never that a month was missed', () => {
    expect(answeredNote('added', ask, next)).toEqual({ headline: 'A$500 added for December', lines: ['Next: A$500 on 23 Jan.'] });
    expect(answeredNote('skipped', ask, next)).toEqual({ headline: 'December skipped', lines: ['Next: A$500 on 23 Jan.'] });
    expect(answeredNote('double_next', ask, { ...next, amount: 1000, doubled: true })).toEqual({ headline: 'Double next month', lines: ['Next: A$1,000 on 23 Jan.'] });
    expect(answeredNote('added', ask, null).lines).toEqual([]);
    for (const answer of ['added', 'skipped', 'double_next'] as const) expect(JSON.stringify(answeredNote(answer, ask, next))).not.toMatch(/miss|behind|late|should/i);
  });
});

describe('your months', () => {
  it('shows what the reader said they added, so the column adds up to the total', () => {
    expect(SIX.map(amountSaid)).toEqual([0, 1000, 0, null, 500, 500]);
    expect(saidTotal(SIX)).toBe('You added A$2,000, in 3 of 6 months.');
    expect(SIX.map(saidWords)).toEqual(['Had to skip the month · car repairs', 'I did add it', 'We’ll double it next month', 'Not answered', 'I did add it', 'I did add it']);
  });

  it('counts and does not add up months kept in two currencies, and says nothing with no months', () => {
    expect(saidTotal([kept('2026-08-01', 'added'), kept('2026-07-01', 'added', { currency: 'USD' })])).toBe('You added in 2 of 2 months, in more than one currency.');
    expect(saidTotal([kept('2026-07-01', 'skipped')])).toBe('You added in 0 of 1 month.');
    expect(saidTotal([])).toBeNull();
  });

  it('opens a month with its amount and day, and three answers that say what each would mean', () => {
    const september = SIX[3]!;
    expect(dueLine(september)).toBe('A$500, due 23 Sep.');
    const next = { month: '2027-01-01', dueOn: '2027-01-23', amount: 500, currency: 'AUD', doubled: false };
    expect(answerChoices(september, { usual: 500, currency: 'AUD', next })).toEqual([
      { value: 'added', label: 'I did add it', second: 'A$500 for September' },
      { value: 'double_next', label: 'We’ll double it next month', second: 'Next: A$1,000 on 23 Jan' },
      { value: 'skipped', label: 'Had to skip the month', second: 'You can say why, or not' },
    ]);
    // Twice the usual amount and never more, even when the next one is already doubled.
    expect(answerChoices(september, { usual: 500, currency: 'AUD', next: { ...next, amount: 1000, doubled: true } })[1]!.second).toBe('Next: A$1,000 on 23 Jan');
  });
});

describe('the path starting again after a skipped or doubled month', () => {
  it('starts today from what the reader has, towards the same goal, and says what that needs', () => {
    const restart = pathRestart(goal, 91_400.004, '2026-12-24')!;
    expect(restart.plan).toEqual({ kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 91_400, startDate: '2026-12-24', monthlyAddition: 500, additionDay: 23 });
    const needs = readGoal({ ...restart.plan, currency: 'AUD' }).yearlyPct!;
    expect(restart.lines).toEqual(['The path starts again today.', `It needs ${needs.toFixed(1).replace(/\.0$/, '')}% a year.`]);
    // On the new path the reader is on it today, whatever they were before: a month with nothing added is not "behind" for ever.
    expect(standingOn(goal, '2026-12-24', 80_000).status).toBe('behind');
    expect(standingOn({ ...pathRestart(goal, 80_000, '2026-12-24')!.plan, currency: 'AUD' }, '2026-12-24', 80_000).status).toBe('on_path');
    expect(JSON.stringify(restart.lines)).not.toMatch(/will|expect|return/i);
  });

  it('says only that it starts again for a yearly rate, which needs nothing worked out', () => {
    expect(pathRestart({ ...goal, kind: 'yearly_rate', targetValue: 8 }, 91_400, '2026-12-24')!.lines).toEqual(['The path starts again today.']);
  });

  it('moves nothing when there is no path, no figure, or a goal the save would refuse', () => {
    expect(pathRestart({ ...goal, targetDate: null }, 91_400, '2026-12-24')).toBeNull(); // an amount with no date has no path
    expect(pathRestart(goal, null, '2026-12-24')).toBeNull();
    expect(pathRestart(goal, Number.NaN, '2026-12-24')).toBeNull();
    expect(pathRestart(goal, 91_400, '2034-07-01')).toBeNull(); // the date has passed
  });

  it('puts the lines after what is next in the note', () => {
    const ask = { month: '2026-12-01', amount: 500, currency: 'AUD' };
    const next = { month: '2027-01-01', dueOn: '2027-01-23', amount: 500, currency: 'AUD', doubled: false };
    expect(answeredNote('skipped', ask, next, ['The path starts again today.', 'It needs 9.9% a year.']).lines).toEqual(['Next: A$500 on 23 Jan.', 'The path starts again today.', 'It needs 9.9% a year.']);
  });
});

describe('a different amount', () => {
  it('counts the amount the reader gave in place of the agreed one', () => {
    const months = [kept('2026-12-01', 'added', { addedAmount: 350 }), kept('2026-11-01', 'added'), kept('2026-10-01', 'skipped')];
    expect(months.map(amountSaid)).toEqual([350, 500, 0]);
    expect(saidTotal(months)).toBe('You added A$850, in 2 of 3 months.');
    expect(answerChoices(months[0]!, { usual: 500, currency: 'AUD', next: null })[0]!.second).toBe('A$350 for December');
  });

  it('reads what is typed as an amount above zero in whole cents, or not at all', () => {
    expect(['350', ' 1,250.50 ', '$350', 'A$350', '0.01'].map(typedAmount)).toEqual([350, 1250.5, 350, 350, 0.01]);
    expect(['', '0', '-5', '3.505', 'abc', '1e3', '9999999999999'].map(typedAmount)).toEqual([null, null, null, null, null, null, null]);
  });
});
