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
