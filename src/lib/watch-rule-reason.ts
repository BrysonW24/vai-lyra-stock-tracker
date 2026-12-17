import { formatCurrency } from '@/lib/format';
import { currencyForSymbol } from '@/lib/symbols';
import type { WatchlistRow } from '@/types/scanner';
import { isKnown, NO_SCORE_YET } from '@/lib/score-words';

/**
 * The user's own rule, stated first: the price against their level, then the score against their
 * target. The engine's confirmation notes (volume, momentum) are context after this, never the lead -
 * a name that is above the buy price is not "not ready because volume is weak".
 */
export function watchRuleReason(item: WatchlistRow): string | null {
  if (item.levelUnchecked) return null;
  const currency = currencyForSymbol(item.symbol);
  const parts: string[] = [];
  if (item.targetBuyZone !== null && item.currentPrice > 0) {
    const gap = item.currentPrice - item.targetBuyZone;
    parts.push(
      gap > 0
        ? `Price ${formatCurrency(item.currentPrice, currency)} is ${formatCurrency(gap, currency)} above your ${formatCurrency(item.targetBuyZone, currency)}.`
        : `Price ${formatCurrency(item.currentPrice, currency)} is at or under your ${formatCurrency(item.targetBuyZone, currency)}.`,
    );
  }
  if (!isKnown(item.signalScore)) {
    parts.push(`${item.symbol} has ${NO_SCORE_YET}, so the score gate is not checked.`);
    return parts.join(' ');
  }
  const short = item.targetSignalScore - item.signalScore;
  parts.push(
    short > 0
      ? `Score ${item.signalScore} is ${short} short of your ${item.targetSignalScore}.`
      : `Score ${item.signalScore} meets your ${item.targetSignalScore}.`,
  );
  return parts.join(' ');
}
