/**
 * What every kit link hands next/link. A ticker page waits for the tap: loading it ahead sends the
 * ticker in a web address before anyone chooses it, and the name may be one the reader holds or watches
 * (ticker-link-prefetch.test.ts). Any other page keeps next/link's own default, and `prefetch` says otherwise.
 */
export const loadsAhead = (href: string, prefetch?: boolean) => prefetch ?? (href.startsWith('/tickers/') ? false : undefined);
