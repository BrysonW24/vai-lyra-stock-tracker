import type { InvestingStyle, OperatorProfile, PreferredTimeframe } from '@/lib/onboarding';

/**
 * "How long do you hold?", asked once in place of the style and the time frame questions. Each answer is kept in the
 * two values those questions already saved, so nothing new is stored and nothing saved before is rewritten.
 */
export type HoldTime = 'years' | 'months' | 'days' | 'unsure';

const KEPT_AS: Record<HoldTime, { investingStyle: InvestingStyle; preferredTimeframe?: PreferredTimeframe }> = {
  years: { investingStyle: 'long_term', preferredTimeframe: 'long_term' },
  months: { investingStyle: 'momentum_trader', preferredTimeframe: 'monthly' },
  days: { investingStyle: 'swing_trader', preferredTimeframe: 'daily' },
  // It names no time. A time frame the reader gave before the pictures stays: the account keeps what it is not sent.
  unsure: { investingStyle: 'learning' },
};
export const HOLD_TIMES = Object.keys(KEPT_AS) as HoldTime[];

/** The words on each answer (around-the-core-2026-12-25.html, number 3), said the same wherever the answer is read back. */
export const HOLD_WORDS: Record<HoldTime, { label: string; line?: string }> = {
  years: { label: 'Years', line: 'Buy and leave it' },
  months: { label: 'A few months', line: 'Ride a move' },
  days: { label: 'Days', line: 'In and out' },
  unsure: { label: 'Not sure yet' },
};
export const HOLD_QUESTION = 'How long do you hold?';

/** The strategy question's own saved words for the same three answers. "Not sure yet" has none. */
export const HOLD_APPROACH: Partial<Record<HoldTime, string>> = { years: 'compound', months: 'waves', days: 'day' };

interface Saved {
  investingStyle?: string | null;
  preferredTimeframe?: string | null;
}

/**
 * The answer a saved profile gives, or null when it is one of the old pairs no picture stands for ("Swing trader,
 * weekly"). Null is never shown as a picture: the reader said something else, and it stays saved until they answer.
 */
export function holdTimeOf(saved: Saved | null | undefined): HoldTime | null {
  return HOLD_TIMES.find((hold) => {
    const { investingStyle, preferredTimeframe } = KEPT_AS[hold];
    return saved?.investingStyle === investingStyle && (preferredTimeframe === undefined || saved.preferredTimeframe === preferredTimeframe);
  }) ?? null;
}

/**
 * The profile with this answer in it. The answer it already gives changes nothing, and every other answer stays.
 * A picture's own time frame goes when that picture is changed to "Not sure yet"; one the reader gave themselves stays.
 */
export function withHoldTime(profile: OperatorProfile, hold: HoldTime): OperatorProfile {
  const before = holdTimeOf(profile);
  if (before === hold) return profile;
  const next: OperatorProfile = { ...profile, ...KEPT_AS[hold] };
  if (before && before !== 'unsure' && hold === 'unsure') delete next.preferredTimeframe;
  return next;
}
