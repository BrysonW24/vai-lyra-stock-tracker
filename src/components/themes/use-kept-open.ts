import { useCallback, useLayoutEffect, useState } from 'react';

const KEY = 'themeOpened';

/** The company that is open under its row, and whether every company is listed. */
export interface Opened {
  company: string | null;
  all: boolean;
}
const CLOSED: Opened = { company: null, all: false };

function keptIn(state: unknown): Opened | null {
  const kept = (state as Record<string, unknown> | null)?.[KEY] as Partial<Opened> | undefined;
  if (!kept || typeof kept !== 'object') return null;
  return { company: typeof kept.company === 'string' ? kept.company : null, all: kept.all === true };
}

/**
 * What is open on a theme, kept with the page's own place in the browser's history, so Back from the stock page or
 * the supply chain returns to the company you were reading. Opening one adds no step of its own: Back still leaves
 * the theme. A link to the theme starts with everything closed.
 */
export function useKeptOpen(): [Opened, (change: Partial<Opened>) => void] {
  const [opened, setOpened] = useState<Opened>(CLOSED);
  // Before the page is painted, so it is its full height when the browser puts the reader back where they were.
  useLayoutEffect(() => {
    const kept = keptIn(window.history.state);
    if (kept) setOpened(kept);
  }, []);
  const change = useCallback((part: Partial<Opened>) => {
    const next = { ...opened, ...part };
    setOpened(next);
    // Next keeps its own values in the same place, so they are carried along.
    window.history.replaceState({ ...(window.history.state as Record<string, unknown> | null), [KEY]: next }, '', window.location.href);
  }, [opened]);
  return [opened, change];
}
