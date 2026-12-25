'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/ScreenKitForms';
import { Plus } from 'lucide-react';
import { ICON, SourceLine } from '@/components/ScreenKit';
import { scoreCadenceShort } from '@/lib/format';
import { howItWorks } from '@/lib/how-it-works-links';
import { lastCloseWords } from '@/lib/price-as-of';
import { SCORE_BANDS_LINES } from '@/lib/score-bands';

/** Where the add form is, and its first box. */
const ADD_FORM = 'watch-rule';

/**
 * The page heading: one word, and one "+ Add" beside it (v3 review, money screens, 4). The names open the page
 * and the add form sits under them, so Add goes to the form and puts the reader in its Ticker box.
 */
export function WatchlistHeading({ sample = false }: { sample?: boolean }) {
  const toForm = () => {
    // After the jump the link itself makes: the box is typed in without a second press.
    window.requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`#${ADD_FORM} input[name="symbol"]`)?.focus({ preventScroll: true }));
  };
  return (
    <div className="flex items-center justify-between gap-[12px]">
      <div className="min-w-0">
        <PageHeader title="Watchlist" sample={sample} />
      </div>
      <a
        href={`#${ADD_FORM}`}
        onClick={toForm}
        aria-label="Add a name"
        data-watch-add
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-[4px] rounded-control px-[12px] text-sub font-semibold text-blue-info hover:underline"
      >
        <Plus aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
        Add
      </a>
    </div>
  );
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
  // While More is open the score bands are added; where the prices are from, and their day, stays.
  if (formMore) return { lines: [...(closeDay ? [`${lastCloseWords(closeDay, from)}.`] : from ? [`Prices from ${from}.`] : []), ...SCORE_BANDS_LINES], href: howItWorks('score') };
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
