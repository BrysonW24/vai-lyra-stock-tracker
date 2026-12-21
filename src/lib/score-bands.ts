/**
 * The two score lines, in one place and one wording. 60 is "worth watching"; 75 is "a strong setup".
 * Never say "alert" on a build that sends none (Solo): alerts are a separate, account-only fact.
 */
export const WATCH_SCORE = 60;
export const STRONG_SCORE = 75;

/** "60 or more is worth watching, 75 or more is a strong setup." - the same sentence on every screen. */
export const SCORE_BANDS_SENTENCE = `${WATCH_SCORE} or more is worth watching, ${STRONG_SCORE} or more is a strong setup.`;

/** The same two lines as their own sentences, for a place that gives each a line (watchlist.html, "Adding"). */
export const SCORE_BANDS_LINES = [`${WATCH_SCORE} or more is worth watching.`, `${STRONG_SCORE} or more is a strong setup.`] as const;

/** The band sentence, plus the account-only alert note when alerts really are sent. */
export function scoreBandsText(alertsSent: boolean): string {
  return alertsSent ? `${SCORE_BANDS_SENTENCE} Alerts go out at ${STRONG_SCORE} or more.` : SCORE_BANDS_SENTENCE;
}

/** Home's "Scores at a glance" bands, and the radar list each one opens. */
export type ScoreBand = 'strong' | 'watch' | 'below';
export const SCORE_BAND_ORDER: readonly ScoreBand[] = ['strong', 'watch', 'below'];

/** The scan's own lines (`DashboardData.thresholds`): the strong line and the watch line. */
export interface BandEdges {
  alert: number;
  watchlist: number;
}

/**
 * The band a score falls in, or null for a name with no score (it is in no band). The one rule both
 * Home's counts and the radar's band filter use, so a count always opens a list of the same length.
 */
export function scoreBandOf(score: number | null | undefined, edges: BandEdges): ScoreBand | null {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  if (score >= edges.alert) return 'strong';
  if (score >= edges.watchlist) return 'watch';
  return 'below';
}

/**
 * "75 and over", "60 to under 75", "Under 60": each band's edges in words. Scores are stored with
 * decimals, so the watch band is "to under" the strong line: a 74.5 is in it, and the words say so.
 */
export function scoreBandEdge(band: ScoreBand, edges: BandEdges): string {
  if (band === 'strong') return `${edges.alert} and over`;
  if (band === 'watch') return `${edges.watchlist} to under ${edges.alert}`;
  return `Under ${edges.watchlist}`;
}

/** A band from a link (`/radar?band=`), or null for anything else, which is ignored. */
export function parseScoreBand(value: unknown): ScoreBand | null {
  return typeof value === 'string' && (SCORE_BAND_ORDER as readonly string[]).includes(value) ? (value as ScoreBand) : null;
}
