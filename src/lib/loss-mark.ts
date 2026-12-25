/**
 * The loss mark: how far below what was paid a holding falls before Lyra flags it. One mark and one way to work the
 * percentage, for every list that flags a loss (next-best-actions, portfolio-actions, today), so no two disagree.
 */
import type { NbaProfile } from '@/lib/next-best-actions';
import type { PortfolioHolding } from '@/types/scanner';

/** The mark for the reader's own risk setting, in percent. With none set it is Balanced's. */
export function lossMark(riskComfort?: string | null): number {
  const risk = (riskComfort ?? '').toLowerCase();
  if (risk.includes('conservative') || risk.includes('low')) return -5;
  return risk.includes('aggressive') || risk.includes('high') || risk.includes('experimental') ? -12 : -8;
}

/** Whose mark it is, after the figure: "from your own risk setting", or Lyra's when none is set. */
export const lossMarkFrom = (riskComfort?: string | null): string => (riskComfort ? 'from your own risk setting' : "by Lyra's default");

/** What a loss is read from: the gain and the value it is part of. */
export type LossPosition = Pick<PortfolioHolding, 'marketValue' | 'unrealisedPnl' | 'splitCheck' | 'splitUnclear'>;

/**
 * The gain over what was paid, in percent, and whether it is at or past the mark. Null when the cost, the price or a
 * share split is not read: an unread split can look like a large loss.
 */
export function lossRead(position: LossPosition, riskComfort?: string | null): { mark: number; pct: number; past: boolean } | null {
  const cost = position.marketValue - position.unrealisedPnl;
  if (position.splitCheck || position.splitUnclear || !(cost > 0)) return null;
  const mark = lossMark(riskComfort);
  const pct = (position.unrealisedPnl / cost) * 100;
  return { mark, pct, past: pct <= mark };
}

/** The profile with the account's own risk setting, null for none set. Left out, the profile keeps the one it came with. */
export const withRisk = (profile: NbaProfile | null, riskComfort?: string | null): NbaProfile | null =>
  riskComfort === undefined ? profile : { ...profile, riskComfort: riskComfort ?? undefined };
