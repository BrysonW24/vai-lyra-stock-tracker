import { dayWords, type NewItem } from '@/components/tickers/what-is-new';
import { localDayIso } from '@/lib/local-day';
import type { LiveFiling } from '@/lib/sec/filings-live';

/**
 * The deal and funding rows under "What is new" (mockups/ticker-v3.html, frames 1f and 3d), from the kind of filing
 * alone: SEC's own list says which form it is and, for an 8-K, which items it covers. Pure.
 *
 * - A row says what was filed and the day, and opens the filing. The list holds no amount, no other company's name and
 *   no word on whether something was bought or sold, so no row gives one.
 * - The words follow the kind of filing, "Filed about a deal", and never say bought, sold or raised. An agreement can be
 *   a loan or a supply deal, so it is not called a deal. The drawing's "Money raised" is not said: a registration can be
 *   for holders selling their own shares, and shares can be issued to pay for a company.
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
  if (form === 'S-1' || form === 'S-3') return { kind: 'funding', title: 'Filed to register securities for sale', label: 'Registration' };
  if (form !== '8-K') return null;
  // "Current report: material agreement, new debt", as filingCovers words it.
  const items = new Set((covers.split(': ')[1] ?? '').split(', '));
  if (items.has('acquisition or sale completed')) return { kind: 'deal', title: 'Filed about a deal', label: 'Deal' };
  if (items.has('new debt')) return { kind: 'funding', title: 'Filed about new debt', label: 'Funding' };
  if (items.has('item 3.02')) return { kind: 'funding', title: 'Filed about issuing shares', label: 'Shares' };
  if (items.has('material agreement')) return { kind: 'deal', title: 'Filed about a major agreement', label: 'Agreement' };
  return null;
}

export function filedItems(kept: KeptFilingList | null): NewItem[] {
  return (kept?.filings ?? []).flatMap((filing) => {
    const words = said(filing);
    return words ? [{
      id: `${words.kind}:${filing.filed}:${filing.url}`,
      kind: words.kind,
      title: words.title,
      // The title says it was filed, so the day is the day of the filing.
      meta: `${words.label} · ${dayWords(filing.filed)}`,
      href: filing.url,
      day: filing.filed,
      // A filing day with no time, as for results: a row and no dot.
      dated: { kind: 'published' as const, day: filing.filed },
    }] : [];
  });
}

/** The company's reports back three years, as the longer filing index keeps them. */
type Reports = readonly { form: string; filed: string }[];

/**
 * The lines under the rows: how far back they go, or why there are none. Null says nothing.
 *
 * - "None" is said only when the list was read and the company's newest yearly or quarterly report is a US one (`reports`), since
 *   a company can move from one set of forms to the other. It names
 *   the gap too: a sale of shares or bonds is often filed on a form Lyra does not list (S-3ASR, 424B).
 * - A company that files the forms used outside the US has a list that does not say what they are about, and one Lyra
 *   does not scan has no list: each is said as what it is, never as none.
 */
export function filedNote(kept: KeptFilingList | null, reports: Reports | null, scanned: boolean): string[] | null {
  if (!scanned) return ["Lyra does not read this company's filings for deals or funding."];
  if (!kept) return null;
  if (filedItems(kept).length > 0) return ['Deals and funding: SEC filings in the last 30 days.'];
  const newest = (reports ?? []).filter(({ form }) => /^(10-K|10-Q|20-F)/.test(form)).reduce<Reports[number] | null>((last, one) => (last && last.filed >= one.filed ? last : one), null);
  if (kept.filings.some(({ form }) => form === '6-K' || form === '20-F') || newest?.form.startsWith('20-F')) return ["This company's SEC filings do not say if they are about a deal or funding."];
  if (!newest) return null;
  return [
    `No deal or funding filing of the kinds Lyra lists in the last 30 days, read ${dayWords(localDayIso(new Date(kept.readAt)))}.`,
    'Some share and bond sales are filed on forms not listed here.',
  ];
}
