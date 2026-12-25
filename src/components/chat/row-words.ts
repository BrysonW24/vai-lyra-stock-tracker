import type { CompanyRow } from '@/lib/ai/small-company-rows';
import { dayLabel } from '@/lib/local-day';
import { scoredAtWords } from '@/lib/score-words';

/** The answer's words beside its rows: without the risk lines those rows say in full, and nothing else changed. */
export function wordsBesideRows(content: string, companies: readonly Pick<CompanyRow, 'line'>[] | undefined): string {
  const said = new Set((companies ?? []).flatMap(({ line }) => (line ? [line] : [])));
  return said.size ? content.split('\n').filter((line) => !said.has(line)).join('\n').trimEnd() : content;
}

/** One score's source and day: "Lyra's scan, at the Wed 23 Dec close". */
export const scoreFrom = (day: string | null | undefined): string => (scoredAtWords(day) ? `Lyra's scan, at the ${dayLabel(day!)} close` : "Lyra's scan, day not known");

/**
 * Whose scores the rows under an answer are, and which close they are from: once under the rows when they share it, on
 * each row when they do not. It is the score's own day, never a price's.
 */
export function scoreDays(days: readonly (string | null | undefined)[]): { line?: string; each?: (day: string | null | undefined) => string } {
  if (!days.length) return {};
  const known = (day: string | null | undefined) => (scoredAtWords(day) ? day! : null);
  const all = new Set(days.map(known));
  if (all.size > 1) return { line: "Scores from Lyra's scan, each at its own day's close.", each: (day) => (known(day) ? dayLabel(day!) : 'Day not known') };
  return { line: `${days.length === 1 ? 'Score' : 'Scores'} from ${scoreFrom(known(days[0]))}.` };
}

/** Where the prices on the company rows are from: once when they share it, by name when they do not. */
export function priceLines(companies: readonly Pick<CompanyRow, 'symbol' | 'price'>[] = []): string[] {
  const priced = companies.flatMap(({ symbol, price }) => (price?.from ? [{ symbol, from: price.from }] : []));
  if (new Set(priced.map(({ from }) => from)).size > 1) return priced.map(({ symbol, from }) => `${symbol} price from ${from}.`);
  return priced.length ? [`${priced.length === 1 ? 'Price' : 'Prices'} from ${priced[0]!.from}.`] : [];
}
