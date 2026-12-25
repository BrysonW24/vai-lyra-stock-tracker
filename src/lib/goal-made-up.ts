import { formatDay, monthsBetween, readGoal, type GoalPlan } from '@/lib/goal';
import { goalOutcomes, type GoalOutcomes, type RestsOn } from '@/lib/goal-outcomes';
import { INFLATION_BESIDE_YEARS, LONGEST_RANGE_YEARS, SHORTEST_RANGE_YEARS, type MarketHistory, type PriceHistory } from '@/lib/goal-range';

/**
 * The Made-up view of a goal, as goal-range-of-outcomes-v3.html draws it: the sums of goal-outcomes.ts for the reader's
 * own goal, or why there are none. Pure. Past years only: nobody types a growth figure, and the one figure a reader can
 * add is their own yearly fee.
 */

type Ready = Extract<GoalOutcomes, { status: 'ready' }>;

export type MadeUp =
  | (Omit<Ready, 'restsOn' | 'past'> & {
      restsOn: Extract<RestsOn, { kind: 'history' }>;
      past: NonNullable<Ready['past']>;
      goalAmount: number;
      monthlyAmount: number;
      currency: string;
      startDay: string;
      endDay: string;
    })
  /** Nothing to draw, and why, one sentence a line. `button` is the one thing that would put it right. */
  | { status: 'nothing'; lines: string[]; button: string }
  | { status: 'unreadable' };

const CHANGE = 'Change your goal';
/** More than any fund charges, so a figure over it is a slip. */
export const MOST_FEE_PCT = 10;

/** A yearly fee as typed or as in the address: 0 for none, null when it is not one. */
export function readFee(text: string): number | null {
  const typed = text.trim().replace(/\s*%$/, '');
  if (typed === '') return 0;
  if (!/^(?:\d{1,2}(?:\.\d{1,2})?|\.\d{1,2})$/.test(typed)) return null;
  const fee = Number(typed);
  return fee <= MOST_FEE_PCT ? fee : null;
}

/** "1%", "0.07%". */
export const feeWords = (feePct: number): string => `${Number(feePct.toFixed(2))}%`;

/** Where the Made-up view is. Only the view and the fee are in the address, never an amount. */
export const madeUpHref = (feePct = 0): string => `/goal?view=made-up${feePct > 0 ? `&fee=${Number(feePct.toFixed(2))}` : ''}`;

/** Whether a goal is far enough away, and near enough, for a range: the past and Made-up can both be drawn. */
export function withinRange(targetDate: string | null, today: string): boolean {
  const months = targetDate === null ? 0 : Math.round(monthsBetween(today, targetDate));
  return months >= SHORTEST_RANGE_YEARS * 12 && months <= LONGEST_RANGE_YEARS * 12;
}

/** `amountNow` is what the reader has today, in the plan's own currency. */
export function madeUpFor(
  { plan, amountNow, today, yearlyFeePct }: { plan: GoalPlan; amountNow: number; today: string; yearlyFeePct: number },
  history: MarketHistory,
  prices: PriceHistory | null,
): MadeUp {
  const nothing = (button: string, ...lines: string[]): MadeUp => ({ status: 'nothing', lines, button });
  const { targetDate, monthlyAddition: monthlyAmount, currency } = plan;
  if (targetDate === null) return nothing('Add a date', 'Add a date to see a range.', 'How long you have changes how wide it is.');
  const goalAmount = readGoal(plan).endAmount ?? (plan.kind === 'amount' ? plan.targetValue : null);
  if (goalAmount === null) return { status: 'unreadable' };
  if (amountNow <= 0 && monthlyAmount <= 0) return nothing('Add a monthly amount', 'With nothing saved and nothing added each month, there is no range to draw.');

  const run = { amountNow, monthlyAmount, goalAmount, yearlyFeePct, today, targetDate };
  // The same rule as the road, so the two views count in the same money: today's money only from this many years on.
  const long = Math.round(monthsBetween(today, targetDate)) >= INFLATION_BESIDE_YEARS * 12;
  const inTodaysMoney = long && prices ? goalOutcomes(run, { kind: 'history', history, prices }) : null;
  // Prices that do not cover the history leave the answer in plain dollars, as they do for the road.
  const answer = inTodaysMoney && inTodaysMoney.status !== 'unreadable' ? inTodaysMoney : goalOutcomes(run, { kind: 'history', history });
  switch (answer.status) {
    case 'date_passed':
      return nothing('Choose a later date', `The date you set, ${formatDay(targetDate)}, has passed.`, 'Choose a later one to see a range.');
    case 'outside_years':
      return nothing(CHANGE, monthsBetween(today, targetDate) < 12 ? 'Your goal is under a year away.' : `Your goal is over ${LONGEST_RANGE_YEARS} years away.`, `A range is only drawn for 1 to ${LONGEST_RANGE_YEARS} years.`);
    case 'too_short':
      return nothing(CHANGE, 'Not enough history for this long.', 'It needs two separate stretches as long as your goal.');
    case 'unreadable':
      return { status: 'unreadable' };
    case 'ready': {
      const { restsOn, past } = answer;
      if (restsOn.kind !== 'history' || !past) return { status: 'unreadable' };
      // The bad run and the good run are the markets at the two edges, so the range ends exactly where they do.
      const endOf = ({ points }: typeof answer.badRun) => points[points.length - 1]!.worth;
      const points = answer.points.map((point, i) => (i === answer.points.length - 1 ? { ...point, low: endOf(answer.badRun), high: endOf(answer.goodRun) } : point));
      return { ...answer, points, restsOn, past, goalAmount, monthlyAmount, currency, startDay: today, endDay: targetDate };
    }
  }
}
