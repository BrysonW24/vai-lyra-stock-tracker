/** Words both pages share. Safe in the browser: no registry and no database here. */
import type { View } from './read';

export const VIEWS: View[] = ['day', 'week', 'month'];
export type Tab = View | 'long';
export const TABS: { value: Tab; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  // One word, so it does not break over two lines on the smallest phone.
  { value: 'long', label: '18\u00a0mths' },
];
export const tabOf = (value: unknown): Tab => TABS.find((tab) => tab.value === value)?.value ?? 'week';

/** Past cases, or separate stretches, before Lyra says anything. */
export const ENOUGH = 30;

export const strengthWord = (value: number) => (Math.abs(value) >= 0.7 ? 'Strong' : Math.abs(value) >= 0.5 ? 'Medium' : 'Light');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2016-12-08" as "Dec 2016". */
export const monthLabel = (day: string) => (/^\d{4}-\d{2}/.test(day) ? `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}` : day);

export const NOT_CAUSE = 'Moving together is not causing';

/** A chart did not arrive in the last run, so there is no count: never shown as a count of nothing. */
export const NOT_READ = 'Not read this time';
