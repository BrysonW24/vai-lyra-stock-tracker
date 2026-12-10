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

/**
 * The target band behind each score FACTOR - one source. SetupScorecard prints these on the ticker page
 * and the chat grounding states the same words, so Ask Lyra can never lack the band the page shows (row 569).
 */
export const RSI_BAND = { min: 35, max: 50 } as const;

export const FACTOR_BANDS = {
  rsi: `reset band ${RSI_BAND.min}-${RSI_BAND.max}`,
  macd: 'negative, turning up',
  priceLocation: 'within ~10%',
  volume: '0.8x+ confirms',
} as const;

export const rsiInBand = (rsi: number): boolean => rsi >= RSI_BAND.min && rsi <= RSI_BAND.max;

/** The bands as one grounding line, with the factor each belongs to. */
export function scoringBandsLine(): string {
  return `SCORING BANDS (what Lyra's score wants to see): RSI ${FACTOR_BANDS.rsi} (35 to 50); MACD histogram ${FACTOR_BANDS.macd}; price ${FACTOR_BANDS.priceLocation} above its 60-day low; trend vs the 200-day average; volume ${FACTOR_BANDS.volume}. A reading inside its band earns that factor's points. Say a reading is inside or outside a band only from these.`;
}
