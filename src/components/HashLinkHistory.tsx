'use client';

import { Suspense, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { holdInView } from '@/components/hold-in-view';

/**
 * Keeps Back and Forward working after a plain # link (Skip to content, a page's contents, the Telegram guide).
 *
 * The browser makes that history entry itself, with no state, and Next.js ignores Back to an entry with no state:
 * the address changes and the old page stays up. So when such a link is pressed, the entry is made first through
 * the `pushState` Next.js supports, which marks it as its own at once. The browser then finds the address already
 * there, adds no second entry, and jumps and moves the keyboard as it always does.
 * An entry the browser still made alone (a press before the app had started) is handed over when it appears.
 * One listener in the root layout covers every page and every # link.
 *
 * It also brings the reader of a copied # link to its section, when the browser could not: see `landOnSection`.
 */
export function HashLinkHistory() {
  // The search is read in the browser only, so the pages built ahead of time stay that way.
  return (
    <Suspense fallback={null}>
      <Listener />
    </Suspense>
  );
}

/** The address a press is about to jump to within this page, or null for any other press, which is left alone. */
export function jumpWithinPage(event: MouseEvent, here: string): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!(link instanceof HTMLAnchorElement) || link.hasAttribute('download') || (link.target && link.target !== '_self')) return null;
  const [page, hash] = link.href.split('#');
  // Already at that #: the browser adds no entry for it, so neither does this.
  return hash !== undefined && page === here.split('#')[0] && link.href !== here ? link.href : null;
}

/** Hands the browser's own entry to Next.js. `shown` is the page Next.js has on screen. */
export function adoptEntry(shown: { pathname: string; search: string }, { history, location }: Pick<Window, 'history' | 'location'>): void {
  if (history.state !== null) return;
  const samePage = location.pathname === shown.pathname && new URLSearchParams(location.search).toString() === shown.search;
  if (samePage) history.replaceState(null, '', location.href);
  // An entry for another page that Next.js never made (left before the app had started): only a load shows it.
  else location.reload();
}

/** The reader's own moves. After any of them the page is theirs, and is not moved for them. */
const READER_MOVES = ['scroll', 'wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Brings the reader of a copied # link to its section when the browser could not. Returns the way to stop.
 *
 * The browser looks for the section while the page loads, and stops when loading ends. A page that arrives behind
 * the loading screen keeps its text hidden until React shows it, at the earliest 0.3 seconds after first paint.
 * On a fast load that is after the browser has stopped looking, and the reader is left at the top of the page.
 * So when the section is drawn, and nobody has moved the page yet, it is scrolled to as the browser would have.
 * One marked `data-holds-place` also stays there while what is above it is still arriving. The mark is only for a
 * section below late cards or prices: a hold does not hear a dragged scroll bar or a screen reader's own scrolling.
 * Only for an address that was opened: after Reload, Back or Forward the browser puts the reader where they were.
 */
export function landOnSection({ document, location, performance }: Pick<Window, 'document' | 'location' | 'performance'>): () => void {
  const view = document.defaultView;
  const [opened] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  let id = '';
  try {
    id = decodeURIComponent(location.hash.slice(1));
  } catch {
    // An address no section can have.
  }
  if (!view || !id || (opened && opened.type !== 'navigate')) return () => {};

  let release = () => {};
  const watcher = new view.MutationObserver(() => land());
  const stop = () => {
    watcher.disconnect();
    for (const move of READER_MOVES) view.removeEventListener(move, stop);
  };
  /** Scrolls to the section once it is drawn. A section with no box yet is still hidden, and is waited for. */
  const land = () => {
    if (view.scrollY > 0) return stop();
    const section = document.getElementById(id);
    if (!section || section.getClientRects().length === 0) return;
    stop();
    if (section.hasAttribute('data-holds-place')) release = holdInView(section);
    else section.scrollIntoView();
  };
  watcher.observe(document.body, { childList: true, subtree: true });
  for (const move of READER_MOVES) view.addEventListener(move, stop, { passive: true });
  land();
  return () => {
    stop();
    release();
  };
}

function Listener() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const shown = useRef({ pathname, search });
  useEffect(() => {
    shown.current = { pathname, search };
  }, [pathname, search]);

  // Once, for the address the page was opened at. A # link pressed later is the browser's, and it finds its section.
  useEffect(() => landOnSection(window), []);

  useEffect(() => {
    // The browser says popstate for a # link too, before anything else hears of it.
    const adopt = () => adoptEntry(shown.current, window);
    // On the window, so every handler on the page has had its say first.
    const press = (event: MouseEvent) => {
      const from = window.location.href;
      const to = jumpWithinPage(event, from);
      // Next.js copies its mark from the entry the reader is on: with none there, the entry is adopted instead.
      if (to === null || window.history.state === null) return;
      window.history.pushState(null, '', to);
      // The browser now sees no change of address, so it does not announce one. Screens that open a part by its #
      // (the Telegram guide) wait for that, and get it where the browser gives it: after the jump.
      setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: from, newURL: to })));
    };
    window.addEventListener('popstate', adopt);
    window.addEventListener('click', press);
    return () => {
      window.removeEventListener('popstate', adopt);
      window.removeEventListener('click', press);
    };
  }, []);
  return null;
}
