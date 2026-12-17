'use client';

import { useEffect, useState } from 'react';

/**
 * One line across the top of the page while the device has no connection. Without it nothing said so:
 * a figure that never arrived just stayed blank (audit V5-064). It makes no claim about the figures
 * themselves beyond that they cannot be refreshed.
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const read = () => setOffline(navigator.onLine === false);
    read();
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => {
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);

  if (!offline) return null;
  // As system-states.html: the kit's amber notice, one sentence to a line, and Try again re-reads the page.
  // The strip still goes by itself when the connection returns.
  return (
    <div role="status" className="flex items-center gap-3 border-b border-accent-border bg-accent-tint px-4 py-2 text-sub text-ink-2 md:px-5">
      <p className="min-w-0 flex-1">
        <b className="block text-body font-semibold text-ink">You are offline.</b>{' '}
        <span className="block">Prices and scores on screen will not update until you are back.</span>
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex min-h-11 shrink-0 items-center rounded-control border border-line-strong bg-panel px-[16px] text-sub font-medium text-ink"
      >
        Try again
      </button>
    </div>
  );
}
