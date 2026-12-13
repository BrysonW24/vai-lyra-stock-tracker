/** Pure policy for the first-run tour, kept separate from the JSX for unit tests. */
export const TOUR_SEEN_KEY = 'lyra.tourSeen';

/** Revisiting setup is an intentional return trip, not a first Home visit. */
export function markProductTourSeen(): void {
  try {
    window.localStorage.setItem(TOUR_SEEN_KEY, 'true');
  } catch {
    /* Storage can be unavailable; setup still opens. */
  }
}

export function shouldAutoOpenProductTour(seen: boolean): boolean {
  // Once for every new visitor, whether or not they finished setup; Skip and Finish both mark it seen.
  return !seen;
}
