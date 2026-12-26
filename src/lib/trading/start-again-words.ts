/**
 * The words for an account below nought and for starting again, as drawn in practice-account-orders-v3-b.html (S6 to S9
 * and S11). In one place, so the page, the two-tap sheet and the server say the same thing. Each sentence is its own line.
 */
import { dayLabel } from '@/lib/local-day';
import { moneyNamed } from '@/lib/money-named';
import type { StillOpen, TradeStopped } from './start-again';

/** "Had" is not true while shares are still held: they are worth something too, and only the cash is gone. */
const lostMore = (stillHolds: boolean) => (stillHolds ? 'You lost more than the cash you had.' : 'You lost more than you had.');

export const NO_NEW_TRADES = 'No new practice trades';
const FIRST = 'Start again first.';

/** S6, on the practice account. */
export const belowWords = (stillHolds: boolean) => ({
  lost: [lostMore(stillHolds), 'With real money you would owe this.'],
  stopped: { title: NO_NEW_TRADES, lines: [FIRST, 'This loss stays on the page.'] },
});

/** S6's picture, for someone who cannot see it. */
export const belowPictureWords = (startedWith: number, cash: number, currency: string) =>
  [`Started with ${moneyNamed(startedWith, currency)}.`, cash < 0 ? `Now ${moneyNamed(-cash, currency)} below nought.` : `Now ${moneyNamed(cash, currency)}.`].join(' ');

/** S9, on a share's own page. */
export const sheetStoppedWords = (stillHolds: boolean) => ({ title: NO_NEW_TRADES, lines: [lostMore(stillHolds), FIRST] });

/** What the server answers when it refuses. */
export const TRADE_STOPPED: Record<TradeStopped, string> = {
  below_nought: 'Nothing was placed because your practice account is below nought, so start again first.',
  standing_unread: 'Nothing was placed because Lyra could not read your practice account, so try again.',
};

/** S7's "Still open": what is closed first, or "Nothing". */
export function stillOpenWords(open: ReadonlyArray<Pick<StillOpen, 'symbol' | 'kind' | 'shares'>>, waitingOrders: number): string {
  const names = open.map(({ symbol, kind, shares }) => (kind === 'short' ? `${symbol} short, ${shares}` : `${shares} ${symbol}`));
  const orders = waitingOrders > 0 ? [`${waitingOrders} waiting ${waitingOrders === 1 ? 'order' : 'orders'}`] : [];
  return [...names, ...orders].join(' · ') || 'Nothing';
}

/** S7. */
export const START_AGAIN = {
  title: 'Start again?',
  startsWith: { name: 'You start with', second: 'Pretend money' },
  stillOpen: { name: 'Still open', second: 'Closed first, at the last close' },
  lastAccount: { name: 'Last account', second: 'Kept to look back on' },
  button: 'Start again with pretend money',
  notNow: 'Not now',
} as const;

/**
 * S11, when it did not start again. "Nothing was changed" only when that is known: something may have been closed before
 * it stopped, and then the reader has to look first.
 */
export const startAgainFailed = (changed: 'nothing' | 'unsure') =>
  changed === 'nothing' ? ['Lyra could not start again just now.', 'Nothing was changed.'] : ['Lyra cannot tell if you started again.', 'Check your practice account before you try again.'];

/** S8's row for an old account. `endedOn` is the day the next one opened, as a calendar day where the reader is. */
export const lastAccountWords = (endedOn: string, lastFigure: number, currency: string) =>
  ({ name: 'Last account', second: `Ended ${dayLabel(endedOn)}`, value: moneyNamed(lastFigure, currency), under: 'Kept' });
