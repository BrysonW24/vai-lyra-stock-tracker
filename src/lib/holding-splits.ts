/**
 * Share splits against a reader's own record - pure.
 *
 * Prices from Yahoo are restated for a split; the quantity and average price a reader typed are not.
 * Left alone, a 10-for-1 split reads as a 90% loss overnight. The record itself says which side of
 * the split it was written on: the price paid, set beside that day's restated close, is either about
 * the split ratio (written in old shares) or about one (already in new shares). When it is neither,
 * no value or gain is shown rather than a wrong one. Nothing is written back to the record.
 *
 * The same rules run in the scanner: workers/stock_scanner/splits.py.
 */

export interface Split {
  /** The first day the shares traded split, YYYY-MM-DD. */
  date: string;
  /** New shares for each old one: 10 for 10-for-1, 0.1 for 1-for-10. */
  factor: number;
  label: string;
}

export interface SplitActions {
  splits: Split[];
  /** Restated closes by day. */
  closes: Record<string, number>;
  /** False when the splits themselves could not be read, so an empty list is not "none". */
  splitsKnown?: boolean;
}

/** The split history to go by, or null when there is none to go by. */
export const knownSplits = <T extends SplitActions>(actions: T | null | undefined): T | null => (actions && actions.splitsKnown !== false ? actions : null);

export interface HoldingSplit {
  /** 'before': the record is in old shares and is converted. 'unknown': it cannot be told. */
  state: 'before' | 'after' | 'unknown';
  factor: number;
  /** The splits concerned, oldest first. */
  splits: Split[];
}

/** A ratio this close to one (a small stock dividend) moves no figure enough to guess about. */
const SMALL = Math.log(1.25);
/** How far a price paid may sit from the day's close and still count as that price. */
const TOLERANCE = Math.log(1.35);

const near = (ratio: number, target: number, factor: number) => Math.abs(Math.log(ratio / target)) < Math.min(TOLERANCE, Math.abs(Math.log(factor)) / 2);

/** The close on `day`, or of the last session before it. */
function closeOn(closes: Record<string, number>, day: string): number | undefined {
  const at = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(at)) return undefined;
  for (let back = 0; back <= 10; back++) {
    const close = closes[new Date(at - back * 86_400_000).toISOString().slice(0, 10)];
    if (close) return close;
  }
  return undefined;
}

/** What splits mean for one holding, or null when none concerns it. `today` is YYYY-MM-DD. */
export function holdingSplit(
  record: { purchaseDate?: string | null; averagePrice: number; countedOn?: string | null },
  actions: SplitActions,
  today: string,
  currentPrice?: number,
): HoldingSplit | null {
  const bought = record.purchaseDate || null;
  // Known to be in the shares of that day, so only a split since then is missing from it, whatever the price looks like.
  const counted = record.countedOn || null;
  const splits = actions.splits
    .filter((split) => split.date <= today && (counted ? split.date > counted : bought ? split.date > bought : true))
    .sort((a, b) => a.date.localeCompare(b.date));
  const factor = splits.reduce((product, split) => product * split.factor, 1);
  if (!splits.length || !(factor > 0) || Math.abs(Math.log(factor)) <= SMALL) return null;

  if (counted) return { state: 'before', factor, splits };
  if (!bought) {
    // No purchase date: a split of any age may be missing from the record. Only a price paid close to today's
    // price says the record is in today's shares; anything else cannot be checked.
    const looksNew = typeof currentPrice === 'number' && currentPrice > 0 && near(record.averagePrice / currentPrice, 1, factor);
    return looksNew ? null : { state: 'unknown', factor, splits };
  }
  const close = closeOn(actions.closes, bought);
  const ratio = close && close > 0 ? record.averagePrice / close : null;
  const state = ratio === null ? 'unknown' : near(ratio, factor, factor) ? 'before' : near(ratio, 1, factor) ? 'after' : 'unknown';
  return { state, factor, splits };
}

/** The quantity and average price to count: converted when the record is in old shares. */
export function inNewShares(quantity: number, averagePrice: number, split: HoldingSplit | null | undefined): { quantity: number; averagePrice: number } {
  if (split?.state !== 'before') return { quantity, averagePrice };
  return { quantity: Number((quantity * split.factor).toFixed(6)), averagePrice: averagePrice / split.factor };
}

/** "4 May 2026", from YYYY-MM-DD. */
export const longDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** Each split concerned and its day: "10-for-1 on 10 June 2024". */
export const splitDays = (split: HoldingSplit) => split.splits.map((event) => `${event.label} on ${longDate(event.date)}`).join(', then ');
const shares = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 4 });

/**
 * What a holding row says about its split read: the note above when figures were converted or hidden, and when the
 * record already looks like today's shares, a line saying so, so a split-era holding never shows bare figures.
 */
export function holdingSplitNote(symbol: string, recordedQuantity: number, split: HoldingSplit | null | undefined): string | null {
  const note = splitNote(symbol, recordedQuantity, split);
  if (note || split?.state !== 'after') return note;
  return `${symbol} split ${splitDays(split)}, after you bought. The price you saved looks like today's shares, so your shares and price are used as saved.`;
}

/** What the reader is told about a split that changed, or hid, a holding's figures. */
export function splitNote(symbol: string, recordedQuantity: number, split: HoldingSplit | null | undefined): string | null {
  if (!split || split.state === 'after') return null;
  if (split.state === 'before') {
    return `${symbol} split ${splitDays(split)}, after you bought. Your ${shares(recordedQuantity)} shares are counted as ${shares(recordedQuantity * split.factor)}; your saved record is unchanged.`;
  }
  return `${symbol} split ${splitDays(split)}. Lyra cannot tell whether your quantity and price are from before it, so no value or gain is shown. Add the holding again in today's shares and price.`;
}
