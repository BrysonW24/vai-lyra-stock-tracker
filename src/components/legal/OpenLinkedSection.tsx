'use client';

import { useEffect } from 'react';

/** The fold a `#` names, when it names one: "#your-rights" is the fold with that id. */
function foldNamedBy(hash: string): HTMLDetailsElement | null {
  let id = '';
  try {
    id = decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return null;
  }
  const found = id ? document.getElementById(id) : null;
  return found instanceof HTMLDetailsElement ? found : null;
}

/**
 * Opens the folded section a link points at (legal-page-v3.html: "A link from elsewhere to a section opens that
 * section"): as the page arrives with a `#`, when Back or Forward lands on one, and when a link on the page itself is
 * pressed. It only ever opens: a section the reader opened stays open.
 */
export function OpenLinkedSection() {
  useEffect(() => {
    const open = (hash: string) => {
      const fold = foldNamedBy(hash);
      if (fold) fold.open = true;
    };
    const fromAddress = () => open(window.location.hash);
    const fromPress = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href*="#"]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.pathname !== window.location.pathname) return;
      open(link.hash);
    };
    fromAddress();
    window.addEventListener('hashchange', fromAddress);
    window.addEventListener('popstate', fromAddress);
    document.addEventListener('click', fromPress);
    return () => {
      window.removeEventListener('hashchange', fromAddress);
      window.removeEventListener('popstate', fromAddress);
      document.removeEventListener('click', fromPress);
    };
  }, []);
  return null;
}
