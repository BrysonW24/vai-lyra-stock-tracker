import { z } from 'zod';
import { isDay, monthsBetween, type GoalPlan } from './goal';

/**
 * The doors into and out of a goal plan: what the account route accepts from a screen, what a stored
 * row (account_goals, migration 132) reads back as, and what a plan is saved as. A figure that makes no
 * sense is refused here and never reaches the arithmetic.
 */

/** The same ceiling as the older goal target (goal-target-amount.ts). */
export const MAX_GOAL_AMOUNT = 1e12;
/** A stated yearly rate is a percent from just above 0 to this. */
export const MAX_YEARLY_RATE_PCT = 100;
/** A date further out than this is refused. */
export const MAX_GOAL_YEARS = 100;

const cents = (least: number) => z.number().finite().min(least).max(MAX_GOAL_AMOUNT).multipleOf(0.01);
const day = z.string().refine(isDay);

/**
 * What a screen sends to save a goal. No currency and no account id: the route takes both from the
 * signed-in account, and any other field is refused.
 */
export const GoalPlanInput = z
  .object({
    kind: z.enum(['amount', 'yearly_rate']),
    /** 'amount': the figure to reach. 'yearly_rate': percent a year, so 8 means 8%. */
    targetValue: cents(0.01),
    /** The day to reach it by, or null: a goal does not have to have a date. Always sent, never left out. */
    targetDate: day.nullable(),
    startAmount: cents(0),
    /** The reader's own calendar day when they set the goal. */
    startDate: day,
    monthlyAddition: cents(0),
    /** The day of the month they add it. 29 to 31 mean the last day of a shorter month. */
    additionDay: z.number().int().min(1).max(31),
  })
  .strict()
  .refine((plan) => plan.kind !== 'yearly_rate' || plan.targetValue <= MAX_YEARLY_RATE_PCT)
  .refine((plan) => plan.targetDate === null || (monthsBetween(plan.startDate, plan.targetDate) > 0 && monthsBetween(plan.startDate, plan.targetDate) <= MAX_GOAL_YEARS * 12));

export type GoalPlanInput = z.infer<typeof GoalPlanInput>;

/** A goal as it is kept: the plan the path is worked out from, and the day of the month they add to it. */
export interface SavedGoal extends GoalPlan {
  additionDay: number;
}

/** A numeric column: PostgREST sends a number, and a plain decimal string is read the same way. */
const numeric = z.union([z.number(), z.string().regex(/^\d+(\.\d+)?$/).transform(Number)]).pipe(z.number().finite().min(0));

const GoalPlanRow = z.object({
  target_kind: z.enum(['amount', 'yearly_rate']),
  target_value: numeric.pipe(z.number().positive()),
  target_date: day.nullable(),
  starting_amount: numeric,
  started_on: day,
  monthly_addition: numeric,
  addition_day: z.number().int().min(1).max(31),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

/** The columns planFromRow needs, for a select. */
export const GOAL_COLUMNS = 'target_kind, target_value, target_date, starting_amount, started_on, monthly_addition, addition_day, currency';

/** A stored row as a plan, or null when the row is missing or any of it makes no sense. */
export function planFromRow(row: unknown): SavedGoal | null {
  const parsed = GoalPlanRow.safeParse(row);
  if (!parsed.success) return null;
  const { target_kind, target_value, target_date, starting_amount, started_on, monthly_addition, addition_day, currency } = parsed.data;
  return { kind: target_kind, targetValue: target_value, targetDate: target_date, startAmount: starting_amount, startDate: started_on, monthlyAddition: monthly_addition, additionDay: addition_day, currency };
}

/**
 * A plan as the arguments of save_account_goal (migration 132). No account id: the function takes it from
 * the signed-in session.
 */
export function saveArgsFromPlan(plan: SavedGoal) {
  return {
    p_kind: plan.kind,
    p_target_value: plan.targetValue,
    p_target_date: plan.targetDate,
    p_starting_amount: plan.startAmount,
    p_started_on: plan.startDate,
    p_monthly_addition: plan.monthlyAddition,
    p_addition_day: plan.additionDay,
    p_currency: plan.currency,
  };
}
