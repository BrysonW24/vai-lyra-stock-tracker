'use client';

import { Action } from '@/components/ScreenKit';

/** The kit's Try again for a failed read, full width unless `small`: reloads the page, so the read is asked again. */
export function TryAgain({ small = false }: { small?: boolean }) {
  return (
    <Action quiet wide={!small} onClick={() => window.location.reload()}>
      Try again
    </Action>
  );
}
