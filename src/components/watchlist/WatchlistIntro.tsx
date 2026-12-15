'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/ScreenKitForms';
import { SourceLine } from '@/components/ScreenKit';
import { scoreCadenceShort } from '@/lib/format';
import { howItWorks } from '@/lib/how-it-works-links';
import { lastCloseWords } from '@/lib/price-as-of';
import { SCORE_BANDS_SENTENCE } from '@/lib/score-bands';

/** The page heading: one word. What the list is shows in the list itself. */
export function WatchlistHeading() {
  return <PageHeader title="Watchlist" />;
}

/** The add form says whether its More is open, so the line under the list can name the score bands. */
export const WATCH_FORM_MORE_EVENT = 'lyra:watch-form-more';

/** What the line under the list says, and which part of How it works explains it. */
export function watchlistSource({ closeDay, formMore, soloMode }: { closeDay: string | null; formMore: boolean; soloMode: boolean }): { source: string; href: string } {
  // The line joins its parts with a dot, so the bands sentence loses its full stop here.
  if (formMore) return { source: SCORE_BANDS_SENTENCE.replace(/\.$/, ''), href: howItWorks('score') };
  if (closeDay) return { source: lastCloseWords(closeDay), href: howItWorks('watchlistPortfolio') };
  return { source: scoreCadenceShort(soloMode), href: howItWorks('pipeline') };
}

/**
 * The one line under the list, as the render draws it: the close every price is from when they
 * share one, the score bands while the add form's More is open, otherwise how often scores update.
 * How the score is built, how often it updates and where Solo keeps the list are on How it works.
 */
export function WatchlistSource({ closeDay, soloMode }: { closeDay: string | null; soloMode: boolean }) {
  const [formMore, setFormMore] = useState(false);
  useEffect(() => {
    // The list can appear after the form's More was opened (Solo reads its list first): start from the toggle.
    setFormMore(document.querySelector('[aria-controls="watch-rule-more"]')?.getAttribute('aria-expanded') === 'true');
    const read = (event: Event) => setFormMore(Boolean((event as CustomEvent<{ open?: boolean }>).detail?.open));
    window.addEventListener(WATCH_FORM_MORE_EVENT, read);
    return () => window.removeEventListener(WATCH_FORM_MORE_EVENT, read);
  }, []);
  const { source, href } = watchlistSource({ closeDay, formMore, soloMode });
  return (
    <div className="px-1" data-watchlist-source>
      <SourceLine words={`${source}.`} href={href} />
    </div>
  );
}
