/** Ask for one ticker's price: in the body, with no cookie, so nothing says who holds it. */
export function requestTickerLookup(symbol: string): Promise<Response> {
  return fetch('/api/ticker-lookup', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol }),
  });
}
