'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/ScreenKitForms';
import { SourceLine } from '@/components/ScreenKit';
import { scoreCadenceShort } from '@/lib/format';
import { howItWorks } from '@/lib/how-it-works-links';
import { lastCloseWords } from '@/lib/price-as-of';
import { SCORE_BANDS_LINES } from '@/lib/score-bands';

/** The page heading: one word. What the list is shows in the list itself. */
export function WatchlistHeading({ sample = false }: { sample?: boolean }) {
  return <PageHeader title="Watchlist" sample={sample} />;
}

/** The add form says whether its More is open, so the line under the list can name the score bands. */
export const WATCH_FORM_MORE_EVENT = 'lyra:watch-form-more';

/** Whether the add form's More is open, as the form last said. */
export function useWatchFormMore(): boolean {
  const [formMore, setFormMore] = useState(false);
  useEffect(() => {
    // The list can appear after the form's More was opened (Solo reads its list first): start from the toggle.
    setFormMore(document.querySelector('[aria-controls="watch-rule-more"]')?.getAttribute('aria-expanded') === 'true');
    const read = (event: Event) => setFormMore(Boolean((event as CustomEvent<{ open?: boolean }>).detail?.open));
    window.addEventListener(WATCH_FORM_MORE_EVENT, read);
    return () => window.removeEventListener(WATCH_FORM_MORE_EVENT, read);
  }, []);
  return formMore;
}

/** What the line under the list says, and which part of How it works explains it. */
export function watchlistSource({ closeDay, from, formMore, soloMode, news }: { /** "News not counted for BHP.AX", where the list has such a name. */ news?: string | null; closeDay: string | null; /** Where the prices came from. Left out when none is shown. */ from?: string; formMore: boolean; soloMode: boolean }): { lines: readonly string[]; href: string } {
  if (formMore) return { lines: SCORE_BANDS_LINES, href: howItWorks('score') };
  const counted = news ? [`${news}.`] : [];
  if (closeDay) return { lines: [...counted, `${lastCloseWords(closeDay, from)}.`], href: howItWorks('watchlistPortfolio') };
  return { lines: [...counted, ...(from ? [`Prices from ${from}.`] : []), `${scoreCadenceShort(soloMode)}.`], href: howItWorks('pipeline') };
}

/**
 * The one line under the list, as the render draws it: the close every price is from when they
 * share one, the score bands while the add form's More is open, otherwise how often scores update.
 * How the score is built, how often it updates and where Solo keeps the list are on How it works.
 */
export function WatchlistSource({ closeDay, from, soloMode, news }: { closeDay: string | null; from?: string; soloMode: boolean; news?: string | null }) {
  const formMore = useWatchFormMore();
  const { lines, href } = watchlistSource({ closeDay, from, formMore, soloMode, news });
  return (
    <div className="px-1" data-watchlist-source>
      {/* One sentence to a line; the link follows the last. */}
      {lines.slice(0, -1).map((line) => <p key={line} className="text-xs leading-relaxed text-ink-3">{line}</p>)}
      <SourceLine words={lines[lines.length - 1]} href={href} />
    </div>
  );
}
