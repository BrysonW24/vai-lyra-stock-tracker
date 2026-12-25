import { addMonths } from '@/lib/goal';
import { formatCurrency } from '@/lib/format';

/** The scale and short words of the goal's picture (goal-setup-v3.html). Pure. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2034-06-30" or "2034-06" as "Jun 2034". */
export const monthWords = (day: string): string => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

/** The smallest of 1, 2, 2.5, 5 and 10 times a power of ten that is at least `value`. */
function stepFor(value: number): number {
  const unit = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 2.5, 5, 10].find((step) => step * unit >= value * (1 - 1e-9)) ?? 10) * unit;
}

const cut = (value: number) => String(Math.round(value * 100) / 100);

/** An amount short enough for an axis: "100k", "2.5M". `mark` is the currency's own sign ("A$"). */
export function shortAmount(value: number, mark = ''): string {
  if (value === 0) return '0';
  const [size, letter] = value >= 1e12 ? [1e12, 'T'] : value >= 1e9 ? [1e9, 'B'] : value >= 1e6 ? [1e6, 'M'] : value >= 1e3 ? [1e3, 'k'] : [1, ''];
  return `${mark}${cut(value / Number(size))}${letter}`;
}

/** Three figures: 473,238 is 473,000. For an amount worked out from the past, which is not known to the dollar. */
export const roundly = (value: number): number => (value < 1000 ? Math.round(value) : Number(value.toPrecision(3)));

export const currencyMark = (currency: string): string => formatCurrency(0, currency).replace(/[\d.,\s]/g, '');

/** Two or three marks down from the figure the path ends at, with room above it for the dot. */
export function pathScale(highest: number): { top: number; marks: number[] } {
  const step = stepFor(Math.max(highest, 1) / 3);
  const first = Math.ceil(Math.max(highest, 1) / (step / 2) - 1e-9) * (step / 2);
  const marks: number[] = [];
  for (let mark = first; mark >= 0; mark -= step) marks.push(mark);
  return { top: first / 0.893, marks };
}

/** The month halfway along. */
export function halfTick(startDay: string, months: number): { at: number; text: string } {
  const half = Math.round(months / 2);
  return { at: half / months, text: monthWords(addMonths(startDay, half) ?? startDay) };
}
