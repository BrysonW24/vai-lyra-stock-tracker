'use client';

import { Suspense, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Keeps Back and Forward working after a plain # link (Skip to content, a page's contents, the Telegram guide).
 *
 * The browser makes that history entry itself, with no state, and Next.js ignores Back to an entry with no state:
 * the address changes and the old page stays up. So the moment such an entry appears it is handed to Next.js,
 * through the `replaceState` it supports for this. The entry, its # and the keyboard's place are left as they are.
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
    window.addEventListener('popstate', adopt);
    return () => window.removeEventListener('popstate', adopt);
  }, []);
  return null;
}
