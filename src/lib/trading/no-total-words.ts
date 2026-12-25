/** Words for a practice account whose total, or a result in it, is not known. Kept apart from the sums, so a page can use them. */
import { signedMoneyNamed } from '@/lib/money-named';

interface LeftOut {
  /** Shares no total holds. */
  notCounted?: string[];
  /** Those of them left out because a sale's result is not known, its share splits not having been read. */
  splitsUnread?: string[];
}

/** What Lyra did not have, as the end of a sentence that starts with "Lyra". Null when every share is in the total. */
export function whyNoTotal({ notCounted, splitsUnread }: LeftOut): string | null {
  const splits = splitsUnread ?? [];
  const rates = (notCounted ?? []).filter((symbol) => !splits.includes(symbol));
  const why = [
    ...(rates.length ? [`has no exchange rate for ${rates.join(', ')}`] : []),
    ...(splits.length ? [`could not read the share splits for ${splits.join(', ')}`] : []),
  ];
  return why.length ? why.join(' and ') : null;
}

/** What a sale made, or why it is not known. */
export const realisedWords = (realised: number | null | undefined, currency: string | null | undefined) =>
  realised === null ? 'not known, as the share splits could not be read' : realised === undefined ? 'n/a' : signedMoneyNamed(realised, currency);

/** A holding whose gain is not known because its splits could not be read. It is valued at what was paid for it. */
export const SPLITS_UNREAD_HELD = 'Share splits could not be read, so that position is valued at entry.';
