'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** A full replace of the address, used on load. */
export const replaceLocation = (href: string) => window.location.replace(href);

/**
 * The glossary has its own page (learn-glossary.html). An older link to /education#glossary, kept in
 * messages and bookmarks, goes there instead of landing on Guides with nothing named. On load the
 * address is replaced outright, which lands whatever the router is still doing; a hash that changes
 * later goes through the router.
 */
export function OpenOnHash({ id, href, replaceOnLoad = replaceLocation }: { id: string; href: string; replaceOnLoad?: (href: string) => void }) {
  const router = useRouter();
  useEffect(() => {
    const named = () => window.location.hash === `#${id}`;
    if (named()) {
      replaceOnLoad(href);
      return;
    }
    const follow = () => {
      if (named()) router.replace(href);
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [id, href, router, replaceOnLoad]);
  return null;
}
