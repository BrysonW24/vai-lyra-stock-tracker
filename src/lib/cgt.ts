/**
 * CGT holding-period status - pure date math over the user's own records.
 *
 * Capital gains tax counts 12 months of ownership. Until 30 June 2027 that is the date the 50% discount
 * can apply from. From 1 July 2027 the discount is replaced by cost base indexation for gain made from that
 * day (see CGT_CHANGE_DAY and cgtRuleLines below), and 12 months still counts for that. This module states
 * WHERE a holding sits relative to the date and nothing more: whether a discount would apply to a gain is
 * tax advice territory the app never enters (the paired cgt_anniversary notification carries the wording).
 * The badge is factual either way - held duration is true for gains and losses alike.
 *
 * Mirrors workers/stock_scanner/cgt_radar.py: the anniversary is the same calendar date a year
 * on (a 29 Feb purchase uses 28 Feb), "held 12 months" shows from the DAY AFTER it, and the
 * approach window is 30 days. This is a guide, not tax advice.
 */

/** Kept for the worker's wording and tests: a year is 365 days on average; the real threshold is calendar-based (see anniversaryOf). */
export const CGT_HOLDING_DAYS = 365;
export const CGT_APPROACH_WINDOW_DAYS = 30;

/**
 * The day the rule changes. Treasury Laws Amendment (Tax Reform No. 1) Act 2026 (assent 26 June 2026): for
 * Australian resident individuals, trusts and partnerships, gain made on or after this day gets cost base
 * indexation in place of the 50% discount. Gain made before it keeps the discount, also when the sale is later.
 */
export const CGT_CHANGE_DAY = '2027-07-01';

/** Where the rule was read, and that Lyra is not the one to ask. Shown wherever the rule is stated, a sentence to a line. */
export const CGT_SOURCE_LINES: [string, string, string] = [
  'Source: Australian Taxation Office, "Capital gains tax reform", updated 18 Dec 2026.',
  'For Australian residents.',
  'Lyra is not a tax adviser.',
];
/** The same in one piece, for a hover title, which has no lines. */
export const CGT_SOURCE = CGT_SOURCE_LINES.join(' ');

/**
 * What 12 months means for shares bought on `purchaseIso`, in words that stay true on both sides of the
 * change: no line promises a discount on gain made after it. Mirrored by workers/stock_scanner/cgt_radar.py.
 */
export function cgtRuleLines(purchaseIso: string): [string, string] {
  if (purchaseIso.slice(0, 10) >= CGT_CHANGE_DAY) {
    return ['Shares bought from 1 July 2027 get no 50% capital gains tax discount.', 'After 12 months, their cost is adjusted for inflation instead.'];
  }
  return ['After 12 months, the 50% capital gains tax discount can apply to gain made before 1 July 2027.', 'Gain made from 1 July 2027 gets no discount: the cost is adjusted for inflation instead.'];
}

export interface CgtStatus {
  heldDays: number;
  /** Days until the 12-month anniversary; 0 is the anniversary itself, negative means it is past. */
  daysToAnniversary: number;
  state: 'eligible' | 'approaching' | 'building';
  /** Compact badge copy, e.g. "12mo+ held" | "CGT date in 23d" | "held 84d". */
  label: string;
}

/** The same calendar date one year on; a 29 Feb purchase has its anniversary on 28 Feb. */
export function anniversaryOf(purchaseIso: string): string {
  const [y, m, d] = purchaseIso.slice(0, 10).split('-').map(Number);
  const day = m === 2 && d === 29 ? 28 : d;
  return `${String(y + 1).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Null when the purchase date is missing or unparseable - never guessed. */
export function cgtStatusFor(purchaseDate: string | null | undefined, todayIso: string): CgtStatus | null {
  if (!purchaseDate) return null;
  const purchased = Date.parse(`${purchaseDate.slice(0, 10)}T00:00:00Z`);
  const today = Date.parse(`${todayIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(purchased) || !Number.isFinite(today) || purchased > today) return null;

  const heldDays = Math.floor((today - purchased) / 86_400_000);
  const daysToAnniversary = Math.round((Date.parse(`${anniversaryOf(purchaseDate)}T00:00:00Z`) - today) / 86_400_000);
  // Held 12 months from the day AFTER the anniversary, so the anniversary itself still counts down.
  if (daysToAnniversary < 0) {
    return { heldDays, daysToAnniversary, state: 'eligible', label: '12mo+ held' };
  }
  if (daysToAnniversary <= CGT_APPROACH_WINDOW_DAYS) {
    return { heldDays, daysToAnniversary, state: 'approaching', label: daysToAnniversary === 0 ? 'CGT date today' : `CGT date in ${daysToAnniversary}d` };
  }
  return { heldDays, daysToAnniversary, state: 'building', label: `held ${heldDays}d` };
}

/** Badge classes per state, following the StatusBadge border-bg-text convention. */
export function cgtBadgeClass(state: CgtStatus['state']): string {
  if (state === 'eligible') return 'border-positive/50 bg-positive-tint text-positive';
  if (state === 'approaching') return 'border-accent/50 bg-accent-tint text-accent';
  return 'border-line bg-panel-deep text-ink-3';
}
