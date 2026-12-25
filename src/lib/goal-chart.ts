import { addMonths } from '@/lib/goal';
import { formatCurrency } from '@/lib/format';

/** The scales and short words of the two goal pictures (chart-goal-fan-v3.html, goal-setup-v3.html). Pure. */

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

/** From nothing to just past the highest figure, in four or five even steps. The goal line is never at the very top, so its name has room. */
export function roadScale(highest: number, goal: number): { top: number; marks: number[] } {
  const most = Math.max(highest, goal * 1.12, 1);
  const step = stepFor(most / 5);
  const steps = Math.ceil(most / step - 1e-9);
  return { top: step * steps, marks: Array.from({ length: steps + 1 }, (_, i) => i * step) };
}

/** Two or three marks down from the figure the path ends at, with room above it for the dot. */
export function pathScale(highest: number): { top: number; marks: number[] } {
  const step = stepFor(Math.max(highest, 1) / 3);
  const first = Math.ceil(Math.max(highest, 1) / (step / 2) - 1e-9) * (step / 2);
  const marks: number[] = [];
  for (let mark = first; mark >= 0; mark -= step) marks.push(mark);
  return { top: first / 0.893, marks };
}

/**
 * Where the word between the two ends sits, 0 to 1: the start of the year nearest the middle, or the middle
 * month of a road too short to hold one there.
 */
export function yearTick(startDay: string, months: number): { at: number; text: string } {
  const month = Number(startDay.slice(5, 7)) - 1;
  const toJanuary = Math.max(0, Math.round((months * 0.45 + month) / 12)) * 12 - month;
  const at = toJanuary / months;
  if (at >= 0.28 && at <= 0.62) return { at, text: String(Number(startDay.slice(0, 4)) + (toJanuary + month) / 12) };
  return halfTick(startDay, months);
}

/** The month halfway along. */
export function halfTick(startDay: string, months: number): { at: number; text: string } {
  const half = Math.round(months / 2);
  return { at: half / months, text: monthWords(addMonths(startDay, half) ?? startDay) };
}
