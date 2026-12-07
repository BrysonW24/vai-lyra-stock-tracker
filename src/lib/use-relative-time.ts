'use client';

import { useSyncExternalStore } from 'react';
import { relativeTime } from '@/lib/format';

const never = () => () => {};

/**
 * `relativeTime` for a client component the server also renders. The server and the browser read the
 * clock at different moments, so "40 seconds ago" and "41 seconds ago" broke hydration. Both first
 * render the same placeholder; the wording follows once the browser has taken over.
 */
export function useRelativeTime(): (isoDate: string | null) => string {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  return (isoDate) => (inBrowser || !isoDate ? relativeTime(isoDate) : '…');
}
