import { dayWords, type NewItem } from '@/components/tickers/what-is-new';
import { localDayIso } from '@/lib/local-day';
import type { LiveFiling } from '@/lib/sec/filings-live';

/**
 * The deal and funding rows under "What is new" (mockups/ticker-v3.html, frames 1f and 3d), from the kind of filing
 * alone: SEC's own list says which form it is and, for an 8-K, which items it covers. Pure.
 *
 * - A row says what was filed and the day, and opens the filing. The list holds no amount, no other company's name and
 *   no word on whether something was bought or sold, so no row gives one.
 * - The words claim no more than the form does. An agreement can be a loan or a supply deal, so it is not called a
 *   takeover. A registration allows a sale that may never come, and a debt item can be a guarantee, so the small line
 *   says "Funding", not the drawing's "Money raised".
 * - A 6-K, which companies outside the US file, has no items, so it can make no row.
 */
export type KeptFiling = Pick<LiveFiling, 'form' | 'filed' | 'covers' | 'url'>;

export interface KeptFilingList {
  readAt: string;
  filings: readonly KeptFiling[];
}

type Said = { kind: 'deal' | 'funding'; title: string; label: string };

/** What a filing says, or null when it says nothing of either. One row a filing: a finished deal leads, then the money. */
function said({ form, covers }: KeptFiling): Said | null {
  if (form === 'S-1' || form === 'S-3') return { kind: 'funding', title: 'Filed to register securities for sale', label: 'Funding' };
  if (form !== '8-K') return null;
  // "Current report: material agreement, new debt", as filingCovers words it.
  const items = new Set((covers.split(': ')[1] ?? '').split(', '));
  if (items.has('acquisition or sale completed')) return { kind: 'deal', title: 'Completed an acquisition or sale', label: 'Deal' };
  if (items.has('new debt')) return { kind: 'funding', title: 'Took on a debt or similar obligation', label: 'Funding' };
  if (items.has('item 3.02')) return { kind: 'funding', title: 'Issued shares or rights to shares privately', label: 'Funding' };
  if (items.has('material agreement')) return { kind: 'deal', title: 'Signed a major agreement', label: 'Agreement' };
  return null;
}

export function filedItems(kept: KeptFilingList | null): NewItem[] {
  return (kept?.filings ?? []).flatMap((filing) => {
    const words = said(filing);
    return words ? [{
      id: `${words.kind}:${filing.filed}:${filing.url}`,
      kind: words.kind,
      title: words.title,
      meta: `${words.label} · filed ${dayWords(filing.filed)}`,
      href: filing.url,
      day: filing.filed,
      // A filing day with no time, as for results: a row and no dot.
      dated: { kind: 'published' as const, day: filing.filed },
    }] : [];
  });
}

/**
 * Said when the list was read and holds neither. Null when it was not read, which is not "none", and for a company that
 * files the forms used outside the US, since those do not say what they cover.
 */
export function noneFiled(kept: KeptFilingList | null): string | null {
  if (!kept || filedItems(kept).length > 0 || kept.filings.some(({ form }) => form === '6-K' || form === '20-F')) return null;
  return `No deal or funding found in the SEC filings Lyra reads: last 30 days, read ${dayWords(localDayIso(new Date(kept.readAt)))}.`;
}
