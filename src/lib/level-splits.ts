/**
 * A price level a reader wrote, read across share splits - pure.
 *
 * Prices are restated for a split and a typed level is not, so a level is divided by every split that
 * took effect after it was set. With no set date and a split in the past year, or with no split
 * history, the level is not checked: no trigger, no "above" or "below", no distance. The saved level
 * is never rewritten. The words match the scanner's.
 */
import { formatCurrency } from '@/lib/format';
import type { Split } from '@/lib/holding-splits';
import { currencyForSymbol } from '@/lib/symbols';

export interface LevelReading {
  state: 'as_set' | 'converted' | 'unchecked' | 'loading';
  /** The level in today's shares; null when it is not checked. */
  level: number | null;
  note: string | null;
}

/** Undefined while the history is loading; null when it could not be read. */
export type SplitHistory = { splits: Split[] } | null | undefined;

const SMALL = Math.log(1.25);
const YEAR_MS = 365 * 86_400_000;

/** The later of two saved dates, for a row with no stamp of its own. */
export function laterDate(a: string | null | undefined, b: string | null | undefined): string | null {
  const dates = [a, b].filter((date): date is string => Boolean(date) && !Number.isNaN(Date.parse(date as string)));
  return dates.sort((x, y) => Date.parse(y) - Date.parse(x))[0] ?? null;
}

export function readLevel(
  symbol: string,
  level: number,
  setAt: string | null | undefined,
  history: SplitHistory,
  today: string = new Date().toISOString().slice(0, 10),
): LevelReading {
  if (history === undefined) return { state: 'loading', level: null, note: 'Checking for share splits before reading your level.' };
  const typed = formatCurrency(level, currencyForSymbol(symbol));
  if (history === null) {
    return { state: 'unchecked', level: null, note: `${symbol}: share split history is unavailable, so your ${typed} level is not being checked.` };
  }

  const set = setAt && !Number.isNaN(Date.parse(setAt)) ? new Date(setAt).toISOString().slice(0, 10) : null;
  const since = history.splits.filter(
    (split) => split.date <= today && (set ? split.date > set : Date.parse(today) - Date.parse(split.date) <= YEAR_MS),
  );
  const factor = since.reduce((product, split) => product * split.factor, 1);
  if (!since.length || !(factor > 0) || factor === 1 || (!set && Math.abs(Math.log(factor)) <= SMALL)) {
    return { state: 'as_set', level, note: null };
  }
  if (!set) {
    return {
      state: 'unchecked',
      level: null,
      note: `${symbol}: your ${typed} level was set before a share split, so Lyra is not checking it. Set it again at today's share price.`,
    };
  }
  const adjusted = level / factor;
  const events = since.map((split) => split.label).join(', then ');
  return {
    state: 'converted',
    level: adjusted,
    note: `${symbol} split ${events} after you set ${typed}, so Lyra reads your level as ${formatCurrency(adjusted, currencyForSymbol(symbol))}.`,
  };
}
