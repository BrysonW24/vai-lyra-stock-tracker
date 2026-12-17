'use client';

import { useEffect, useState } from 'react';
import { Notice } from '@/components/ScreenKit';

/** How long the loading screen may stay up before it offers a reload. */
export const LOADING_PATIENCE_MS = 8000;

/** Sits inside the loading screen: if the page never arrives, say so and offer a reload instead of spinning for ever. */
export function LoadingWatchdog() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), LOADING_PATIENCE_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (!slow) return null;
  // As system-states.html: the two sentences as a blue notice, and Reload as the one button, full width.
  return (
    <div className="grid gap-[12px]">
      <Notice headline="Taking longer than usual." lines={['Lyra may have just been updated.']} />
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-control bg-[image:var(--lyra-brand-gradient)] px-[16px] text-body font-semibold text-[color:var(--lyra-on-brand)] transition hover:brightness-105"
      >
        Reload
      </button>
    </div>
  );
}
