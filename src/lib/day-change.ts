/**
 * The day's change for a watchlist row (row 587). A name the scan covers takes the change the scan stored from its
 * last two daily bars; a name it does not cover takes the change its live quote carries. With neither - one bar, or
 * no quote - there is no day change yet: null, never a made-up 0%.
 */
const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

export function dayChangeOf(scanned: boolean, scanChange: number | null | undefined, quoteChange: number | null | undefined): number | null {
  const picked = scanned ? scanChange : quoteChange;
  return finite(picked) ? picked : null;
}

export const NO_DAY_CHANGE = 'no day change yet';
