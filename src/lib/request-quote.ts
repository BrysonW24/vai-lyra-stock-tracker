import { checkListing } from '@/lib/listing-check';

/** The answer for a retired name. Its letters may now be another company, so there is no price. */
export const NOT_COVERED = 'Lyra no longer covers this name.';

/**
 * Ask for one ticker's price: in the body, with a session only for an explicit ASX symbol to check licensed feed access.
 * A caller that will not wait for ever passes a signal to stop it.
 */
export function requestTickerLookup(symbol: string, account = false, signal?: AbortSignal): Promise<Response> {
  return fetch('/api/ticker-lookup', {
    method: 'POST',
    credentials: account && /^(ASX:)|\.(AX|ASX)$/i.test(symbol.trim()) ? 'same-origin' : 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol }),
    ...(signal ? { signal } : {}),
  });
}

/**
 * Why a name cannot be saved to a list kept on this device: it has no listing, or the check did not
 * answer in time. Null when it is listed. An account's own save checks this on the server.
 */
export async function listingProblem(symbol: string): Promise<string | null> {
  const listing = await checkListing(requestTickerLookup, symbol);
  if (listing.listed === null) return 'Could not check this ticker right now.';
  return listing.listed ? null : listing.why;
}
