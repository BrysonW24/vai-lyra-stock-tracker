import { DEFAULT_WATCHLIST_ALERT_PCTS } from '@/lib/onboarding';

/** Saved move sizes, excluding the steps already past when migration 113 widened the list. */
export function watchMoveSteps(row: { movement_alert_pcts?: number[] | null; move_steps_already_past?: number[] | null }): number[] {
  const saved = row.movement_alert_pcts ?? DEFAULT_WATCHLIST_ALERT_PCTS;
  return saved.filter((step) => Number.isInteger(step) && step !== 0 && !row.move_steps_already_past?.includes(step));
}

/**
 * Watch-rule persistence helpers (server-side).
 *
 * A watch rule with target_signal_score = 0 reads 'triggered' on EVERY hourly scan (signal_score >= 0
 * is always true - see workers/stock_scanner/watchlist_engine.py), so a user who typed only a ticker +
 * note got a false green 'buy-zone hit' they never configured. Treat an omitted / blank / 0 score as
 * "no explicit threshold" and fall back to a sane floor so a bare rule fires only on a genuine strong
 * setup. An explicit value in 1-100 is always honoured. (2026-07-27 audit V4 P1 fix.)
 *
 * Kept out of the route module because Next.js route files may not export non-handler symbols.
 */
export const DEFAULT_TARGET_SIGNAL_SCORE = 60;

/** "Approaching" is one rule on Solo and on an account: the price is above the level the reader set and within this many percent of it. Mirrors APPROACHING_WITHIN_PCT in workers/stock_scanner/watchlist_engine.py. */
export const APPROACHING_WITHIN_PCT = 5;
export const APPROACHING_RULE = `Price above the level you set and within ${APPROACHING_WITHIN_PCT}% of it.`;

/** A score threshold or an unchecked split cannot be near a price level. */
export function nearPriceLevel(row: { targetBuyZone?: number | null; currentPrice?: number | null; distanceToTarget?: number | null; levelUnchecked?: boolean }): boolean {
  return row.targetBuyZone != null && row.targetBuyZone > 0 &&
    row.currentPrice != null && Number.isFinite(row.currentPrice) && row.currentPrice > 0 && !row.levelUnchecked &&
    row.distanceToTarget != null && Number.isFinite(row.distanceToTarget) &&
    row.distanceToTarget > 0 && row.distanceToTarget <= APPROACHING_WITHIN_PCT;
}

export function resolveTargetSignalScore(raw: unknown): { value: number } | { error: string } {
  const hasExplicit = raw !== undefined && raw !== null && String(raw).trim() !== '';
  const explicit = hasExplicit ? parseFloat(String(raw)) : NaN;
  if (hasExplicit && (isNaN(explicit) || explicit < 0 || explicit > 100)) {
    return { error: 'targetSignalScore must be between 0 and 100' };
  }
  // 0 or blank -> the floor (a bare rule must not auto-trigger); an explicit 1-100 wins.
  return { value: hasExplicit && explicit > 0 ? explicit : DEFAULT_TARGET_SIGNAL_SCORE };
}
