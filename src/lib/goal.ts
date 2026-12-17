import { formatCurrency, formatNumber, formatPercent } from '@/lib/format';
/**
 * Goal engine - turns the user's capital, contributions and holdings into a single, visible
 * "where am I against my goal" read. This is the spine of the goal-oriented experience: the app
 * should never make you hunt for whether you are winning. Deterministic and pure - no I/O, no
 * predictions, no advice. It states standing, progress and pace from real numbers; it never
 * promises a return.
 *
 * Target: an explicit user target if one is set, otherwise the next rung on a milestone ladder, so
 * there is ALWAYS a concrete next number to climb toward (and a motivating progress bar) without
 * fabricating a goal the user never stated.
 */

/** The milestone ladder - the default "next number to climb to" when no explicit target is set. */
export const GOAL_MILESTONES = [1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1_000_000, 2_500_000, 5_000_000];

export type GoalPace = 'ahead' | 'on_track' | 'behind' | 'unknown';

export interface GoalInput {
  /** Total account value now = holdings market value + uninvested cash. */
  equity: number;
  /** Sum of cost basis of open holdings (for the return calculation). */
  investedBasis: number;
  /** Uninvested cash available to deploy. */
  cashAvailable?: number | null;
  /** Worth of holdings with no cost saved: counted in equity, never in the return. */
  uncostedValue?: number;
  /** What to say when no holding can show a return; defaults to the no-cost words. */
  noReturn?: string;
  /** The return counts a holding whose splits could not be read. */
  returnDoubted?: boolean;
  /** The currency every amount is written in (the base currency). With none given the amounts are plain numbers. */
  currency?: string;
  /** Recurring monthly top-up, if any - drives the pace-to-target estimate. */
  monthlyContribution?: number | null;
  /** Explicit user target amount, if set. Overrides the milestone ladder. */
  targetAmount?: number | null;
  /** Freeform goal label from onboarding (e.g. "grow_portfolio"), for the headline. */
  primaryGoal?: string | null;
}

