import { useEffect, useState } from 'react';
import { CLOSE_TOUR_EVENT, OPEN_TOUR_EVENT } from '@/components/ProductTour';
import { TOUR_SEEN_KEY } from '@/lib/product-tour';

/** True while the quick tour is over Home, or about to open there for a new reader. A card under it waits. */
export function useTourOpen(wait = true): boolean {
  const [tourOpen, setTourOpen] = useState(false);
  useEffect(() => {
    if (!wait) return;
    const onTourOpen = () => setTourOpen(true);
    const onTourClose = () => setTourOpen(false);
    window.addEventListener(OPEN_TOUR_EVENT + ':shown', onTourOpen);
    window.addEventListener(CLOSE_TOUR_EVENT, onTourClose);
    try {
      setTourOpen(window.localStorage.getItem(TOUR_SEEN_KEY) !== 'true');
    } catch {
      setTourOpen(false);
    }
    return () => {
      window.removeEventListener(OPEN_TOUR_EVENT + ':shown', onTourOpen);
      window.removeEventListener(CLOSE_TOUR_EVENT, onTourClose);
    };
  }, [wait]);
  return tourOpen;
}
