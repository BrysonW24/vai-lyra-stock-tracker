'use client';

import Link from 'next/link';
import { BriefingAge, BriefingBody, BriefingNotRunning, useBookSymbols } from '@/components/briefing/BriefingView';
import { briefingDayLabel, type Briefing } from '@/lib/briefing';
import type { BriefingBook } from '@/lib/updates/book';

/**
 * The newest evening briefing as the Updates page shows it, under the market read: the same body the
 * briefing page renders, ordered by the same book. With none, or only an old one, it says the
 * briefing is not running.
 */
export function LatestBriefing({ briefing, book }: { briefing: Briefing | undefined; book: BriefingBook }) {
  const symbols = useBookSymbols(book);
  const instead = 'Instead, this page has the market read and how markets stand.';
  if (!briefing) return <BriefingNotRunning instead={instead} />;
  return (
    <section className="space-y-2">
      <BriefingNotRunning lastDate={briefing.date} instead={instead} />
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">
          Evening briefing - {briefingDayLabel(briefing.date)}
          <BriefingAge date={briefing.date} />
        </h2>
        <Link href="/briefing" className="text-xs text-accent underline-offset-2 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center [@media(pointer:coarse)]:inline-flex [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:items-center">
          Earlier briefings
        </Link>
      </header>
      <BriefingBody briefing={briefing} symbols={symbols} />
    </section>
  );
}
