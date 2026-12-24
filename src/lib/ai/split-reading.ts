/**
 * A typed holding read across share splits before a figure about it is given to a model or put in a
 * message. Same rules as the portfolio screens (holding-splits.ts). Pure, so the server's card and
 * the browser's copy of a no-account book use one function.
 */
import { holdingSplit, inNewShares, knownSplits, type SplitActions } from '@/lib/holding-splits';

/**
 * `converted`: counted in today's shares. `unchecked`: the split history could not be read, or the
 * only price may still be an old-share price. `unclear`: a split happened and the record does not say
 * which side of it it was written on. The last two give no value.
 */
export type SplitDoubt = 'converted' | 'unchecked' | 'unclear';

export function readAcrossSplits(
  record: { quantity: number; averagePrice: number; purchaseDate?: string | null; countedOn?: string | null },
  actions: SplitActions | null | undefined,
  today: string,
  price?: number | null,
): { quantity: number; averagePrice: number; split?: SplitDoubt; lastSplit?: string } {
  const asTyped = { quantity: record.quantity, averagePrice: record.averagePrice };
  const known = knownSplits(actions);
  if (!known) return { ...asTyped, split: 'unchecked' };
  const split = holdingSplit(record, known, today, price ?? undefined);
  if (!split || split.state === 'after') return asTyped;
  if (split.state === 'unknown') return { ...asTyped, split: 'unclear' };
  return { ...inNewShares(record.quantity, record.averagePrice, split), split: 'converted', lastSplit: split.splits.at(-1)!.date };
}
