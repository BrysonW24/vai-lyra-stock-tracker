/**
 * How past setups like this one turned out, in words. Only real, labelled results are ever put into words here.
 *
 * This file used to hold a table of made-up win rates that stood in when the real history was short or could not be
 * read. It reached signed-in readers and Ask, so it is gone (Lyra-comms, 24 Dec 2026). When there is nothing to
 * count, the words say so; a read that failed says that, and is never shown as nought.
 *
 * Pure, so the browser and the server say the same thing. The read is src/lib/signal-history.ts.
 */
import { formatNumber } from './format';

export type SignalHistory =
  /** Past setups of the same status with a 20-day result, each stock once in a four-week stretch, and how many rose by more than the cost of trading. */
  | { state: 'counted'; measured: number; rose: number; median: number; mean: number; newest: string | null }
  /** Read in full, and no setup has a 20-day result yet. */
  | { state: 'none' }
  /** The read failed or was cut short. Nothing is known, which is not the same as none. */
  | { state: 'unread' }
  /** Solo: no database, so no past results are kept. */
  | { state: 'not_kept' }
  /** A status Lyra never measures: it is not a setup, so no result is coming. */
  | { state: 'not_counted' };

const count = (value: number) => formatNumber(value, 0);

/** In full, with no closing stop: "4 of 6 separate setups like this rose above costs after 20 trading days". Never a percentage. */
export function historyWords(history: SignalHistory): string {
  if (history.state === 'none') return 'No past setup like this has a 20-day result yet';
  if (history.state === 'unread') return 'Lyra could not read how past setups like this turned out';
  if (history.state === 'not_kept') return 'Solo keeps no past results';
  if (history.state === 'not_counted') return 'Lyra counts past results for setups only, and this is not one now';
  const { measured, rose } = history;
  if (measured === 1) return `The one past setup like this ${rose ? 'rose' : 'did not rise'} above costs after 20 trading days`;
  return `${count(rose)} of ${count(measured)} separate setups like this rose above costs after 20 trading days`;
}

/** The same in a row's few words: "4 of 6 rose". A name Lyra has not scored has no past setups to count. */
export function historyShort(history: SignalHistory | undefined): string {
  if (!history) return 'Not measured yet';
  if (history.state === 'none') return 'None yet';
  if (history.state === 'unread') return 'Could not be read';
  if (history.state === 'not_kept') return 'Not kept in Solo';
  if (history.state === 'not_counted') return 'Not a setup now';
  return `${count(history.rose)} of ${count(history.measured)} rose`;
}

/**
 * The measured-outcome sentence for the drawer. It names the median AND the average: a median
 * alone, worded "returned", is read as the typical result and can differ in sign from the mean.
 */
export function formatMeasuredOutcome(input: { count: number; median: number; mean: number; winRatePct: number; newestNote?: string; caveat?: string }): string {
  const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
  const plural = input.count !== 1 ? 's' : '';
  const count = formatNumber(input.count, 0);
  return `${count} separate setup${plural} like this: median 20-day return ${signed(input.median)}, average ${signed(input.mean)} (${input.winRatePct}% win rate).${input.newestNote ?? ''}${input.caveat ?? ''}`;
}
