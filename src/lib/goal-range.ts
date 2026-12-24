import { formatWholeCurrency } from '@/lib/format';

/**
 * How far the road to a goal has spread before: real past months of one index, replayed over a plan.
 * Pure: no reads, no clock. It counts what happened. It never says what will happen, and never gives odds.
 *
 * A stretch is the plan's length in months, and one starts in every month the history can hold a whole one.
 * Stretches overlap, so there are far fewer separate tries than stretches. `separate` carries that count.
 */

/** The shortest and longest plan this answers for, in months. */
export const SHORTEST_RANGE_MONTHS = 12;
export const LONGEST_RANGE_MONTHS = 240;
/**
 * Fewer stretches than this draw no range. One starts each month, so 120 is ten years of different starts:
 * with fewer, nearly all of them share the same years.
 */
export const LEAST_STRETCHES = 120;

export interface IndexHistory {
  /** As a reader knows it, such as "S&P 500". */
  name: string;
  /** The money the index is measured in. A plan in another currency has not had the exchange rate applied. */
  currency: 'USD' | 'AUD';
  /** Whether dividends are put back in. 'after_withholding_tax' is an index's net total return. */
  dividends: 'before_tax' | 'after_withholding_tax' | 'left_out';
  /** The last close of each finished month, oldest first, with no month missing. */
  months: { month: string; value: number }[];
}

export interface RangePlan {
  startAmount: number;
  /** Added at the end of each month, after that month's move. */
  monthlyAddition: number;
  /** Whole months, from SHORTEST_RANGE_MONTHS to LONGEST_RANGE_MONTHS. */
  months: number;
  /** The amount to reach, or null when the plan has none. */
  target: number | null;
}

/** 1 in 10 stretches stood below `low`, half stood below `middle`, and 1 in 10 stood above `high`. */
export interface RangePoint {
  month: number;
  low: number;
  middle: number;
  high: number;
}

interface Drawn {
  stretches: number;
  /** How many stretches of this length fit end to end, sharing no month. */
  separate: number;
  /** The first month of the first stretch and of the last one, as YYYY-MM. */
  firstStart: string;
  lastStart: string;
}

export type GoalRange =
  | ({ status: 'ready'; points: RangePoint[]; reached: number | null } & Drawn)
  | ({ status: 'too_few' } & Drawn)
  | { status: 'too_short'; historyMonths: number }
  | { status: 'unreadable' };

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
/** Months counted from year 0, or null when the text is not a month. */
function monthNumber(month: string): number | null {
  const parts = MONTH.exec(month);
  return parts ? Number(parts[1]) * 12 + Number(parts[2]) - 1 : null;
}
const monthText = (number: number) => `${String(Math.floor(number / 12)).padStart(4, '0')}-${String((number % 12) + 1).padStart(2, '0')}`;

/**
 * Daily closes as the last close of each finished month. The newest month is always left off, because
 * nothing here can tell that it is over. Null when a month is missing in between, a date is out of order,
 * or a close is not a price: a gap would be replayed as one very large month.
 */
export function monthEnds(dates: string[], closes: number[]): IndexHistory['months'] | null {
  if (dates.length !== closes.length) return null;
  const ends: IndexHistory['months'] = [];
  for (let i = 0; i < dates.length; i += 1) {
    const month = dates[i]!.slice(0, 7);
    const value = closes[i]!;
    if (monthNumber(month) === null || !Number.isFinite(value) || value <= 0) return null;
    if (i > 0 && dates[i]! <= dates[i - 1]!) return null;
    const last = ends[ends.length - 1];
    if (last?.month === month) last.value = value;
    else ends.push({ month, value });
  }
  ends.pop();
  return unbroken(ends) ? ends : null;
}

function unbroken(months: IndexHistory['months']): boolean {
  return months.every(({ month, value }, i) => {
    const number = monthNumber(month);
    if (number === null || !Number.isFinite(value) || value <= 0) return false;
    return i === 0 || number === monthNumber(months[i - 1]!.month)! + 1;
  });
}

/** The value `share` of the way through a sorted list, between the two nearest when it falls between them. */
function at(sorted: number[], share: number): number {
  const place = (sorted.length - 1) * share;
  const below = Math.floor(place);
  const above = Math.min(below + 1, sorted.length - 1);
  return sorted[below]! + (sorted[above]! - sorted[below]!) * (place - below);
}

