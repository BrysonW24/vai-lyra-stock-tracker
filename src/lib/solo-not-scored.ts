import { UNIVERSE_TICKERS } from '@/lib/universe';

/** What Solo says about a name outside Lyra's scan (row 332): the long form on lists, the short form where it is added. */
export const SOLO_NOT_SCORED_NOTE =
  "Names outside Lyra's scan are priced but not scored on Solo. With an account, Lyra scores names you add within about 30 minutes (the scan runs twice an hour), when it can read their price history.";
export const SOLO_NOT_SCORED_SHORT = 'Not scored on Solo.';

/** One answer to "is this name outside Lyra's scan?": the add form and every list read it here. */
export function outsideScan(symbol: string): boolean {
  const upper = symbol.toUpperCase().trim();
  return !UNIVERSE_TICKERS.some((t) => t.symbol === upper);
}
