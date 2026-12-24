/**
 * Whether the scanner sends a watched name's moves and score rules. It does not: ENABLE_WATCHLIST_ALERTS is
 * off, and hourly-stock-scanner.yml does not pass it on. Turning it on messages people, so it waits for the
 * founder. Until then every control for these says so. Whoever turns it on makes this true in the same change.
 * Price levels and strong setups go out another way and are sent.
 */
export const WATCHLIST_ALERTS_SENT: boolean = false;
