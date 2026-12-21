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

/** How long a reader waits on the card. A check can try three listings in a row, so this can end a slow one too. */
const LISTING_WAIT_MS = 12_000;

/**
 * Why a name cannot be saved to a list kept on this device: it has no listing, or the check did not
 * answer in time. Null when it is listed. An account's own save checks this on the server.
 */
export async function listingProblem(symbol: string): Promise<string | null> {
  const check = async () => {
    const response = await requestTickerLookup(symbol);
    if (!response.ok) throw new Error('lookup unavailable');
    const lookup = (await response.json()) as { valid?: boolean; error?: string };
    return lookup.valid ? null : lookup.error || 'No market listing found for this ticker.';
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('lookup too slow')), LISTING_WAIT_MS);
  });
  try {
    return await Promise.race([check(), tooSlow]);
  } catch {
    return 'Could not check this ticker right now.';
  } finally {
    clearTimeout(timer);
  }
}
