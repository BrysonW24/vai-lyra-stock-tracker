/**
 * What Ask is given for "What changed since its last results?", the question on a stock's page: the same dated rows
 * its What is new card shows, split at the day the results were filed. Only dates decide what is later.
 */
import { sourceText, type ResearchLine } from '@/lib/ai/company-research';
import type { NewItem } from '@/components/tickers/what-is-new';

export const asksSinceResults = (question: string): boolean => /\bsince\b[^.?!]{0,60}\b(?:results|earnings)\b/i.test(question);

const TITLE = 'Since its last results';
const spoken = (item: NewItem) => `${item.title}${item.value ? `, ${item.value}${item.valueNote ? ` ${item.valueNote}` : ''}` : ''} (${item.meta.replaceAll(' · ', ', ')}).`;

/** `items` is undefined when the read did not come back, which is not the same as nothing held. */
export function sinceResultsLine(items: readonly NewItem[] | undefined): ResearchLine {
  if (!items) return { title: TITLE, detail: 'These records did not load just now, so what came after is not known.' };
  const results = items.find((item) => item.kind === 'results');
  if (!results) return { title: TITLE, detail: 'Lyra holds no recent dated results for this company, so it cannot say what came after them.' };
  const later = items.filter((item) => item.kind !== 'results' && item.day > results.day).flatMap((item) => sourceText(spoken(item), 220) ?? []);
  return {
    title: TITLE,
    detail: spoken(results),
    more: later.length ? later : ['No insider purchase or US government contract dated after them was found in what Lyra read.'],
    url: results.href,
  };
}
