import type { SignalRow } from '@/types/scanner';

/**
 * Words for a reading against the band Lyra wants, decided from the READING and never from the points the factor
 * scored: an RSI of 36.4 is inside the 35-50 reset band however many points it earned, so it says "in the band".
 * One place, so the scorecard and the "still missing" lists cannot disagree with the figure printed beside them.
 */
export const RSI_BAND = { low: 35, high: 50 } as const;
/** % above the 60-bar low that still counts as near it. */
export const NEAR_LOW_PCT = 10;
/** Volume ratio at which volume confirms. */
export const VOLUME_CONFIRMS = 0.8;

export interface BandWord {
  met: boolean;
  /** "in the band 35-50" when met, "wants 35-50" when not. */
  text: string;
}

const word = (met: boolean, band: string, inBand = `in the band ${band}`): BandWord => ({ met, text: met ? inBand : `wants ${band}` });

export function rsiBandWord(rsi: number): BandWord {
  return word(rsi >= RSI_BAND.low && rsi <= RSI_BAND.high, `${RSI_BAND.low}-${RSI_BAND.high}`);
}

export function volumeBandWord(volumeRatio: number): BandWord {
  return word(volumeRatio >= VOLUME_CONFIRMS, `${VOLUME_CONFIRMS}x+`, `${VOLUME_CONFIRMS}x+ - confirms`);
}

export function locationBandWord(distanceFromLow: number): BandWord {
  return word(distanceFromLow <= NEAR_LOW_PCT, `within ~${NEAR_LOW_PCT}%`, `within ~${NEAR_LOW_PCT}% of the low`);
}

export function macdBandWord(histogram: number, state: string): BandWord {
  const turningUp = /recover|improv|rising|turning/i.test(state);
  return word(histogram < 0 && turningUp, 'negative, turning up', 'negative, turning up');
}

/**
 * A stored "missing" line is decided at write time from two facts joined together. The old RSI line said
 * "not yet below 50 and rising" even with an RSI of 36.4, which IS below 50 (the missing half is the rise).
 * Rewrite it from the RSI beside it; every other line passes through unchanged.
 */
export function missingLine(line: string, signal: Pick<SignalRow, 'rsi'>): string {
  if (line !== 'RSI is not yet below 50 and rising') return line;
  return signal.rsi < RSI_BAND.high ? 'RSI is below 50 but not rising yet' : 'RSI is not yet below 50';
}
