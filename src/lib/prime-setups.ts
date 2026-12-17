import { formatVolumeRatio } from '@/lib/format';
import type { SignalRow } from '@/types/scanner';
import { byChangeDesc, byScoreDesc, isKnown } from '@/lib/score-words';

export type PrimeTier = 'prime' | 'approaching';

export interface PrimeSetup {
  signal: SignalRow;
  tier: PrimeTier;
  /** How many of the 4 momentum-confirmation conditions are currently met (0-4). */
  confirming: number;
  /** Short plain-English reasons, surfaced under the row. */
  reasons: string[];
}

export interface PrimeSetupResult {
  prime: PrimeSetup[];
  approaching: PrimeSetup[];
  /** Every name closing in, before the card's top-4 cut: the one count the Home tiles and the card agree on. */
  closingInTotal: number;
  /** Every prime name, before the card's top-4 cut: with closingInTotal it is the count the radar's Setups list opens to. */
  primeTotal: number;
}

const PRIME_SCORE = 70;
const APPROACH_SCORE = 55;
const PRIME_FALLBACK_SCORE = 75;

/**
 * The momentum-recovery confirmation checklist - four deterministic booleans read
 * straight off the backend signal. No opinion, no advice. The score-delta condition
 * is counted toward `confirming` but not repeated in `reasons` (the +delta chip shows it).
 */
function evaluate(s: SignalRow): { confirming: number; reasons: string[] } {
  const reasons: string[] = [];
  let confirming = 0;
  // RSI lifting from oversold/neutral with room left to run.
  if (s.rsi <= 60 && s.rsiDelta > 0) {
    confirming += 1;
    reasons.push(`RSI ${Math.round(s.rsi)} rising`);
  }
  // MACD histogram turning up - selling pressure easing.
  if (s.histDelta > 0) {
    confirming += 1;
    reasons.push('MACD turning up');
  }
  // Heavier-than-usual participation confirming the move.
  if (s.volumeRatio >= 1) {
    confirming += 1;
    reasons.push(`Vol ${formatVolumeRatio(s.volumeRatio)}`);
  }
  // Composite score still climbing (a first scan has no climb to count).
  if (isKnown(s.scoreDelta) && s.scoreDelta > 0) {
    confirming += 1;
  }
  return { confirming, reasons };
}

function closingInRule(s: SignalRow, confirming: number): boolean {
  const rising = isKnown(s.scoreDelta) && s.scoreDelta > 0;
  const risingMid = isKnown(s.score) && s.score >= APPROACH_SCORE && s.score < PRIME_FALLBACK_SCORE && rising && confirming >= 2;
  const watchlistGaining = s.status === 'watchlist_setup' && rising;
  const oversoldTurn = s.rsi < 45 && s.rsiDelta > 0 && s.histDelta > 0;
  return risingMid || watchlistGaining || oversoldTurn;
}

/** Whether the engine's closing-in rule marks this name as closing in (the same rule derivePrimeSetups lists by). */
export function isClosingIn(signal: SignalRow): boolean {
  return closingInRule(signal, evaluate(signal).confirming);
}

/** What a closing-in name with no engine status is: rising, not a setup yet. One phrase for the card, the table and the drawer. */
export const RISING_NOTE = 'No signal yet, rising';
/** The badge text: short, because a status badge never wraps and its column is 144px wide. */
export const RISING_BADGE = 'Rising';
export const RISING_NOTE_CARD = 'Rising, not a setup yet';

/** The note to show beside a "No Signal" status for a name that is closing in, or null when the two do not clash. */
export function risingNote(signal: SignalRow, card = false): string | null {
  if (signal.status !== 'no_signal' || !isClosingIn(signal)) return null;
  return card ? RISING_NOTE_CARD : RISING_NOTE;
}

/**
 * Deterministic opportunity radar. Buckets the scanned signals into:
 *  - `prime`: a genuine strong setup that momentum also confirms (the "perfect setup").
 *  - `approaching`: not prime yet, but closing in (rising mid-score, a gaining watchlist
 *    setup, or an early oversold recovery turning up).
 * Pure function of the signal rows - research framing only, never a buy/sell call.
 */
export function derivePrimeSetups(signals: SignalRow[]): PrimeSetupResult {
  const all = deriveAllSetups(signals);
  return { prime: all.prime.slice(0, 4), approaching: all.approaching.slice(0, 4), closingInTotal: all.approaching.length, primeTotal: all.prime.length };
}

/** Every name the card counts, prime or closing in, so the radar's Setups list opens to exactly the card's total. */
export function setupSymbols(signals: SignalRow[]): Set<string> {
  const all = deriveAllSetups(signals);
  return new Set([...all.prime, ...all.approaching].map((x) => x.signal.symbol));
}

function deriveAllSetups(signals: SignalRow[]): { prime: PrimeSetup[]; approaching: PrimeSetup[] } {
  const scored = signals.map((signal) => {
    const { confirming, reasons } = evaluate(signal);
    return { signal, confirming, reasons };
  });

  // Prime: the engine flagged the structure (strong_setup) AND momentum agrees (>=2 of 4).
  let prime: PrimeSetup[] = scored
    .filter((x) => x.signal.status === 'strong_setup' && isKnown(x.signal.score) && x.signal.score >= PRIME_SCORE && x.confirming >= 2)
    .map((x) => ({ ...x, tier: 'prime' as const }));

  // Fallback: when nothing is officially strong, surface the cleanest high-score confirmers
  // so good structure is never hidden. The UI labels this case honestly.
  if (prime.length === 0) {
    prime = scored
      .filter((x) => isKnown(x.signal.score) && x.signal.score >= PRIME_FALLBACK_SCORE && x.confirming >= 3)
      .map((x) => ({ ...x, tier: 'prime' as const }));
  }

  const primeSymbols = new Set(prime.map((p) => p.signal.symbol));

  const approaching: PrimeSetup[] = scored
    .filter((x) => !primeSymbols.has(x.signal.symbol))
    .filter((x) => closingInRule(x.signal, x.confirming))
    .map((x) => ({ ...x, tier: 'approaching' as const }));

  prime.sort((a, b) => byScoreDesc(a.signal, b.signal));
  // Biggest rise first; a first scan goes last.
  approaching.sort((a, b) => byChangeDesc(a.signal, b.signal));

  return { prime, approaching };
}
