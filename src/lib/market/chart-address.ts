/**
 * The one address the price source's charts are read from. A name with no letter or number in it is not one
 * the source lists, so it is refused here, whoever asks: every read takes the refusal as no answer.
 */
export function chartAddress(symbol: string, query: string): string {
  if (!/[A-Z0-9]/i.test(symbol)) throw new Error('not a name the price source lists');
  return `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`;
}
