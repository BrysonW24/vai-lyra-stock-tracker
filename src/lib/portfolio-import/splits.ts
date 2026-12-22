/**
 * Share splits while a broker file is read. A file lists each trade in the shares of its own day, so a
 * sale after a split cannot be taken off an earlier buy one for one. Lots stay as they were bought:
 * every screen restates them the same way (lib/holding-splits.ts).
 */
import { holdingSplit, inNewShares, type HoldingSplit, type SplitActions } from '@/lib/holding-splits';

/** By share. Null when its history could not be read; a share that is missing was never asked for. */
export type SplitHistory = Record<string, SplitActions | null>;

interface Lot {
  symbol: string;
  quantity: number;
  averageBuyPrice: number;
  purchaseDate?: string;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

/** What splits up to today mean for one lot; null when none does, or when none is known. */
export function lotSplit(lot: Lot, history: SplitHistory | undefined): HoldingSplit | null {
  const actions = history?.[lot.symbol];
  return actions ? holdingSplit({ purchaseDate: lot.purchaseDate, averagePrice: lot.averageBuyPrice }, actions, todayIso()) : null;
}

/** How many shares one share of this lot had become by `day`, or null when the record does not say which side of a split it is on. */
export function sharesEach(lot: Lot, day: string | undefined, history: SplitHistory | undefined): number | null {
  const split = lot.purchaseDate ? lotSplit(lot, history) : null;
  // 'after': the file already lists the buy in today's shares.
  if (!split || split.state === 'after') return 1;
  const until = split.splits.filter(({ date }) => !day || date <= day);
  if (!until.length) return 1;
  return split.state === 'unknown' ? null : until.reduce((each, { factor }) => each * factor, 1);
}

/** The lot in today's shares, as the rest of Lyra will count it. */
export function lotToday<T extends Lot>(lot: T, history: SplitHistory | undefined): T {
  const { quantity, averagePrice } = inNewShares(lot.quantity, lot.averageBuyPrice, lotSplit(lot, history));
  return { ...lot, quantity, averageBuyPrice: averagePrice };
}
