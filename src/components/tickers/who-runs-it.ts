import type { CompanyFacts } from '@/lib/ingestion/company-facts';
import type { SplitPart } from '@/components/ScreenKitCharts';
import { localDayIso, writtenDay } from '@/lib/local-day';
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

/** "Jan to 21 Dec 2026": the first month read, to the day in Sydney the filings were last read. */
export function readSpan({ from, readAt }: Insiders): string {
  const day = writtenDay(localDayIso(new Date(readAt)));
  return `${monthName(from)}${day.endsWith(from.slice(0, 4)) ? '' : ` ${from.slice(0, 4)}`} to ${day}`;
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
    const read = by.get(month);
    // A filing whose price is only in a footnote has no dollars, and is still a month with a trade.
    const bought = (read?.bought ?? 0) > 0 || (read?.boughtNoPrice ?? 0) > 0;
    const sold = (read?.sold ?? 0) > 0 || (read?.soldNoPrice ?? 0) > 0;
    if (!bought && !sold) return [{ name: month, share: 1, tone: 'off' }];
    const both = bought && sold;
    said.push(`${both ? 'bought and sold' : bought ? 'bought' : 'sold'} in ${monthName(month)}`);
    return [
      ...(bought ? [{ name: `${month} bought`, share: both ? 0.5 : 1, tone: BOUGHT } as const] : []),
      ...(sold ? [{ name: `${month} sold`, share: both ? 0.5 : 1, tone: SOLD } as const] : []),
    ];
  });
  return { parts, label: `Filed ${spanWords(from, to)}: ${said.join(', ') || 'none we could read'}` };
}

export interface TradeRow {
  id: string;
  title: string;
  meta: string;
  value?: string;
  valueNote?: string;
  href: string;
}

/** "12,000", or "129m" once the full figure would push the filing's day off a small phone. */
const sharesShort = (count: number) => (count >= 10_000_000 ? `${Math.round(count / 1_000_000)}m` : count.toLocaleString('en-US'));
const sharesWords = (count: number) => `${sharesShort(count)} ${count === 1 ? 'share' : 'shares'}`;

/** "An officer bought", "A director sold on a plan": the newest purchase and sale for each role, newest first.
 *  A price given only in a footnote is never guessed: the row says "No price", and `footnoteLines` says what an amount leaves out. */
export function tradeRows({ latest }: Insiders): TradeRow[] {
  return latest.map(({ role, side, filed, usd, shares, sharesNoPrice = 0, onPlan, sourceUrl }) => {
    const value = usdShort(usd) ?? (sharesNoPrice > 0 ? 'No price' : null);
    const count = Math.round(usd > 0 ? shares : sharesNoPrice);
    return {
      id: `${role}:${side}`,
      title: `${WHO[role]} ${side}${onPlan ? ' on a plan' : ''}`,
      meta: `Filed ${dayWords(filed)} · SEC`,
      ...(value ? { value } : {}),
      ...(value && count > 0 ? { valueNote: sharesWords(count) } : {}),
      href: sourceUrl,
    };
  });
}

/**
 * What "No price" means, then each amount that leaves shares out because their price is only in a footnote. A line is
 * said once: a fund and its director can each file the same trade.
 */
export function footnoteLines({ latest }: Insiders): string[] {
  const part = latest.filter((trade) => trade.usd > 0 && trade.sharesNoPrice);
  return [
    ...(latest.some((trade) => trade.usd <= 0 && trade.sharesNoPrice) ? ['No price means the filing gives it only in a footnote.'] : []),
    ...new Set(part.map((trade) => `${usdShort(trade.usd)} leaves out ${sharesWords(Math.round(trade.sharesNoPrice!))} with a price only in a footnote.`)),
  ];
}

/** "MH" for Marcus Hale: what stands in for a photo there is no free licence for. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((word) => /^\p{L}/u.test(word));
  return [words[0], words.length > 1 ? words[words.length - 1] : undefined].map((word) => (word ? Array.from(word)[0]!.toUpperCase() : '')).join('');
}

/** The photo, unless its licence asks for a link and there is none to give. Public domain and CC0 ask for nothing. */
export function photoToShow(photo: NonNullable<CompanyFacts['runs']>['photo']) {
  return photo && !(/^CC BY/i.test(photo.licence) && !photo.licenceUrl) ? photo : undefined;
}

/** The photo at the size Wikimedia keeps ready that covers 56px on the sharpest phone. */
export const photoSrc = (file: string) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replaceAll(' ', '_'))}?width=250`;

/** The person's own page when Wikidata has it, else a search for the name. Lyra never reads LinkedIn. */
export function linkedIn(runs: NonNullable<CompanyFacts['runs']>, companyName: string): { label: string; href: string } {
  if (runs.linkedinUrl) return { label: 'LinkedIn', href: runs.linkedinUrl };
  return { label: 'Find on LinkedIn', href: `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: `${runs.name} ${companyName}` })}` };
}
