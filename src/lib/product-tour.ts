/** Pure policy for the first-run tour, kept separate from the JSX for unit tests. */
export function shouldAutoOpenProductTour(seen: boolean): boolean {
  // Once for every new visitor, whether or not they finished setup; Skip and Finish both mark it seen.
  return !seen;
}
