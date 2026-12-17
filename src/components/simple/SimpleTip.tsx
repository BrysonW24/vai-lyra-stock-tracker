'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Lightbulb } from 'lucide-react';
import { Action } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { CATEGORY_LABEL } from '@/components/Insight';
import { FINANCE_FACTS } from '@/lib/finance-facts';
import { localDayIso } from '@/lib/local-day';

/** One tip a day, the same for everyone on the same day: the day number picks it, so the server and the browser agree. */
export function tipIndexFor(day: string, count: number): number {
  const n = Number(day.replaceAll('-', ''));
  return count > 0 && Number.isFinite(n) ? n % count : 0;
}

/**
 * "Tip of the day" on Home (home-widgets-extras.html): one finance fact from the built-in list, and a quiet
 * "Next tip" for another. The card opens nothing, so it has no arrow; a tip with a lesson behind it links there.
 */
export function SimpleTip() {
  const [step, setStep] = useState(0);
  if (FINANCE_FACTS.length === 0) return null;
  const start = tipIndexFor(localDayIso(new Date()), FINANCE_FACTS.length);
  const fact = FINANCE_FACTS[(start + step) % FINANCE_FACTS.length]!;
  return (
    <SimpleSection title="Tip of the day" icon={Lightbulb} group="learn" sub={CATEGORY_LABEL[fact.category]}>
      <p className="text-body font-semibold text-ink">{fact.term}</p>
      <p className="mt-1 text-body leading-snug text-ink-2">{fact.body}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3 pb-1">
        <Action quiet onClick={() => setStep((n) => n + 1)}>Next tip</Action>
        {fact.educationId && (
          <Link href={`/education?module=${fact.educationId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-info underline-offset-2 hover:underline">
            Learn more
          </Link>
        )}
      </div>
    </SimpleSection>
  );
}
