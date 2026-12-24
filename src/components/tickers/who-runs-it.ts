import type { CompanyFacts } from '@/lib/ingestion/company-facts';
import type { SplitPart } from '@/components/ScreenKitCharts';
import { dayWords, usdShort } from './what-is-new';

/**
 * The words and the strip under "Who runs it" and "Who is buying and selling" (mockups/ticker-v3.html, 1b and 3b).
 * An insider is named by role only. Every day and month is when the trade was FILED, so the words say "filed".
 */
type Insiders = NonNullable<CompanyFacts['insiders']>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WHO = { officer: 'An officer', director: 'A director', 'large owner': 'A large owner' } as const;
/** The kit's first two series colours, never green and red, so a sale does not read as bad news. */
export const BOUGHT = 0;
export const SOLD = 1;

const monthName = (month: string) => MONTHS[Number(month.slice(5)) - 1] ?? month;

/** "Jan to Dec 2026", or "Feb 2026 to Jan 2027" across two years. */
export function spanWords(from: string, to: string): string {
  const [first, last] = [from.slice(0, 4), to.slice(0, 4)];
  return `${monthName(from)}${first === last ? '' : ` ${first}`} to ${monthName(to)} ${last}`;
}

function monthsBetween(from: string, to: string): string[] {
  const at = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
  return Array.from({ length: Math.max(0, at(to) - at(from) + 1) }, (_, step) => {
    const month = at(from) + step;
    return `${Math.floor(month / 12)}-${String((month % 12) + 1).padStart(2, '0')}`;
  });
}

/** One equal part a month: bought, sold, hollow for neither, and half of each for a month with both. */
export function monthStrip({ from, to, months }: Insiders): { parts: SplitPart[]; label: string } {
  const by = new Map(months.map((month) => [month.month, month]));
  const said: string[] = [];
  const parts = monthsBetween(from, to).flatMap((month): SplitPart[] => {
    const { bought = 0, sold = 0 } = by.get(month) ?? {};
    if (bought <= 0 && sold <= 0) return [{ name: month, share: 1, tone: 'off' }];
    const both = bought > 0 && sold > 0;
    said.push(`${both ? 'bought and sold' : bought > 0 ? 'bought' : 'sold'} in ${monthName(month)}`);
    return [
      ...(bought > 0 ? [{ name: `${month} bought`, share: both ? 0.5 : 1, tone: BOUGHT } as const] : []),
      ...(sold > 0 ? [{ name: `${month} sold`, share: both ? 0.5 : 1, tone: SOLD } as const] : []),
    ];
  });
  return { parts, label: `Filed ${spanWords(from, to)}: ${said.join(', ') || 'no trades'}` };
}

export interface TradeRow {
  id: string;
  title: string;
  meta: string;
  value?: string;
  valueNote?: string;
  href: string;
}

/** "An officer bought", "A director sold on a plan": the newest purchase and sale for each role, newest first. */
export function tradeRows({ latest }: Insiders): TradeRow[] {
  return latest.map(({ role, side, filed, usd, shares, onPlan, sourceUrl }) => {
    const value = usdShort(usd);
    const count = Math.round(shares);
    return {
      id: `${role}:${side}`,
      title: `${WHO[role]} ${side}${onPlan ? ' on a plan' : ''}`,
      meta: `Filed ${dayWords(filed)} · SEC`,
      ...(value ? { value } : {}),
      ...(value && count > 0 ? { valueNote: `${count.toLocaleString('en-US')} ${count === 1 ? 'share' : 'shares'}` } : {}),
      href: sourceUrl,
    };
  });
}

/** "MH" for Marcus Hale: what stands in for a photo there is no free licence for. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((word) => /^\p{L}/u.test(word));
  return [words[0], words.length > 1 ? words[words.length - 1] : undefined].map((word) => (word ? Array.from(word)[0]!.toUpperCase() : '')).join('');
}

/** The photo at the size Wikimedia keeps ready that covers 56px on the sharpest phone. */
export const photoSrc = (file: string) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replaceAll(' ', '_'))}?width=250`;

/** The person's own page when Wikidata has it, else a search for the name. Lyra never reads LinkedIn. */
export function linkedIn(runs: NonNullable<CompanyFacts['runs']>, companyName: string): { label: string; href: string } {
  if (runs.linkedinUrl) return { label: 'LinkedIn', href: runs.linkedinUrl };
  return { label: 'Find on LinkedIn', href: `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: `${runs.name} ${companyName}` })}` };
}
