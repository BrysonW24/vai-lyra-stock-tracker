/**
 * Made-up rows for the goal screens, for the stand-in database: three readers aiming for the same A$250,000, one who
 * set it today, one behind its path and one ahead, one aiming for US$900,000 in dollars, and two with no goal who set one in goal-setup.shots.ts (one to an engine). All they have is cash, so what they have now is one plain figure.
 * The dates move with the run, so the goal is always about seven and a half years away.
 */
const GOALS = [
  { reader: '00000000-0000-4000-8000-0000000905e7', cash: 91_400, start: 91_400, months: 0 },
  { reader: '00000000-0000-4000-8000-00000009beb1', cash: 70_000, start: 82_000, months: 6 },
  { reader: '00000000-0000-4000-8000-00000009a4ed', cash: 130_000, start: 82_000, months: 6 },
  { reader: '00000000-0000-4000-8000-0000000905d0', cash: 300_000, start: 280_000, months: 6, target: 900_000, currency: 'USD' },
];

const NO_GOAL = ['00000000-0000-4000-8000-0000000900c4', '00000000-0000-4000-8000-0000000900a5'];

const dayOf = (year, month, day) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

export function goalRows(now) {
  const [year, month, day] = [new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate()];
  return {
    // The last day of the month seven years and six months on.
    account_goals: GOALS.map(({ reader, start, months, target = 250_000, currency = 'AUD' }) => ({
      user_id: reader, target_kind: 'amount', target_value: target, target_date: dayOf(year + 7, month + 7, 0), starting_amount: start,
      started_on: dayOf(year, month - months, Math.min(day, 28)), monthly_addition: 500, addition_day: 1, currency,
    })),
    operator_profiles: GOALS.map(({ reader, cash, target = 250_000 }) => ({ user_id: reader, cash_available: cash, monthly_contribution: 500, goal_target_amount: target }))
      .concat(NO_GOAL.map((reader) => ({ user_id: reader, cash_available: 82_000, monthly_contribution: null, goal_target_amount: null }))),
    profiles: [...GOALS, ...NO_GOAL.map((reader) => ({ reader }))].map(({ reader, currency = 'AUD' }) => ({ id: reader, display_name: 'Sample Reader', base_currency: currency, created_at: '2026-01-05T00:00:00Z' })),
  };
}
