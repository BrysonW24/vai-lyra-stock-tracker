import { formatCurrency, formatNumber, formatPercent, formatWholeCurrency } from '@/lib/format';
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
  /**
   * The card these sentences sit in writes its figures in whole dollars (Home's and Solo's goal card), so the sentences
   * do too: "$9,600 you put in" beside "$9,000", never "$9,600.00". Left out, they keep their cents, as Today's card does.
   */
  wholeMoney?: boolean;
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

// Amounts in the sentences are written like the figures beside them (the reader's own currency; cents where the card
// writes cents, whole dollars where it writes whole dollars: `wholeMoney`), so a sentence and a figure never disagree
// ("$2k to go" next to "$1,500.00 to go", or "$9,600.00 you put in" next to "$9,000").

/**
 * Compute the full goal read. Progress runs from zero to the target (an explicit target or the next
 * milestone) so the bar agrees with the "X of Y" headline and the "Z to go" remainder shown beside it.
 * `fromAnchor` still records the previous milestone for context, but no longer scales the bar.
 */
export function computeGoalProgress(input: GoalInput): GoalProgress {
  const fmt = (n: number) => (input.currency ? (input.wholeMoney ? formatWholeCurrency(n, input.currency) : formatCurrency(n, input.currency)) : formatNumber(n, input.wholeMoney ? 0 : undefined));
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

/**
 * THE PLAN: a reader's own goal: a figure or a yearly rate, a date if they gave one, what they had on the day they set it
 * and what they add each month. Everything here follows from those numbers by arithmetic. Pure: no
 * I/O, no clock (the day is always handed in) and no forecast. It says what a plan would need and
 * where its path sits on a day; it never says a plan will be met, and it gives no advice.
 *
 * The path: the starting amount grows at one steady yearly rate, compounded monthly, and each monthly
 * addition lands at the end of its month. Real markets do not move like that, which the lines it writes say.
 */

export type GoalKind = 'amount' | 'yearly_rate';

export interface GoalPlan {
  kind: GoalKind;
  /** 'amount': the figure to reach, in `currency`. 'yearly_rate': percent a year, so 8 means 8%. */
  targetValue: number;
  /** The day to reach it by, as YYYY-MM-DD, or null: a goal does not have to have a date. */
  targetDate: string | null;
  /** What the reader had on `startDate`. */
  startAmount: number;
  /** The day the plan was set, as YYYY-MM-DD. The path starts here. */
  startDate: string;
  /** Added at the end of each month. */
  monthlyAddition: number;
  /** The three-letter code every amount is in. */
  currency: string;
}

/**
 * A needed rate above this is called very high, in one calm line. It is a judgement about the plan,
 * not a claim about any market: a round figure, kept in one place so it can be moved.
 */
export const VERY_HIGH_YEARLY_PCT = 15;
/** The highest steady rate looked for. Past it a plan is said to be out of range and given no number. */
export const HIGHEST_YEARLY_PCT = 1000;
/** Within this share of the path's figure a reader is on the path, neither ahead nor behind. */
export const ON_PATH_WITHIN_PCT = 1;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface Ymd {
  y: number;
  m: number;
  d: number;
}

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dayCount = (day: Ymd) => Date.UTC(day.y, day.m - 1, day.d) / 86_400_000;

function parseDay(text: string): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m) ? { y, m, d } : null;
}

/** True for a real calendar day written YYYY-MM-DD (so not 2027-02-30). */
export const isDay = (text: unknown): text is string => typeof text === 'string' && parseDay(text) !== null;

/** "2035-12-31" as "31 Dec 2035". Text that is not a day comes back unchanged. */
export function formatDay(day: string): string {
  const parsed = parseDay(day);
  return parsed ? `${parsed.d} ${MONTHS[parsed.m - 1]} ${parsed.y}` : day;
}

/** A yearly rate the way a reader reads it: "10.2%", "8%", and a whole number from 20% up ("61%"). */
export function formatRate(pct: number): string {
  const text = Math.abs(pct) < 19.95 ? pct.toFixed(1) : pct.toFixed(0);
  return `${text.replace(/\.0$/, '')}%`;
}

