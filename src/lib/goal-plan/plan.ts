import { formatWholeCurrency } from '@/lib/format';

/**
 * A reader's goal as a plan: a figure or a yearly rate, a date, what they had on the day they set it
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
  /** The day to reach it by, as YYYY-MM-DD. */
  targetDate: string;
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
  /** The figure on the target date: the target itself, or what a rate goal comes to. Null when there is no path. */
  endAmount: number | null;
  /** Months from the start day to the target date. */
  months: number;
  /** The starting amount plus every monthly addition up to the date: the reader's own money. */
  paidIn: number;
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
  isDay(plan.startDate) && isDay(plan.targetDate);

/** What the plan would need, or what its stated rate comes to, with the reason when there is no path. */
export function readGoal(plan: GoalPlan): GoalRead {
  const money = (value: number) => formatWholeCurrency(value, plan.currency);
  if (!readable(plan)) {
    return { status: 'unreadable', yearlyPct: null, veryHigh: false, highLines: [], endAmount: null, months: 0, paidIn: 0, fromGrowth: null, lines: ['This goal could not be read.'] };
  }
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
 * on or after the target date, and the steady-rate figure between. Null when the plan has no path.
 */
export function pathValueOn(plan: GoalPlan, day: string): number | null {
  const read = readGoal(plan);
  if (read.yearlyPct === null || read.endAmount === null || !isDay(day)) return null;
  const elapsed = monthsBetween(plan.startDate, day);
  if (elapsed >= read.months) return read.endAmount;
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
  if (read.endAmount === null || read.yearlyPct === null) return nothing('no_path', read.lines);

  if (monthsBetween(plan.targetDate, day) > 0) {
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
