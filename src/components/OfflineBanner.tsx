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
  return (
    <p role="status" className="border-b border-accent-border bg-accent-tint px-3 py-2 text-center text-sm text-ink md:px-5">
      You are offline. Prices and scores on screen will not update until you are back online.
    </p>
  );
}
