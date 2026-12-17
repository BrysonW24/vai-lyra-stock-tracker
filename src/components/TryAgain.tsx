'use client';

import { Action } from '@/components/ScreenKit';

/** The kit's full-width Try again under a failed read: reloads the page, so nothing stale is kept. */
export function TryAgain() {
  return (
    <Action quiet wide onClick={() => window.location.reload()}>
      Try again
    </Action>
  );
}
