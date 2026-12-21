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

/**
 * Why a name cannot be saved to a list kept on this device: it has no listing, or the check did not
 * answer. Null when it is listed. An account's own save checks this on the server.
 */
export async function listingProblem(symbol: string): Promise<string | null> {
  try {
    const response = await requestTickerLookup(symbol);
    if (!response.ok) throw new Error('lookup unavailable');
    const lookup = (await response.json()) as { valid?: boolean; error?: string };
    return lookup.valid ? null : lookup.error || 'No market listing found for this ticker.';
  } catch {
    return 'Could not check this ticker right now. Try again before saving.';
  }
}