/** A length of time in months the way a reader says it: "7 months", "1 year", "5 years and 5 months". */
export function formatSpan(months: number): string {
  const whole = Math.max(1, Math.round(months));
  const years = Math.floor(whole / 12);
  const rest = whole % 12;
  const y = years === 1 ? '1 year' : `${years} years`;
  const m = rest === 1 ? '1 month' : `${rest} months`;
  return years === 0 ? m : rest === 0 ? y : `${y} and ${m}`;
}

/** A figure rounded to three figures, for a sentence that says "about". */
function roundFigure(value: number): number {
  if (!(value >= 1000)) return Math.round(value);
  const unit = Math.pow(10, Math.floor(Math.log10(value)) - 2);
  return Math.round(value / unit) * unit;
}

/**
 * A very high rate, said calmly: the rate, then the same fact as arithmetic, which is how many times
 * over money growing at that rate multiplies by the date. No warning and no advice.
 */
function veryHighLines(yearlyPct: number, months: number): string[] {
  const times = Math.pow(1 + yearlyPct / 100, months / 12);
  const rounded = Math.round(times * 10) / 10;
  const asks =
    times >= 1000 ? 'more than 1,000 times over'
    : rounded >= 10 ? `about ${Math.round(times)} times over`
    : rounded >= 2 ? `about ${rounded} times over`
    : `by about ${Math.round((times - 1) * 100)}%`;
  return [`${formatRate(yearlyPct)} a year is very high.`, `It asks your money to grow ${asks} in ${formatSpan(months)}.`];
}

/** Whole days from one day to another (below zero when `to` is earlier), or null when either is not a day. */
export function daysBetween(from: string, to: string): number | null {
  const a = parseDay(from);
  const b = parseDay(to);
  return a && b ? dayCount(b) - dayCount(a) : null;
}

