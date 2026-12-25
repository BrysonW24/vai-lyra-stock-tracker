/** The words of the monthly amount: what the card asks, what it says after, and the months on Your goal. */
import { describe, expect, it } from 'vitest';
import type { DepositMonth } from '@/lib/goal-deposits';
import type { SavedGoal } from '@/lib/goal-input';
import { amountSaid, answerChoices, answeredNote, askedMonth, canClear, clearWords, latestMonth, nothingAsked, askLabel, dueLine, monthlyNow, nextLine, saidTotal, saidWords, usualLine } from '@/lib/goal-monthly';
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
    expect(goalCardPlan({ ...at, months: SIX.slice(1) })).toMatchObject({ monthly: { today: '2026-12-24', ask: { month: '2026-12-01' } } });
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
    const now = { usual: 500, currency: 'AUD', additionDay: 23, today: '2026-12-24' };
    expect(answerChoices(september, now)).toEqual([
      { value: 'added', label: 'I did add it', second: 'A$500 for September' },
      { value: 'double_next', label: 'We’ll double it next month', second: 'Next: A$1,000 on 23 Jan' },
      { value: 'skipped', label: 'Had to skip the month', second: 'You can say why, or not' },
    ]);
    // A month already answered that way says the amount it doubled then, which has gone by: saying it again changes nothing.
    expect(answerChoices(kept('2026-10-01', 'double_next'), now)[1]!.second).toBe('A$1,000 on 23 Nov');
    // Said on the day itself, it doubled that day's amount.
    expect(answerChoices(kept('2026-10-01', 'double_next', { answeredOn: '2026-11-23' }), now)[1]!.second).toBe('A$1,000 on 23 Nov');
    // Said after the day had gone by, it doubles the one still to come.
    expect(answerChoices(kept('2026-12-01', 'double_next'), now)[1]!.second).toBe('Next: A$1,000 on 23 Jan');
    expect(nothingAsked({ dueOn: '2027-01-23' })).toEqual({ line: 'Nothing asked yet', second: 'Lyra asks the day after 23 Jan.' });
    expect(nothingAsked(null)).toEqual({ line: 'Nothing asked yet' });
  });

  it('lists the month being asked about as not answered, and keeps the latest month when the rest are cleared', () => {
    const ask = monthlyNow(goal, SIX.slice(1), '2026-12-24')!.ask!;
    expect(askedMonth(ask, '2026-12-24')).toEqual({ month: '2026-12-01', agreedAmount: 500, currency: 'AUD', dueOn: '2026-12-23', askedOn: '2026-12-24', answer: null, reason: null, answeredOn: null });
    // The latest is the latest month, whatever order they come in.
    expect(latestMonth([...SIX].reverse())?.month).toBe('2026-12-01');
    expect(latestMonth([])).toBeNull();
    expect(clearWords(SIX, 'A$500')).toEqual({ headline: 'Your answers for all 6 months and your reasons go for good.', lines: ['December stays as Not answered, so Lyra does not ask again.', 'Your goal and your A$500 a month stay.'] });
    expect(clearWords(SIX.slice(0, 1), 'A$500').headline).toBe('Your answer and your reason go for good.');
    // With December being asked about and not kept yet, December is the month that stays, and five answers go.
    expect(clearWords(SIX.slice(1), 'A$500', askedMonth(ask, '2026-12-24'))).toEqual({ headline: 'Your answers for all 5 months and your reasons go for good.', lines: ['December stays as Not answered, so Lyra does not ask again.', 'Your goal and your A$500 a month stay.'] });
    expect(clearWords(SIX.slice(1), 'A$500').lines[0]).toBe('November stays as Not answered, so Lyra does not ask again.');
    // One month with no answer has nothing to clear.
    expect(canClear(SIX)).toBe(true);
    expect(canClear([{ ...SIX[0]!, answer: null, reason: null, answeredOn: null }])).toBe(false);
    expect(canClear(SIX.slice(0, 1))).toBe(true);
    expect(canClear([])).toBe(false);
  });
});
