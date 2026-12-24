'use client';

import { Suspense, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Keeps Back and Forward working after a plain # link (Skip to content, a page's contents, the Telegram guide).
 *
 * The browser makes that history entry itself, with no state, and Next.js ignores Back to an entry with no state:
 * the address changes and the old page stays up. So when such a link is pressed, the entry is made first through
 * the `pushState` Next.js supports, which marks it as its own at once. The browser then finds the address already
 * there, adds no second entry, and jumps and moves the keyboard as it always does.
 * An entry the browser still made alone (a press before the app had started) is handed over when it appears.
 * One listener in the root layout covers every page and every # link.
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

function Listener() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const shown = useRef({ pathname, search });
  useEffect(() => {
    shown.current = { pathname, search };
  }, [pathname, search]);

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
