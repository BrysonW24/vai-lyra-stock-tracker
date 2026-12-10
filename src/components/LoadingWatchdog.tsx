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
  return (
    <div role="status" className="mt-2 text-center">
      <p className="text-sm text-ink-3">Taking longer than usual. Lyra may have just been updated.</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-3 min-h-[44px] rounded-cell border border-accent-border bg-accent-tint px-4 py-2 text-sm text-accent transition hover:brightness-110"
      >
        Reload
      </button>
    </div>
  );
}
