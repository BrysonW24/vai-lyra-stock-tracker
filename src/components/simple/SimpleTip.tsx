'use client';

import { ExternalLink, Lightbulb } from 'lucide-react';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { SOURCED_FACTS, type SourcedFact } from '@/lib/finance-facts';
import { localDayIso } from '@/lib/local-day';
import { splitSentences } from '@/lib/sentences';

const DAY_MS = 86_400_000;

/**
 * The day's place in the list, the same for everyone on the same day: one step a day, so a full turn of the list
 * repeats nothing.
 */
export function tipIndexFor(day: string, count: number): number {
  const at = Date.parse(`${day}T00:00:00Z`);
  return count > 0 && Number.isFinite(at) ? Math.floor(at / DAY_MS) % count : 0;
}

/** The day's fact, or null when the list is empty. */
export function tipFor(day: string, facts: readonly SourcedFact[] = SOURCED_FACTS): SourcedFact | null {
  return facts[tipIndexFor(day, facts.length)] ?? null;
}

// A link on its own line: 44px to a finger and at phone width, the size of its words to a mouse.
const SOURCE_LINK =
  'inline-flex min-h-7 items-center gap-1 text-blue-info underline underline-offset-2 hover:text-ink max-md:min-h-11 max-md:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11';

/**
 * "Tip of the day" on Home (home-widgets-extras.html): one fact a day from the built-in list, whole, with the page
 * it was checked against as a link. Only a fact that has such a page is ever shown, and there is no "next": one a
 * day. A fact of two sentences keeps both, each on its own line; none is cut to fit.
 */
export function SimpleTip() {
  const fact = tipFor(localDayIso(new Date()));
  if (!fact) return null;
  return (
    <SimpleSection title="Tip of the day" icon={Lightbulb} group="learn">
      <div data-tip className="space-y-1 text-body leading-snug text-ink">
        {splitSentences(fact.body).map((sentence) => (
          <p key={sentence}>{sentence}</p>
        ))}
      </div>
      <p className="flex flex-wrap items-center gap-x-1 text-sub text-ink-3">
        <span>Source:</span>
        <a href={fact.url} target="_blank" rel="noopener noreferrer" className={SOURCE_LINK}>
          {fact.source}
          <ExternalLink size={12} aria-hidden />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </p>
    </SimpleSection>
  );
}