const cents = (value: number) => Math.round(value * 100) / 100;

/** Replays every past stretch of the plan's length over the plan. */
export function replayPlan(history: IndexHistory, plan: RangePlan): GoalRange {
  const { startAmount, monthlyAddition, months, target } = plan;
  const amounts = [startAmount, monthlyAddition];
  if (!amounts.every((amount) => Number.isFinite(amount) && amount >= 0) || startAmount + monthlyAddition === 0) return { status: 'unreadable' };
  if (!Number.isInteger(months) || months < SHORTEST_RANGE_MONTHS || months > LONGEST_RANGE_MONTHS) return { status: 'unreadable' };
  if (target !== null && !(Number.isFinite(target) && target > 0)) return { status: 'unreadable' };
  if (history.months.length < 2 || !unbroken(history.months)) return { status: 'unreadable' };

  // The first month end is only a starting level, so it holds no month's move of its own.
  const moves = history.months.slice(1).map(({ value }, i) => value / history.months[i]!.value);
  const stretches = moves.length - months + 1;
  if (stretches < 1) return { status: 'too_short', historyMonths: moves.length };
  const firstStart = monthNumber(history.months[1]!.month)!;
  const drawn: Drawn = {
    stretches,
    separate: Math.floor(moves.length / months),
    firstStart: monthText(firstStart),
    lastStart: monthText(firstStart + stretches - 1),
  };
  if (stretches < LEAST_STRETCHES) return { status: 'too_few', ...drawn };

  const standing = new Array<number>(stretches).fill(startAmount);
  const points: RangePoint[] = [{ month: 0, low: startAmount, middle: startAmount, high: startAmount }];
  for (let month = 1; month <= months; month += 1) {
    for (let s = 0; s < stretches; s += 1) standing[s] = standing[s]! * moves[s + month - 1]! + monthlyAddition;
    const sorted = [...standing].sort((a, b) => a - b);
    points.push({ month, low: cents(at(sorted, 0.1)), middle: cents(at(sorted, 0.5)), high: cents(at(sorted, 0.9)) });
  }
  const reached = target === null ? null : standing.filter((ended) => cents(ended) >= cents(target)).length;
  return { status: 'ready', points, reached, ...drawn };
}

const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (month: string) => `${NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function lengthWords(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years ? count(years, 'year') : '', rest ? count(rest, 'month') : ''].filter(Boolean).join(' ');
}

const DIVIDENDS: Record<IndexHistory['dividends'], string> = {
  before_tax: 'with dividends put back in, before tax',
  after_withholding_tax: 'with dividends put back in, after withholding tax',
  left_out: 'without dividends, so real results were higher',
};
const MONEY: Record<IndexHistory['currency'], string> = { USD: 'US dollars', AUD: 'Australian dollars' };

/** The range in plain words, each line a whole sentence. Every line is about the past. */
export function rangeLines(history: IndexHistory, plan: RangePlan, planCurrency: string, range: GoalRange): string[] {
  if (range.status === 'unreadable') return ['The past range could not be worked out.'];
  const length = lengthWords(plan.months);
  if (range.status === 'too_short') return [`The history covers ${lengthWords(range.historyMonths)}, which is shorter than ${length}.`];

  const drawnFrom = `${count(range.stretches, 'past stretch', 'past stretches')} of ${length}, one starting each month from ${monthName(range.firstStart)} to ${monthName(range.lastStart)}.`;
  const overlap = range.separate === 1
    ? 'They overlap so much that only 1 fits without sharing a month.'
    : `They overlap: only ${range.separate} fit end to end without sharing a month.`;
  if (range.status === 'too_few') return ['There are too few past stretches to draw a range.', drawnFrom, overlap];

  const lines: string[] = [];
  if (range.reached !== null && plan.target !== null) {
    lines.push(`${range.reached} of ${range.stretches} past stretches ended at ${formatWholeCurrency(plan.target, planCurrency)} or more.`);
  }
  lines.push(drawnFrom, overlap, `The index is the ${history.name}, ${DIVIDENDS[history.dividends]}, in ${MONEY[history.currency]}.`);
  if (planCurrency !== history.currency) lines.push('Your plan is in another currency, and moves in the exchange rate are left out.');
  lines.push('Fees and your own tax are left out.', 'This is what happened before, not what will happen.');
  return lines;
}
