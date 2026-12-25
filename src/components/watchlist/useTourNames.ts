'use client';

import { useEffect, useState } from 'react';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { rememberTour, TOUR_NAMES_COOKIE, type TourShown } from '@/lib/looking-around';

/** Whose names a visitor is shown: their own once one is kept on this device, the sample's until then. */
export function useTourNames(start: TourShown): TourShown {
  const [shown, setShown] = useState<TourShown>(start);
  useEffect(() => {
    const read = () => {
      const next = loadLocalWatchlist().length > 0 ? 'mine' : 'sample';
      setShown(next);
      rememberTour(TOUR_NAMES_COOKIE, next);
    };
    read();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, read);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, read);
  }, []);
  return shown;
}
