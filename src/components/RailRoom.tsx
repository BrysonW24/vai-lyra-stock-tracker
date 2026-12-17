'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { parseShortNav, parseViewMode, SHORT_NAV_COOKIE, VIEW_MODE_COOKIE } from '@/lib/view-mode';

const read = (name: string): string | undefined => document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))?.[1];

/** The shell draws its 72px left rail from 1280 up everywhere but the daily view (simple, not short): AppShell's rule. */
export function railShown(view: string | undefined, shortNav: string | undefined): boolean {
  const simple = parseViewMode(view) === 'simple';
  return !(simple && !parseShortNav(shortNav));
}

const noop = () => () => {};

/**
 * For a frame drawn before the shell (a loading screen): leaves the rail's room where the page will have it, so
 * nothing jumps sideways when the page arrives. The view cookies change only on a reload, so nothing is watched.
 * On the server, and on the first paint after it, the default view (no rail) is assumed.
 */
export function RailRoom({ children, className = '', testId }: { children: ReactNode; className?: string; testId?: string }) {
  const rail = useSyncExternalStore(noop, () => railShown(read(VIEW_MODE_COOKIE), read(SHORT_NAV_COOKIE)), () => false);
  return (
    <div data-testid={testId} data-rail={rail ? 'yes' : 'no'} className={`group/rail ${className} ${rail ? 'xl:pl-[72px]' : ''}`}>
      {children}
    </div>
  );
}
