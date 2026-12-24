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

/**
 * The numbers a watch rule is saved with. Only a plain decimal is read: digits, with an optional
 * decimal part. "12abc", "1e3", "1,200" and a list are refused, never read as far as they make sense
 * (parseFloat reads "12abc" as 12, and a rule would then watch a level nobody typed).
 */
const PLAIN = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;

export type WatchNumber = { value: number } | { error: string };
export type WatchPrice = { value: number | null } | { error: string };

export interface WatchRange {
  /** The number must be greater than this. */
  above?: number;
  /** The number must be at least this. */
  min?: number;
  /** The number must be at most this. */
  max?: number;
}

const blank = (raw: unknown) => typeof raw === 'string' && raw.trim() === '';

/** What was sent, short enough to print back. */
const shown = (raw: unknown) => {
  const text = typeof raw === 'string' ? raw.trim() : Array.isArray(raw) ? 'a list' : String(raw);
  return text.length > 20 ? `${text.slice(0, 20)}...` : text;
};

/** One number of a watch rule, or a sentence saying which field is wrong and why. */
export function watchNumber(raw: unknown, name: string, range: WatchRange = {}): WatchNumber {
  if (raw === undefined || raw === null || blank(raw)) return { error: `${name} is empty, so type a number such as 12.50.` };
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' && PLAIN.test(raw.trim()) ? Number(raw.trim()) : Number.NaN;
  if (!Number.isFinite(value)) return { error: `${name} must be a plain number such as 12.50, not "${shown(raw)}".` };
  if (range.above !== undefined && !(value > range.above)) return { error: `${name} must be above ${range.above}.` };
  const { min, max } = range;
  if (min !== undefined && max !== undefined && (value < min || value > max)) return { error: `${name} must be from ${min} to ${max}.` };
  if (min !== undefined && value < min) return { error: `${name} cannot be below ${min}.` };
  if (max !== undefined && value > max) return { error: `${name} cannot be above ${max}.` };
  return { value };
}

/** A price that may be left out: nothing sent, or an empty box, means no price. Anything else must be a plain number above 0. */
export function watchPrice(raw: unknown, name: string): WatchPrice {
  if (raw === undefined || raw === null || blank(raw)) return { value: null };
  return watchNumber(raw, name, { above: 0 });
}
