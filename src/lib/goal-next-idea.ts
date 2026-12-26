import { formatNumber } from '@/lib/format';
import type { SignalHistory } from '@/lib/outcomes';

/**
 * Whether a pretend trade started from the goal card can be kept as started there. The table's list of places gained
 * 'goal_card' in migration 151, applied on live on 26 Dec 2026, so this is true and the card's button opens the
 * pretend trade in two taps. Were it false, the card would open the stock page instead: it never sends a place the
 * table would refuse, and never an untrue one.
 */
export const GOAL_CARD_TRADES_KEPT = true;

/**
 * "41 of 58 strong setups rose above costs in 20 trading days". It names what was counted, because it sits under one
 * name's own reasons and is not a count of those; "rose" is above the cost of trading (outcomes.ts). Only a real
 * count is put into words: anything else is no line at all.
 */
export function ideaCount(history: SignalHistory | undefined): string | null {
  if (!history || history.state !== 'counted' || history.measured < 1) return null;
  return `${formatNumber(history.rose, 0)} of ${formatNumber(history.measured, 0)} strong ${history.measured === 1 ? 'setup' : 'setups'} rose above costs in 20 trading days`;
}
