import type { LocalHolding } from '@/lib/local-portfolio';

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

/**
 * More shares of a holding kept on this device. Nothing saved is lost: the fees add, both notes stay, and the
 * purchase day only moves earlier, the rules a logged buy follows. Shares held with no day keep none, as the day of
 * the new ones is not theirs.
 */
export function addToHolding(held: LocalHolding, added: LocalHolding): LocalHolding {
  const fee = Math.round(((held.brokerageFee ?? 0) + (added.brokerageFee ?? 0)) * 100) / 100;
  const earlier = held.purchaseDate && added.purchaseDate && added.purchaseDate < held.purchaseDate;
  const notes = [held.notes, added.notes].filter(Boolean).join('; ');
  return {
    ...held,
    ...mergeLots(held, added),
    ...(added.brokerageFee ? { brokerageFee: fee } : {}),
    ...(earlier ? { purchaseDate: added.purchaseDate } : {}),
    ...(notes ? { notes } : {}),
  };
}
