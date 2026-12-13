/**
 * Where a reader can see the original of a figure Lyra read (row 525). Only addresses we know are real pages:
 * Yahoo Finance's quote and history pages for a symbol, which is where the prices Lyra reads come from.
 * The symbol is encoded, so an ASX code like BHP.AX or a class share like BRK-B opens the right page.
 */
export function yahooQuoteUrl(symbol: string): string {
  return `https://finance.yahoo.com/quote/${encodeURIComponent(symbol.trim().toUpperCase())}`;
}

export function yahooHistoryUrl(symbol: string): string {
  return `${yahooQuoteUrl(symbol)}/history`;
}
