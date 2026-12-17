'use client';

import { useEffect, useState } from 'react';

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
  // As system-states.html: one line each, and the kit's one button.
  return (
    <div role="status" className="mt-2 grid justify-items-center gap-3 text-center">
      <p className="text-sub text-ink-2">
        <b className="block text-body font-semibold text-ink">Taking longer than usual.</b>{' '}
        <span className="block">Lyra may have just been updated.</span>
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex min-h-11 items-center justify-center rounded-control bg-[image:var(--lyra-brand-gradient)] px-[16px] text-body font-semibold text-[color:var(--lyra-on-brand)] transition hover:brightness-105"
      >
        Reload
      </button>
    </div>
  );
}
