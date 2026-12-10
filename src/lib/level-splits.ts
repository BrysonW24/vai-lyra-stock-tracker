/**
 * A price level a reader wrote, read across share splits - pure.
 *
 * Prices are restated for a split and a typed level is not, so a level is divided by every split that
 * took effect after it was set. With no set date and a split in the past year, or with no split
 * history, the level is not checked: no trigger, no "above" or "below", no distance. The saved level
 * is never rewritten. The words match the scanner's.
 *
 * Which day a level was set on, and which day it is now, are both read on the exchange's own session
 * calendar (`sessionDay`), per symbol: a split dated the 11th takes effect when that exchange opens
 * on the 11th. Not the UTC day, not the reader's date, and not New York for an ASX name. The scanner
 * reads both days the same way (workers/stock_scanner/splits.py, `set_day` and `session_today`), and
 * tests/fixtures/level-split-parity.json is one table of cases that both sides' tests read.
 */
import { formatCurrency } from '@/lib/format';
import type { Split } from '@/lib/holding-splits';
import { sessionDay } from '@/lib/saved-price-since';
import { currencyForSymbol } from '@/lib/symbols';

export interface LevelReading {
  state: 'as_set' | 'converted' | 'unchecked' | 'loading';
  /** The level in today's shares; null when it is not checked. */
  level: number | null;
  note: string | null;
}

/** Undefined while the history is loading; null when it could not be read. */
export type SplitHistory = { splits: Split[] } | null | undefined;

const YEAR_MS = 365 * 86_400_000;

/**
 * The exchange day a level was set on: the session a stored stamp belongs to on that symbol's
 * exchange (before the open it is still the session before). A bare date is taken as that day.
 * With no symbol it reads as New York, which is what a caller that passes only the stamp gets.
 */
export function setDay(setAt: string | null | undefined, symbol = ''): string | null {
  if (!setAt || Number.isNaN(Date.parse(setAt))) return null;
  return setAt.length === 10 ? setAt : sessionDay(setAt, symbol);
}

/** The exchange day whose session is the latest one for this symbol at `nowMs`. */
export function sessionToday(symbol: string, nowMs: number = Date.now()): string {
  return sessionDay(new Date(nowMs).toISOString(), symbol) as string;
}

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
  today: string = sessionToday(symbol),
): LevelReading {
  if (history === undefined) return { state: 'loading', level: null, note: 'Checking for share splits before reading your level.' };
  const typed = formatCurrency(level, currencyForSymbol(symbol));
  if (history === null) {
    return { state: 'unchecked', level: null, note: `${symbol}: share split history is unavailable, so your ${typed} level is not being checked.` };
  }

  const set = setDay(setAt, symbol);
  const since = history.splits.filter(
    (split) => split.date <= today && (set ? split.date > set : Date.parse(today) - Date.parse(split.date) <= YEAR_MS),
  );
  const factor = since.reduce((product, split) => product * split.factor, 1);
  // With no date, any split in the past year leaves the level in unknown shares, as the scanner has it.
  const placed = set ? factor === 1 : since.every((split) => split.factor === 1);
  if (placed || !(factor > 0)) {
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
