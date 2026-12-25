/** What moved your day, as steps that add up to the day's figure (chart-waterfall-v3.html, frames 1 and 2). Pure. */
import { formatCurrency, formatSignedPercent, formatWholeCurrency } from '@/lib/format';
import type { DayFigure } from '@/lib/portfolio-figures';
import type { DayPush } from '@/lib/portfolio-lines';
import { currencyWords } from '@/lib/money-named';
import { addUp, type StepRow } from '@/lib/steps';

/** More names than this and the smallest become one bar. */
const MOST_STEPS = 8;
const LARGEST_KEPT = 6;

export interface DaySteps {
  label: string;
  figure: string;
  tone: 'up' | 'down' | 'flat';
  /** "+0.7%", or "3 of 4 holdings" when some were left out. */
  second: string;
  notes: string[];
  /** Empty for one holding: it is the whole day. */
  rows: StepRow[];
}

const listed = (names: string[]) => (names.length > 3 ? `${names.length} holdings` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!);

/** Null when no holding's move was read. `pushes` come largest gain first, as `dayPushes` gives them. */
export function daySteps(day: DayFigure, pushes: DayPush[], ownLabel = false): DaySteps | null {
  if (day.read === 0 || pushes.length === 0) return null;
  // Whole money, as the page prints the total. Where every step is small, the cents are the story.
  const cents = Math.max(...pushes.map(({ money }) => Math.abs(money)), Math.abs(day.money)) < 100;
  const unit = cents ? 0.01 : 1;
  const size = (push: DayPush) => Math.abs(push.money);
  const kept = pushes.length > MOST_STEPS ? new Set([...pushes].sort((a, b) => size(b) - size(a)).slice(0, LARGEST_KEPT)) : null;
  const shown = kept ? pushes.filter((push) => kept.has(push)) : pushes;
  const others = kept ? pushes.filter((push) => !kept.has(push)) : [];
  const steps = [...shown.map(({ symbol, money }) => ({ name: symbol, money })), ...(others.length ? [{ name: `${others.length} others`, money: others.reduce((sum, { money }) => sum + money, 0) }] : [])];
  const added = addUp(steps.map(({ money }) => money), day.money, unit);
  if (!added) return null;

  const words = (units: number) => `${units > 0 ? '+' : ''}${cents ? formatCurrency(units * unit, day.currency) : formatWholeCurrency(units, day.currency)}`;
  const total = added.total;
  const whole = day.leftOut.length === 0;
  // With a card for each currency, a count is of that currency's holdings and says so.
  const inOwn = ownLabel ? ` in ${(currencyWords(day.currency) ?? day.currency).replace(/ \(.*\)$/, '')}` : '';
  const notes: string[] = [];
  // A holding can have a price and no move to count, while a split is being checked.
  if (!whole) notes.push(`No move to count for ${listed(day.leftOut)}, so ${day.leftOut.length > 1 ? 'they are' : 'it is'} left out`);
  else if (pushes.length === 1) notes.push(`You hold 1 name${inOwn}, so it is the whole day`);
  else if (total > 0 && pushes[0]!.money > day.money / 2) notes.push(`${pushes[0]!.symbol} did most of it`);
  else if (total !== 0) {
    const same = pushes.filter(({ money }) => Math.sign(money) === Math.sign(total)).length;
    const which = same < pushes.length ? `${same} of your ${pushes.length}` : same === 2 ? 'Both' : `All ${same}`;
    notes.push(`${which} holdings${inOwn} ${total > 0 ? 'rose' : 'fell'}`);
  }
  return {
    label: `What moved your portfolio ${day.when}${ownLabel ? `, ${day.currency}` : ''}`,
    figure: words(total),
    tone: total > 0 ? 'up' : total < 0 ? 'down' : 'flat',
    second: day.pct === null ? `${day.read} of ${day.of} holdings` : formatSignedPercent(day.pct),
    notes,
    rows: pushes.length === 1 ? [] : [
      ...steps.map(({ name }, at) => ({ name, value: added.steps[at]!, text: words(added.steps[at]!) })),
      { name: whole ? 'Your day' : 'So far', value: total, text: words(total), total: true },
    ],
  };
}
