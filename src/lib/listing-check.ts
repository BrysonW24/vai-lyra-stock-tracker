/** Longer than the server's own wait for one price, so this ends only a check that is stuck. */
const LISTING_WAIT_MS = 12_000;

/** What the check found, with the price now when it gave one. `listed: null` means it could not be checked, or did not answer in time. */
export type Listing = { listed: true; price?: number } | { listed: false; why: string } | { listed: null };

type PriceLookup = (symbol: string, account?: boolean, signal?: AbortSignal) => Promise<Response>;

/**
 * Whether a name has a market listing, asked before it is saved to a list kept on this device: that
 * save checks only how the ticker is written. An account's own save checks the listing on the server.
 * A check with no answer after twelve seconds is told to stop and counts as not checked, so a form is
 * never left on "Adding..." and nothing is saved on a guess.
 */
export async function checkListing(lookup: PriceLookup, symbol: string): Promise<Listing> {
  const stop = new AbortController();
  const check = async (): Promise<Listing> => {
    const response = await lookup(symbol, false, stop.signal);
    if (!response.ok) throw new Error('lookup unavailable');
    const found = (await response.json()) as { valid?: boolean; error?: string; price?: number | null };
    if (found.valid) return { listed: true, ...(typeof found.price === 'number' && found.price > 0 ? { price: found.price } : {}) };
    return { listed: false, why: found.error || 'No market listing found for this ticker.' };
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      stop.abort();
      reject(new Error('lookup too slow'));
    }, LISTING_WAIT_MS);
  });
  try {
    return await Promise.race([check(), tooSlow]);
  } catch {
    return { listed: null };
  } finally {
    clearTimeout(timer);
  }
}
