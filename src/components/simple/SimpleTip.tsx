'use client';

import { useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { Action } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { FINANCE_FACTS, type FinanceFact } from '@/lib/finance-facts';
import { localDayIso } from '@/lib/local-day';

/** One tip a day, the same for everyone on the same day: the day number picks it, so the server and the browser agree. */
export function tipIndexFor(day: string, count: number): number {
  const n = Number(day.replaceAll('-', ''));
  return count > 0 && Number.isFinite(n) ? n % count : 0;
}

/** The tips that are one sentence. A longer one is never cut to fit: its second half is often what makes the first true. */
export const ONE_SENTENCE_TIPS: readonly FinanceFact[] = FINANCE_FACTS.filter((fact) => !/[.!?]\s/.test(fact.body.trim()));

/** The tip as one sentence, opening with what it is about when the sentence does not name it. */
export function tipLine(fact: Pick<FinanceFact, 'term' | 'body'>): string {
  return fact.body.toLowerCase().includes(fact.term.toLowerCase()) ? fact.body : `${fact.term}: ${fact.body}`;
}

/**
 * "Tip of the day" on Home (home-widgets-extras.html): one sentence from the built-in list, and a quiet "Next tip"
 * for another. The card opens nothing, so it has no arrow; the whole list,
 * with each tip's category and lesson, is on Practice trading's page.
 */
export function SimpleTip() {
  const [step, setStep] = useState(0);
  if (ONE_SENTENCE_TIPS.length === 0) return null;
  const start = tipIndexFor(localDayIso(new Date()), ONE_SENTENCE_TIPS.length);
  const fact = ONE_SENTENCE_TIPS[(start + step) % ONE_SENTENCE_TIPS.length]!;
  return (
    <SimpleSection title="Tip of the day" icon={Lightbulb} group="learn">
      <p data-tip className="text-body leading-snug text-ink">{tipLine(fact)}</p>
      <div className="mt-2 pb-1">
        <Action quiet onClick={() => setStep((n) => n + 1)}>Next tip</Action>
      </div>
    </SimpleSection>
  );
}
