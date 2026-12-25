import type { RankAnswer, SizeRank } from '@/lib/ingestion/size-rank';
import { dayLabel } from '@/lib/local-day';
import { NO_FIGURE_WORDS } from '@/lib/sec/company-value';
import { usdShort } from './what-is-new';

/** The words and the bar on "Where it sits" (mockups/ticker-v3.html, frame 1c). Pure. */

/** Yahoo and the ticker list spell Nasdaq's tiers apart ("NasdaqGS"): a reader knows one Nasdaq. */
export function exchangeWords(exchange: string | null | undefined): string | null {
  const name = exchange?.trim();
  if (!name || name === 'Unknown') return null;
  return /^nasdaq/i.test(name) ? 'Nasdaq' : name;
}

/** "Largest", "2nd largest", "11th largest". */
export function placeWords(place: number): string {
  if (place === 1) return 'Largest';
  const ending = place % 100 >= 11 && place % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][place % 10] ?? 'th');
  return `${place}${ending} largest`;
}

/** SEC's name for the industry as it reads in a sentence: "Services-Prepackaged Software" is "prepackaged software". */
export function industryWords(industry: string): string {
  return industry.trim().replace(/^Services-/i, '').replace(/^(Retail|Wholesale)-/i, '$1 ').replace(/\.$/, '').toLowerCase();
}

/** "US$9.6bn", and "US$3.5tn" for the few that are worth more than a thousand billion. */
export const worthWords = (usd: number): string => (usd >= 999_500_000_000 ? `US$${(usd / 1e12).toFixed(1)}tn` : (usdShort(usd) ?? ''));

/** What follows the place in the sentence. */
export function ofWords({ of, withoutSize, industry, usd }: SizeRank): string {
  const those = withoutSize > 0 ? `of the ${of} companies whose size Lyra knows` : `of ${of} companies Lyra scans`;
  return `${those} in ${industryWords(industry)}, worth ${worthWords(usd)}`;
}

/** The days of the prices behind the sizes compared, or that one of them is not known. */
export function pricesWords(pricesOn: SizeRank['pricesOn']): string {
  if (!pricesOn) return 'The day of some of the prices compared is not known';
  const { from, to } = pricesOn;
  return from === to ? `Prices compared are from ${dayLabel(from)}` : `Prices compared are from ${dayLabel(from)} to ${dayLabel(to)}`;
}

/** Why there is no place, in a line, or null when there is nothing to say. */
export function noPlaceWords(answer: RankAnswer | 'unread'): string | null {
  if (answer === 'unread') return 'Its place by size did not load.';
  // The reason follows a colon, so it starts small, unless it starts with a name such as SEC.
  return answer && 'noSize' in answer ? `No place by size: ${NO_FIGURE_WORDS[answer.noSize].replace(/^[A-Z](?=[a-z ])/, (first) => first.toLowerCase())}.` : null;
}
