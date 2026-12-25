import type { CompanyRow } from '@/lib/ai/small-company-rows';
import { dayLabel } from '@/lib/local-day';
import { scoredAtWords } from '@/lib/score-words';

/** The answer's words beside its rows: without the risk lines those rows say in full, and nothing else changed. */
export function wordsBesideRows(content: string, companies: readonly Pick<CompanyRow, 'line'>[] | undefined): string {
  const said = new Set((companies ?? []).flatMap(({ line }) => (line ? [line] : [])));
  return said.size ? content.split('\n').filter((line) => !said.has(line)).join('\n').trimEnd() : content;
}

/**
 * Which close the scores under an answer are from: once under the rows when they share it, on each row when they do not.
 * It is the score's own day, never a price's.
 */
export function scoreDays(days: readonly (string | null | undefined)[]): { line?: string; each?: (day: string | null | undefined) => string } {
  if (!days.length) return {};
  const known = (day: string | null | undefined) => (scoredAtWords(day) ? day! : null);
  const all = new Set(days.map(known));
  if (all.size > 1) return { each: (day) => (known(day) ? dayLabel(day!) : 'Day not known') };
  const day = known(days[0]);
  if (day) return { line: `Scored at the ${dayLabel(day)} close.` };
  return { line: days.length === 1 ? 'The day this score is from is not known.' : 'The day these scores are from is not known.' };
}
