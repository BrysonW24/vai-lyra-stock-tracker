/**
 * One written form for a ticker. The stored symbol is Yahoo's: NVDA, BRK-B, CBA.AX. People type
 * "ASX:CBA", "cba.asx" or "$NVDA"; all of those are folded here before anything is looked up or
 * saved. A bare "CBA" is resolved to "CBA.AX" by the quote lookup, not guessed here.
 */
export function normaliseSymbol(raw: string): string {
  const symbol = String(raw ?? '')
    .toUpperCase()
    .trim()
    .replace(/^\$/, '')
    .replace(/\s+/g, '');
  const prefixed = /^ASX:(.+)$/.exec(symbol);
  if (prefixed) return `${prefixed[1].replace(/\.(AX|ASX)$/, '')}.AX`;
  return symbol.replace(/^(NASDAQ|NYSE):/, '').replace(/\.ASX$/, '.AX');
}

/** The currency a holding is priced in: the quote's word first, else the listing suffix. */
export function currencyForSymbol(symbol: string, quoted?: string | null): string {
  if (quoted && /^[A-Z]{3}$/.test(quoted)) return quoted;
  return symbol.toUpperCase().endsWith('.AX') ? 'AUD' : 'USD';
}
