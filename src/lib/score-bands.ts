/**
 * The two score lines, in one place and one wording. 60 is "worth watching"; 75 is "a strong setup".
 * Never say "alert" on a build that sends none (Solo): alerts are a separate, account-only fact.
 */
export const WATCH_SCORE = 60;
export const STRONG_SCORE = 75;

/** "60 or more is worth watching, 75 or more is a strong setup." - the same sentence on every screen. */
export const SCORE_BANDS_SENTENCE = `${WATCH_SCORE} or more is worth watching, ${STRONG_SCORE} or more is a strong setup.`;

/** The band sentence, plus the account-only alert note when alerts really are sent. */
export function scoreBandsText(alertsSent: boolean): string {
  return alertsSent ? `${SCORE_BANDS_SENTENCE} Alerts go out at ${STRONG_SCORE} or more.` : SCORE_BANDS_SENTENCE;
}
