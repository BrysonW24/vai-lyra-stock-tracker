import { holdingSplit, inNewShares, type HoldingSplit, type SplitActions } from '@/lib/holding-splits';
import { NOTE_LIMIT, type LocalHolding } from '@/lib/local-portfolio';

/**
 * Two parcels of one name, as one holding: the shares add and the average cost is weighted by shares.
 * A parcel with no cost makes the whole holding "no cost", never a free half: the same rule the trade
 * log follows (a no-cost lot is not averaged in as free).
 */
export function mergeLots(
  held: { quantity: number; averageBuyPrice: number },
  added: { quantity: number; averageBuyPrice: number },
): { quantity: number; averageBuyPrice: number } {
  const quantity = held.quantity + added.quantity;
  if (held.averageBuyPrice <= 0 || added.averageBuyPrice <= 0) return { quantity, averageBuyPrice: 0 };
  const average = (held.quantity * held.averageBuyPrice + added.quantity * added.averageBuyPrice) / quantity;
  return { quantity, averageBuyPrice: Math.round(average * 1_000_000) / 1_000_000 };
}

/** Both notes as one, or null when they are too long to keep together: the saved one then stays as it is. */
export function joinNotes(saved: string | undefined, typed: string | undefined): string | null {
  const both = [saved, typed].filter(Boolean).join('; ');
  return saved && typed && both.length > NOTE_LIMIT ? null : both;
}

/** The two as one holding, or whose shares cannot be told from before the split. `split` is the one that was counted. */
export type AddedTo = { holding: LocalHolding; split: HoldingSplit | null } | { unclear: 'held' | 'added'; split: HoldingSplit };

/**
 * More shares of a holding kept on this device. Nothing saved is lost: the fees add, both notes stay when they
 * fit, and the purchase day only moves earlier, the rules a logged buy follows. Shares held with no day keep none, as the day of
 * the new ones is not theirs.
 *
 * Each side is in the shares of its own day, so where a split came between them both are brought into today's first,
 * and the holding says so (`countedOn`): its average then mixes the two, and no longer tells which shares it is in.
 * `quote` is the price now, which says what shares a price typed with no day is in.
 */
export function addToHolding(held: LocalHolding, added: LocalHolding, splits: SplitActions, today: string, quote?: number): AddedTo {
  const heldSplit = holdingSplit({ purchaseDate: held.purchaseDate, averagePrice: held.averageBuyPrice, countedOn: held.countedOn }, splits, today, quote);
  if (heldSplit?.state === 'unknown') return { unclear: 'held', split: heldSplit };
  const addedSplit = added.purchaseDate ? holdingSplit({ purchaseDate: added.purchaseDate, averagePrice: added.averageBuyPrice }, splits, today) : heldSplit && splitOfPrice(added.averageBuyPrice, heldSplit, today, quote);
  if (addedSplit?.state === 'unknown') return { unclear: 'added', split: addedSplit };

  const split = heldSplit ?? addedSplit;
  const fee = Math.round(((held.brokerageFee ?? 0) + (added.brokerageFee ?? 0)) * 100) / 100;
  const earlier = held.purchaseDate && added.purchaseDate && added.purchaseDate < held.purchaseDate;
  const notes = joinNotes(held.notes, added.notes);
  const holding = {
    ...held,
    ...mergeLots(inToday(held, heldSplit), inToday(added, addedSplit)),
    ...(added.brokerageFee ? { brokerageFee: fee } : {}),
    ...(earlier ? { purchaseDate: added.purchaseDate } : {}),
    ...(notes ? { notes } : {}),
    ...(split ? { countedOn: today } : {}),
  };
  return { holding, split };
}

function inToday(lot: LocalHolding, split: HoldingSplit | null): { quantity: number; averageBuyPrice: number } {
  const { quantity, averagePrice } = inNewShares(lot.quantity, lot.averageBuyPrice, split);
  return { quantity, averageBuyPrice: averagePrice };
}

/** Which side of `split` a price typed with no day is on: near today's price, near today's price before the split, or neither. */
function splitOfPrice(price: number, split: HoldingSplit, today: string, quote?: number): HoldingSplit {
  const isToday = (at: number) => holdingSplit({ averagePrice: at }, { splits: split.splits, closes: {} }, today, quote) === null;
  return { ...split, state: isToday(price) ? 'after' : isToday(price / split.factor) ? 'before' : 'unknown' };
}
