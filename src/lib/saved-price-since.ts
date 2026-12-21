/**
 * Price change since a name was saved, read across share splits. The price a reader saved is in the
 * shares of that day; today's close is restated for any split since. Set side by side unchanged, a
 * 10-for-1 split reads as a 90% fall. The split factors come from the existing split history
 * (`Split` in holding-splits.ts); nothing here estimates a split.
 *
 * Which day a price belongs to is read on the exchange's own calendar, because that is the calendar
 * a split is dated on: a split dated the 11th takes effect when that exchange opens on the 11th.
 * Not the UTC day (which is the wrong day for half of every Sydney morning) and not the reader's own
 * day either: at 7am on the 11th in Sydney a US name is still trading its session of the 10th, so a
 * split dated the 11th has not happened to the price just saved. No clock is read here at all.
 */
import type { Split } from '@/lib/holding-splits';

interface Exchange {
  zone: string;
  /** Minutes after local midnight that the session opens. */
  opens: number;
}
const NEW_YORK: Exchange = { zone: 'America/New_York', opens: 9 * 60 + 30 };
const SYDNEY: Exchange = { zone: 'Australia/Sydney', opens: 10 * 60 };

const exchangeFor = (symbol: string): Exchange => (symbol.toUpperCase().endsWith('.AX') ? SYDNEY : NEW_YORK);

/**
 * The exchange day (YYYY-MM-DD) whose session a price read at `stamp` belongs to. Before the open the
 * last price is still the session before, so the day is the one before. Null for an unreadable stamp.
 */
export function sessionDay(stamp: string | null | undefined, symbol: string): string | null {
  const at = stamp ? Date.parse(stamp) : Number.NaN;
  if (!Number.isFinite(at)) return null;
  const exchange = exchangeFor(symbol);
  return new Intl.DateTimeFormat('en-CA', { timeZone: exchange.zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(at - exchange.opens * 60_000),
  );
}

/**
 * New shares for each old one across the splits that took effect after the saved price's session and
 * no later than the close's session. With no day for the close, every split after the save counts:
 * the history only holds splits that have happened.
 */
export function splitFactorSince(splits: ReadonlyArray<Split>, savedDay: string, closeDay: string | null): number {
  return splits
    .filter((split) => split.date > savedDay && (closeDay === null || split.date <= closeDay))
    .reduce((product, split) => product * split.factor, 1);
}

/** Whether a split since the save makes the two recorded prices disagree with the percent change shown. */
export function splitSinceSaved(symbol: string, savedAt: string, splits: ReadonlyArray<Split> | null, closeAt?: string | null): boolean {
  const savedDay = sessionDay(savedAt, symbol);
  return splits !== null && savedDay !== null && splitFactorSince(splits, savedDay, sessionDay(closeAt, symbol)) !== 1;
}

/**
 * Percent change from the saved price to the close, with the saved price put into the close's
 * shares. Null when there is nothing to compare, the save stamp cannot be read, or the split history
 * has not been read (a price change that may be a split is held back, not shown). `closeAt` is the
 * stamp of the read the close came from.
 */
export function priceSinceSaved(
  symbol: string,
  close: number,
  savedPrice: number | undefined,
  savedAt: string,
  splits: ReadonlyArray<Split> | null,
  closeAt?: string | null,
): number | null {
  if (!savedPrice || !(close > 0) || splits === null) return null;
  const savedDay = sessionDay(savedAt, symbol);
  if (savedDay === null) return null;
  const factor = splitFactorSince(splits, savedDay, sessionDay(closeAt, symbol));
  if (!(factor > 0)) return null;
  const savedInClose = savedPrice / factor;
  return ((close - savedInClose) / savedInClose) * 100;
}
