/** The answer for a retired name. Its letters may now be another company, so there is no price. */
export const NOT_COVERED = 'Lyra no longer covers this name.';

/** Ask for one ticker's price: in the body, with no cookie, so nothing says who holds it. */
export function requestTickerLookup(symbol: string): Promise<Response> {
  return fetch('/api/ticker-lookup', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol }),
  });
}
