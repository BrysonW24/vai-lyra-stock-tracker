/** Words for practice trades made before they paid the currency cost. Kept apart from the sums, so a page can use them. */
import type { BeforeCurrencyCost } from './paper-money';

export const beforeCurrencyCostWords = (before: BeforeCurrencyCost) =>
  before === 'all'
    ? 'This result has no currency cost, because you bought before Lyra counted it.'
    : 'Some of these shares were bought before Lyra counted currency cost, so their part of this result has none.';

export const closedBeforeCurrencyCostWords = (before: number, closed: number) =>
  before >= closed
    ? `${closed === 1 ? 'This result has' : 'These results have'} no currency cost, because you bought before Lyra counted it.`
    : `${before} of these ${closed} trades had shares bought before Lyra counted currency cost, so those shares have none.`;
