'use client';

import { useEffect } from 'react';

/**
 * Opens the row that holds a linked section. The glossary sits inside a row that opens (learn-home.html),
 * and the walkthrough's "Open the glossary" links to #glossary: a closed row would hide the place the link
 * names, so when the address carries that name the row opens and the section is brought into view.
 */
export function OpenOnHash({ id }: { id: string }) {
  useEffect(() => {
    const open = () => {
      if (window.location.hash !== `#${id}`) return;
      const target = document.getElementById(id);
      const row = target?.closest('details');
      if (row && !row.open) row.open = true;
      target?.scrollIntoView?.({ block: 'start' });
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, [id]);
  return null;
}
