'use client';

import Link from 'next/link';
import { BriefingAge, BriefingBody, useBookSymbols } from '@/components/briefing/BriefingView';
import { briefingDayLabel, type Briefing } from '@/lib/briefing';
import type { BriefingBook } from '@/lib/updates/book';

/**
 * The newest evening briefing as the Updates page shows it, under the market read: the same body the
 * briefing page renders, ordered by the same book. With no briefing there is nothing here - the
 * briefing page is where "none yet" is said.
 */
export function LatestBriefing({ briefing, book }: { briefing: Briefing | undefined; book: BriefingBook }) {
  const symbols = useBookSymbols(book);
  if (!briefing) return null;
  return (
    <section className="space-y-2">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">
          Evening briefing - {briefingDayLabel(briefing.date)}
          <BriefingAge date={briefing.date} />
        </h2>
        <Link href="/briefing" className="text-xs text-accent underline-offset-2 hover:underline">
          Earlier briefings
        </Link>
      </header>
      <BriefingBody briefing={briefing} symbols={symbols} />
    </section>
  );
}