/** The day `months` whole months after `from`: the same day of the month, or that month's last day. */
function monthsOn(from: Ymd, months: number): Ymd {
  const index = from.y * 12 + (from.m - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return { y, m, d: Math.min(from.d, daysIn(y, m)) };
}

const written = (day: Ymd) => `${String(day.y).padStart(4, '0')}-${String(day.m).padStart(2, '0')}-${String(day.d).padStart(2, '0')}`;

/** The day `months` months on from a day (below zero for earlier), kept inside a shorter month. Null when it is not a day. */
export function addMonths(day: string, months: number): string | null {
  const parsed = parseDay(day);
  return parsed && written(monthsOn(parsed, months));
}

/** The day `days` days on from a day (below zero for earlier). Null when it is not a day. */
export function addDays(day: string, days: number): string | null {
  const parsed = parseDay(day);
  return parsed && new Date((dayCount(parsed) + days) * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Months from one day to a later one: whole calendar months, plus the part of the next one by its
 * days. 0 when `to` is not after `from` or either is not a day. No clock and no timezone: both are
 * calendar days.
 */
export function monthsBetween(from: string, to: string): number {
  const a = parseDay(from);
  const b = parseDay(to);
  if (!a || !b || dayCount(b) <= dayCount(a)) return 0;
  let whole = (b.y - a.y) * 12 + (b.m - a.m);
  if (dayCount(monthsOn(a, whole)) > dayCount(b)) whole -= 1;
  const last = dayCount(monthsOn(a, whole));
  const next = dayCount(monthsOn(a, whole + 1));
  return whole + (dayCount(b) - last) / (next - last);
}

/**
 * What a starting amount and a monthly addition come to after `months` at one steady yearly rate.
 * The rate compounds monthly; each addition lands at the end of its month and grows from there.
 */
export function valueAfter(start: number, monthly: number, yearlyPct: number, months: number): number {
  const factor = Math.pow(1 + yearlyPct / 100, 1 / 12);
  const whole = Math.floor(months);
  const grown = Math.pow(factor, whole);
  const additions = Math.abs(factor - 1) < 1e-12 ? whole : (grown - 1) / (factor - 1);
  return (start * grown + monthly * additions) * Math.pow(factor, months - whole);
}

/** The steady yearly rate that reaches `target`, or null when none up to the highest looked for does. */
function neededYearlyPct(start: number, monthly: number, target: number, months: number): number | null {
  if (valueAfter(start, monthly, HIGHEST_YEARLY_PCT, months) < target) return null;
  let low = 0;
  let high = HIGHEST_YEARLY_PCT;
  for (let step = 0; step < 80; step += 1) {
    const mid = (low + high) / 2;
    if (valueAfter(start, monthly, mid, months) < target) low = mid;
    else high = mid;
  }
  return high;
}

export type GoalReadStatus =
  /** An amount goal that needs growth: `yearlyPct` is the steady rate it would take. */
  | 'needs'
  /** A rate goal: `yearlyPct` is the rate the reader stated and `endAmount` is what it comes to. */
  | 'stated'
  /** The starting amount and the additions reach the figure with no growth. */
  | 'additions_reach_it'
  /** The starting amount is already the figure or more. */
  | 'already_there'
  /** The target date is not after the day the plan starts. */
  | 'date_passed'
  /** An amount goal with no date: with no day to reach it by there is no rate to work out. */
  | 'no_date'
  /** Nothing to start from and nothing added. */
  | 'nothing_to_grow'
  /** No steady rate up to the highest looked for reaches the figure by the date. */
  | 'out_of_range'
  /** The plan's own figures or dates make no sense. */
  | 'unreadable';

export interface GoalRead {
  status: GoalReadStatus;
  /** The steady yearly growth the path rests on, as a percent: 0 when no growth is needed, null when there is no path. */
  yearlyPct: number | null;
  /** The rate is above VERY_HIGH_YEARLY_PCT, and the lines say so. */
  veryHigh: boolean;
  /** What is said about a very high rate, for a screen that shows it apart. Empty when the rate is not very high. */
  highLines: string[];
  /** The figure on the target date: the target itself, or what a rate goal comes to. Null when there is no path or no date. */
  endAmount: number | null;
  /** Months from the start day to the target date. Null when the goal has no date. */
  months: number | null;
  /** The starting amount plus every monthly addition up to the date: the reader's own money. Null when the goal has no date. */
  paidIn: number | null;
  /** What growth would have to supply: the end figure less the reader's own money, never below zero. Null when there is no path. */
  fromGrowth: number | null;
  /** The read in plain language, one sentence a line. Never a promise: what the plan would need, not what will happen. */
  lines: string[];
}

const finite = (value: number) => typeof value === 'number' && Number.isFinite(value);
const readable = (plan: GoalPlan) =>
  (plan.kind === 'amount' || plan.kind === 'yearly_rate') &&
  finite(plan.targetValue) && plan.targetValue > 0 &&
  finite(plan.startAmount) && plan.startAmount >= 0 &&
  finite(plan.monthlyAddition) && plan.monthlyAddition >= 0 &&
  isDay(plan.startDate) && (plan.targetDate === null || isDay(plan.targetDate));

/**
 * A goal with no date. A yearly rate still has a path: it goes on, with no end figure. An amount has
 * none, because the growth it needs depends on the day; the lines say so and ask for nothing more.
 */
function readUndated(plan: GoalPlan): GoalRead {
  const money = (value: number) => formatWholeCurrency(value, plan.currency);
  const read = (status: GoalReadStatus, yearlyPct: number | null, ...lines: string[]): GoalRead => ({ status, yearlyPct, veryHigh: false, highLines: [], endAmount: null, months: null, paidIn: null, fromGrowth: null, lines });
  if (plan.kind === 'amount' && plan.startAmount >= plan.targetValue) {
    return { ...read('already_there', 0, `You already have ${money(plan.targetValue)} or more.`), endAmount: plan.targetValue, fromGrowth: 0 };
  }
  if (plan.startAmount <= 0 && plan.monthlyAddition <= 0) {
    return read('nothing_to_grow', null, 'With nothing to start from and nothing added each month there is nothing to grow.', 'Enter a starting amount or a monthly amount.');
  }
  if (plan.kind === 'amount') {
    return read('no_date', null, `${money(plan.targetValue - plan.startAmount)} to go, with no date set.`, 'Add a date to see the yearly growth it needs.');
  }
  const highLines = plan.targetValue > VERY_HIGH_YEARLY_PCT ? [`${formatRate(plan.targetValue)} a year is very high.`] : [];
  return { ...read('stated', plan.targetValue, `Your goal is ${formatRate(plan.targetValue)} a year, with no end date.`, ...highLines), veryHigh: highLines.length > 0, highLines };
}

/** What the plan would need, or what its stated rate comes to, with the reason when there is no path. */
export function readGoal(plan: GoalPlan): GoalRead {
  const money = (value: number) => formatWholeCurrency(value, plan.currency);
  if (!readable(plan)) {
    return { status: 'unreadable', yearlyPct: null, veryHigh: false, highLines: [], endAmount: null, months: 0, paidIn: 0, fromGrowth: null, lines: ['This goal could not be read.'] };
  }
  if (plan.targetDate === null) return readUndated(plan);
  const months = monthsBetween(plan.startDate, plan.targetDate);
  const paidIn = plan.startAmount + plan.monthlyAddition * Math.floor(months);
  const noPath = (status: GoalReadStatus, ...lines: string[]): GoalRead => ({ status, yearlyPct: null, veryHigh: false, highLines: [], endAmount: null, months, paidIn, fromGrowth: null, lines });
  const by = formatDay(plan.targetDate);

  if (months <= 0) return noPath('date_passed', 'That date has passed.', 'Choose a later one.');
  if (plan.kind === 'amount' && plan.startAmount >= plan.targetValue) {
    // A flat path at the figure, so a reader who later falls below it is measured against it.
    return { ...noPath('already_there', `You already have ${money(plan.targetValue)} or more.`), yearlyPct: 0, endAmount: plan.targetValue, fromGrowth: 0 };
  }
  if (plan.startAmount <= 0 && plan.monthlyAddition <= 0) {
    return noPath('nothing_to_grow', 'With nothing to start from and nothing added each month there is nothing to grow.', 'Enter a starting amount or a monthly amount.');
  }
  if (paidIn <= 0) {
    return noPath('nothing_to_grow', 'No monthly amount lands before that date, so there is nothing to grow.', 'Choose a later date or enter a starting amount.');
  }

  if (plan.kind === 'yearly_rate') {
    const endAmount = valueAfter(plan.startAmount, plan.monthlyAddition, plan.targetValue, months);
    const highLines = plan.targetValue > VERY_HIGH_YEARLY_PCT ? veryHighLines(plan.targetValue, months) : [];
    // "Would come to" and "if every year matched it": what the rate works out to, never what will happen.
    const lines = [`${formatRate(plan.targetValue)} a year would come to about ${money(roundFigure(endAmount))} by ${by}, if every year matched it.`, `You would put in ${money(paidIn)}.`, ...highLines];
    return { status: 'stated', yearlyPct: plan.targetValue, veryHigh: highLines.length > 0, highLines, endAmount, months, paidIn, fromGrowth: Math.max(0, endAmount - paidIn), lines };
  }

  const target = plan.targetValue;
  if (paidIn >= target) {
    return { status: 'additions_reach_it', yearlyPct: 0, veryHigh: false, highLines: [], endAmount: target, months, paidIn, fromGrowth: 0, lines: [`What you add reaches ${money(target)} by ${by} with no growth at all.`] };
  }
  const yearlyPct = neededYearlyPct(plan.startAmount, plan.monthlyAddition, target, months);
  if (yearlyPct === null) {
    return noPath('out_of_range', `No steady yearly rate reaches ${money(target)} by ${by} from here.`, 'A later date or a larger monthly amount would bring it into range.');
  }
  const highLines = yearlyPct > VERY_HIGH_YEARLY_PCT ? veryHighLines(yearlyPct, months) : [];
  const lines = [`Reaching ${money(target)} by ${by} needs about ${formatRate(yearlyPct)} a year.`, `You would put in ${money(paidIn)} and growth has to add ${money(target - paidIn)}.`, ...highLines];
  return { status: 'needs', yearlyPct, veryHigh: highLines.length > 0, highLines, endAmount: target, months, paidIn, fromGrowth: target - paidIn, lines };
}

/**
 * Where the plan's path sits on a day: the starting amount on or before the start day, the end figure
 * on or after the target date, and the steady-rate figure between. A yearly rate with no date goes on
 * at its rate. Null when the plan has no path.
 */
export function pathValueOn(plan: GoalPlan, day: string): number | null {
  const read = readGoal(plan);
  if (read.yearlyPct === null || !isDay(day)) return null;
  const elapsed = monthsBetween(plan.startDate, day);
  if (read.endAmount === null) return valueAfter(plan.startAmount, plan.monthlyAddition, read.yearlyPct, elapsed); // a rate with no end date
  if (read.months === null || elapsed >= read.months) return read.endAmount;
  return Math.min(read.endAmount, valueAfter(plan.startAmount, plan.monthlyAddition, read.yearlyPct, elapsed));
}

export type StandingStatus =
  | 'ahead'
  | 'behind'
  | 'on_path'
  /** An amount goal whose figure the reader has now, whatever the day. */
  | 'reached'
  /** The day is after the target date and the figure is not reached. */
  | 'date_passed'
  /** The plan has no path to compare with; the lines give the plan's own reason. */
  | 'no_path'
  /** The reader's figure is missing or makes no sense, so nothing is compared. */
  | 'no_figure';

export interface Standing {
  status: StandingStatus;
  /** Where the path sits on the day. Null when there is nothing to compare with. */
  expected: number | null;
  /** The reader's figure less the path's: above zero is ahead. Null when there is nothing to compare with. */
  difference: number | null;
  /** The standing in plain language, one sentence a line: two figures and the gap between them, nothing about what to do. */
  lines: string[];
}

/** The reader's figure on a day against the plan's path: ahead or behind, and by how much. */
export function standingOn(plan: GoalPlan, day: string, currentValue: number): Standing {
  const money = (value: number) => formatWholeCurrency(value, plan.currency);
  const nothing = (status: StandingStatus, lines: string[]): Standing => ({ status, expected: null, difference: null, lines });
  if (!finite(currentValue) || currentValue < 0 || !isDay(day)) return nothing('no_figure', ['There is no figure to compare with the path.']);

  const read = readGoal(plan);
  if (read.status === 'unreadable') return nothing('no_path', read.lines);
  if (plan.kind === 'amount' && currentValue >= plan.targetValue) {
    return { status: 'reached', expected: plan.targetValue, difference: currentValue - plan.targetValue, lines: [`You have ${money(currentValue)}, at or past your goal of ${money(plan.targetValue)}.`] };
  }
  if (read.yearlyPct === null) return nothing('no_path', read.lines);

  if (plan.targetDate !== null && read.endAmount !== null && monthsBetween(plan.targetDate, day) > 0) {
    const short = read.endAmount - currentValue;
    const gap = short > 0 ? `${money(short)} short of` : `${money(-short)} past`;
    const what = plan.kind === 'amount' ? `your goal of ${money(read.endAmount)}` : `the ${money(read.endAmount)} the path came to`;
    return { status: 'date_passed', expected: read.endAmount, difference: -short, lines: [`The date you set, ${formatDay(plan.targetDate)}, has passed.`, `You have ${money(currentValue)}, ${gap} ${what}.`] };
  }

  const expected = pathValueOn(plan, day) as number;
  const difference = currentValue - expected;
  const have = `You have ${money(currentValue)}.`;
  const path = `The path says ${money(expected)} by now`;
  if (Math.abs(difference) <= (expected * ON_PATH_WITHIN_PCT) / 100) return { status: 'on_path', expected, difference, lines: [have, `${path}, so you are on it.`] };
  return difference > 0
    ? { status: 'ahead', expected, difference, lines: [have, `${path}: ${money(difference)} ahead.`] }
    : { status: 'behind', expected, difference, lines: [have, `${path}: ${money(-difference)} behind.`] };
}

/**
 * Where they stand on the path, for a card that already shows what they have: without "You have ...", and nothing at all
 * where there is no path, because those lines count from the day the goal was set and not from today.
 */
export const pathLines = ({ status, lines }: Standing): string[] => (status === 'no_path' ? [] : status === 'ahead' || status === 'behind' || status === 'on_path' ? lines.slice(1) : lines);
