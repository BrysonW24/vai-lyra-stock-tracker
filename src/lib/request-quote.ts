/** The answer for a retired name. Its letters may now be another company, so there is no price. */
export const NOT_COVERED = 'Lyra no longer covers this name.';

/** Ask for one ticker's price: in the body, with a session only for an explicit ASX symbol to check licensed feed access. */
export function requestTickerLookup(symbol: string, account = false): Promise<Response> {
  return fetch('/api/ticker-lookup', {
    method: 'POST',
    credentials: account && /^(ASX:)|\.(AX|ASX)$/i.test(symbol.trim()) ? 'same-origin' : 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol }),
  });
}