export interface GoalProgress {
  equity: number;
  /** The number being climbed to - explicit target or the next milestone above equity. */
  target: number;
  /** The number climbed FROM - the previous milestone (or 0 for an explicit target). */
  fromAnchor: number;
  targetIsMilestone: boolean;
  /** 0-100 progress from zero to the target (matches the "X of Y" headline and the "Z to go" remainder). */
  progressPct: number;
  /** Target minus equity (never negative). */
  remaining: number;
  totalReturnDollars: number;
  totalReturnPct: number;
  /** False when holdings are there but none has a cost saved: there is no return to show. */
  returnKnown: boolean;
  noReturn: string;
  returnDoubted: boolean;
  /** Months to reach the target from contributions ALONE (no assumed market growth). Null when unknown. */
  monthsToTargetAtContribution: number | null;
  pace: GoalPace;
  /** Plain-English one-liner: where you stand against the goal. */
  headline: string;
  /** Plain-English second line: what would move you toward it. */
  subline: string;
  /** The pace sentence alone (no return sentence in front), for a screen that has already said there is no book. */
  paceLine: string;
  /** Just the return sentence ("Up 12% on the $1,200 you put in."), for a card with no goal that draws no pace. */
  returnLine: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const clampPct = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** The next milestone strictly above `value` (or the top rung when already past the ladder). */
export function nextMilestone(value: number): { from: number; to: number } {
  for (let i = 0; i < GOAL_MILESTONES.length; i += 1) {
    if (value < GOAL_MILESTONES[i]) {
      return { from: i === 0 ? 0 : GOAL_MILESTONES[i - 1], to: GOAL_MILESTONES[i] };
    }
  }
  // Past the top rung: climb toward the next round doubling so the bar keeps meaning.
  const top = GOAL_MILESTONES[GOAL_MILESTONES.length - 1];
  return { from: top, to: top * 2 };
}

// Amounts in the sentences are written like the tiles beside them (full precision, the reader's own
// currency), so a sentence and a figure never disagree ("$2k to go" next to "$1,500.00 to go").

/**
 * Compute the full goal read. Progress runs from zero to the target (an explicit target or the next
 * milestone) so the bar agrees with the "X of Y" headline and the "Z to go" remainder shown beside it.
 * `fromAnchor` still records the previous milestone for context, but no longer scales the bar.
 */
export function computeGoalProgress(input: GoalInput): GoalProgress {
  const fmt = (n: number) => (input.currency ? formatCurrency(n, input.currency) : formatNumber(n));
  const equity = Math.max(0, Number.isFinite(input.equity) ? input.equity : 0);
  const investedBasis = Math.max(0, Number.isFinite(input.investedBasis) ? input.investedBasis : 0);
  const monthly = Math.max(0, Number(input.monthlyContribution) || 0);

  const hasExplicit = typeof input.targetAmount === 'number' && input.targetAmount > equity;
  let target: number;
  let fromAnchor: number;
  let targetIsMilestone: boolean;
  if (hasExplicit) {
    target = input.targetAmount as number;
    fromAnchor = 0;
    targetIsMilestone = false;
  } else {
    const m = nextMilestone(equity);
    target = m.to;
    fromAnchor = m.from;
    targetIsMilestone = true;
  }

  // Progress runs from zero to the target so the bar matches "X of Y" and "Z to go" on screen.
  const progressPct = clampPct((equity / Math.max(1, target)) * 100);
  const remaining = Math.max(0, round2(target - equity));

  // Return is measured on invested capital only (cash at rest earns nothing here).
  const uncosted = Math.max(0, Number(input.uncostedValue) || 0);
  const investedReturnDollars = round2(equity - (Number(input.cashAvailable) || 0) - uncosted - investedBasis);
  const totalReturnPct = investedBasis > 0 ? round2((investedReturnDollars / investedBasis) * 100) : 0;

  const monthsToTargetAtContribution = monthly > 0 ? Math.ceil(remaining / monthly) : null;

  // Pace: with contributions we can only speak to the contribution path honestly (no market growth
  // assumed). Behind if it would take a long time on top-ups alone; ahead if remaining is tiny.
  let pace: GoalPace = 'unknown';
  if (monthly > 0) {
    if (monthsToTargetAtContribution !== null && monthsToTargetAtContribution <= 12) pace = 'ahead';
    else if (monthsToTargetAtContribution !== null && monthsToTargetAtContribution <= 36) pace = 'on_track';
    else pace = 'behind';
  }

  const goalLabel = input.primaryGoal ? input.primaryGoal.replace(/_/g, ' ') : null;
  const headline = `${fmt(equity)} of ${fmt(target)}${targetIsMilestone ? ' (next milestone)' : ' target'} - ${progressPct}% there`;
  // The gain is said against the money put in, in words: "+$1,447.14 (+120.6%) on invested capital"
  // read as if $1,447.14 were the amount invested (board row 566).
  const direction = investedReturnDollars > 0 ? `Up ${formatPercent(Math.abs(totalReturnPct))} on` : investedReturnDollars < 0 ? `Down ${formatPercent(Math.abs(totalReturnPct))} on` : 'Level with';
  const returnBit = investedBasis > 0 ? `${direction} the ${fmt(investedBasis)} you put in${input.returnDoubted ? ' (split unchecked)' : ''}` : uncosted > 0 ? `${input.noReturn ?? 'No cost saved'}, so no gain to show` : 'no positions open yet';
  const paceBit =
    monthsToTargetAtContribution !== null
      ? `${fmt(remaining)} to go - about ${monthsToTargetAtContribution} month${monthsToTargetAtContribution === 1 ? '' : 's'} on your top-ups alone.`
      : `${fmt(remaining)} to go. Set a monthly top-up to see a pace to target.`;
  const paceLine = `${paceBit}${goalLabel ? ` Goal: ${goalLabel}.` : ''}`;
  const subline = `${returnBit}. ${paceLine}`;

  return {
    equity: round2(equity),
    target,
    fromAnchor,
    targetIsMilestone,
    progressPct,
    remaining,
    totalReturnDollars: investedReturnDollars,
    totalReturnPct,
    // No cost basis and nothing uncosted means no open position: there is no return, not a zero one.
    returnKnown: investedBasis > 0,
    noReturn: investedBasis > 0 || uncosted > 0 ? (input.noReturn ?? 'No cost saved') : 'No positions yet',
    returnDoubted: input.returnDoubted === true,
    monthsToTargetAtContribution,
    pace,
    headline,
    subline,
    paceLine,
    returnLine: `${returnBit}.`,
  };
}
