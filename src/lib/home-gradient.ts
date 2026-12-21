import type { SetupStatus } from '@/lib/setup-status';

/**
 * Home draws one gradient button (revision 3, home.html). Which part of Home holds it:
 * - `setup`: a new account's first day, where the open setup row ends in "Add what you own" and
 *   Connect Telegram turns quiet beside it (the First day frame);
 * - `telegram`: otherwise, Connect Telegram while it is offered;
 * - null: neither, so a widget the reader switched on keeps its own.
 * "About asking Lyra" and the goal widget turn quiet beside whichever holds it (Lyra-comms, 21 Dec).
 */
export type GradientHolder = 'setup' | 'telegram' | null;

/** A signed-in reader with nothing added yet: the setup row opens with its steps, as the First day frame draws it. */
export function isFirstDay(status: Pick<SetupStatus, 'signedIn' | 'hasPortfolio' | 'hasWatchlist'>): boolean {
  return status.signedIn && !status.hasPortfolio && !status.hasWatchlist;
}

export function homeGradientHolder(status: Pick<SetupStatus, 'signedIn' | 'hasPortfolio' | 'hasWatchlist'>, connectOffered: boolean): GradientHolder {
  if (isFirstDay(status)) return 'setup';
  return connectOffered ? 'telegram' : null;
}

/**
 * Whether a holder is on the reader's Home. The setup row sits above the widgets and is always
 * drawn on a first day; a widget holds the gradient only while the reader has it on.
 */
export function gradientTaken(holder: GradientHolder | undefined, shown: readonly string[]): boolean {
  if (!holder) return false;
  return holder === 'setup' || shown.includes(holder);
}
