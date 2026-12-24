import { describe, expect, it } from 'vitest';
import { GoalPlanInput, planFromRow, saveArgsFromPlan } from '../goal-input';

/** What the setup step sends: A$250,000 by the end of June 2034, from A$82,000, adding A$500 a month. */
const sent = { kind: 'amount', targetValue: 250000, targetDate: '2034-06-30', startAmount: 82000, startDate: '2026-12-24', monthlyAddition: 500, additionDay: 15 };
const accepts = (body: unknown) => GoalPlanInput.safeParse(body).success;

describe('what a screen may send to save a goal', () => {
  it('takes a dollar goal as sent', () => {
    expect(GoalPlanInput.parse(sent)).toEqual(sent);
  });

  it('takes a yearly rate goal, cents, a zero start and nothing added', () => {
    expect(accepts({ ...sent, kind: 'yearly_rate', targetValue: 8 })).toBe(true);
    expect(accepts({ ...sent, kind: 'yearly_rate', targetValue: 100 })).toBe(true);
    expect(accepts({ ...sent, targetValue: 250000.55, startAmount: 0.01 })).toBe(true);
    expect(accepts({ ...sent, startAmount: 0, monthlyAddition: 0 })).toBe(true);
    expect(accepts({ ...sent, targetValue: 1e12 })).toBe(true);
  });

  it('takes a goal with no date, sent as null and never left out', () => {
    expect(GoalPlanInput.parse({ ...sent, targetDate: null })).toEqual({ ...sent, targetDate: null });
    expect(accepts({ ...sent, kind: 'yearly_rate', targetValue: 8, targetDate: null })).toBe(true);
    expect(accepts({ ...sent, targetDate: undefined })).toBe(false);
    expect(accepts({ ...sent, targetDate: '' })).toBe(false);
  });

  it('takes a target that needs a very high rate: any goal can be saved', () => {
    expect(accepts({ ...sent, targetValue: 1_000_000, targetDate: '2027-06-30' })).toBe(true);
  });

  it.each([
    ['a yearly rate above 100', { kind: 'yearly_rate', targetValue: 100.01 }],
    ['a target of nothing', { targetValue: 0 }],
    ['a target below zero', { targetValue: -5 }],
    ['a target past the ceiling', { targetValue: 1e12 + 0.01 }],
    ['a fraction of a cent', { targetValue: 250000.001 }],
    ['a figure sent as text', { targetValue: '250000' }],
    ['a figure that is not a number', { startAmount: Number.NaN }],
    ['a start below zero', { startAmount: -1 }],
    ['a monthly amount below zero', { monthlyAddition: -1 }],
    ['a kind Lyra does not have', { kind: 'percent' }],
    ['a day of the month there is not', { additionDay: 32 }],
    ['a day of the month of nought', { additionDay: 0 }],
    ['half a day of the month', { additionDay: 1.5 }],
    ['a date that is not a day', { targetDate: '2034-06-31' }],
    ['a date written another way', { targetDate: '30 Jun 2034' }],
    ['a date on the start day', { targetDate: '2026-12-24' }],
    ['a date before the start day', { targetDate: '2026-06-30' }],
    ['a date more than a hundred years out', { targetDate: '2127-01-01' }],
    ['a start that is not a day', { startDate: 'today' }],
  ])('refuses %s', (_what, change) => {
    expect(accepts({ ...sent, ...change })).toBe(false);
  });

  it('refuses a body with a piece missing, or that is not a goal at all', () => {
    for (const missing of Object.keys(sent)) {
      expect(accepts(Object.fromEntries(Object.entries(sent).filter(([key]) => key !== missing)))).toBe(false);
    }
    for (const body of [null, undefined, [], 'goal', 250000, {}]) expect(accepts(body)).toBe(false);
  });

  it('refuses a currency or an account id: both come from the signed-in account', () => {
    expect(accepts({ ...sent, currency: 'USD' })).toBe(false);
    expect(accepts({ ...sent, user_id: 'someone-else' })).toBe(false);
    expect(accepts({ ...sent, userId: 'someone-else' })).toBe(false);
  });

  it('takes a date exactly a hundred years out', () => {
    expect(accepts({ ...sent, targetDate: '2126-12-24' })).toBe(true);
  });
});

describe('a stored row read back as a plan', () => {
  /** An account_goals row as PostgREST sends it: numeric columns as JSON numbers, dates as YYYY-MM-DD. */
  const row = {
    user_id: 'b7c0e9c2-5a54-4a1b-9c0e-2f6a4d1c9e11',
    target_kind: 'amount',
    target_value: 250000,
    target_date: '2034-06-30',
    starting_amount: 82000.5,
    started_on: '2026-12-24',
    monthly_addition: 500,
    addition_day: 15,
    currency: 'AUD',
    created_at: '2026-12-24T11:45:00.123456+00:00',
    updated_at: '2026-12-24T11:45:00.123456+00:00',
  };
  const plan = { kind: 'amount', targetValue: 250000, targetDate: '2034-06-30', startAmount: 82000.5, startDate: '2026-12-24', monthlyAddition: 500, additionDay: 15, currency: 'AUD' };

  it('reads the row, and only its goal: no account id comes back', () => {
    expect(planFromRow(row)).toEqual(plan);
  });

  it('reads a numeric column sent as a decimal string the same way', () => {
    expect(planFromRow({ ...row, target_value: '250000.00', starting_amount: '82000.50', monthly_addition: '0' })).toEqual({ ...plan, monthlyAddition: 0 });
  });

  it('reads a yearly rate goal', () => {
    expect(planFromRow({ ...row, target_kind: 'yearly_rate', target_value: 8 })).toMatchObject({ kind: 'yearly_rate', targetValue: 8 });
  });

  it('reads a goal with no date, and saves it back with none', () => {
    const undated = planFromRow({ ...row, target_date: null });
    expect(undated).toEqual({ ...plan, targetDate: null });
    expect(undated && saveArgsFromPlan(undated).p_target_date).toBeNull();
  });

  it.each([
    ['no row', null],
    ['nothing', undefined],
    ['a row with a column missing', { ...row, target_date: undefined }],
    ['a null figure', { ...row, target_value: null }],
    ['a target of nothing', { ...row, target_value: 0 }],
    ['a figure below zero', { ...row, starting_amount: -1 }],
    ['a figure that is not a number', { ...row, monthly_addition: 'lots' }],
    ['a kind Lyra does not have', { ...row, target_kind: 'percent' }],
    ['a date with a time on it', { ...row, target_date: '2034-06-30T00:00:00+00:00' }],
    ['a currency that is not a code', { ...row, currency: 'dollars' }],
    ['no currency', { ...row, currency: null }],
  ])('%s is not a plan', (_what, bad) => {
    expect(planFromRow(bad)).toBeNull();
  });
});

describe('a plan as it is saved', () => {
  it('names every figure for the save function and carries no account id', () => {
    const args = saveArgsFromPlan({ kind: 'yearly_rate', targetValue: 8, targetDate: '2034-06-30', startAmount: 82000, startDate: '2026-12-24', monthlyAddition: 500, additionDay: 15, currency: 'AUD' });
    expect(args).toEqual({
      p_kind: 'yearly_rate',
      p_target_value: 8,
      p_target_date: '2034-06-30',
      p_starting_amount: 82000,
      p_started_on: '2026-12-24',
      p_monthly_addition: 500, p_addition_day: 15, addition_day: 15,
      p_currency: 'AUD',
    });
  });
});
