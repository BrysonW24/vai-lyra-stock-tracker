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
  // It names no time, so a time frame saved before stays: the account keeps what it is not sent.
  unsure: { investingStyle: 'learning' },
};
export const HOLD_TIMES = Object.keys(KEPT_AS) as HoldTime[];

type Saved = Pick<OperatorProfile, 'investingStyle' | 'preferredTimeframe'>;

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

/** The profile with this answer in it. The answer it already gives changes nothing, and every other answer stays. */
export function withHoldTime(profile: OperatorProfile, hold: HoldTime): OperatorProfile {
  return holdTimeOf(profile) === hold ? profile : { ...profile, ...KEPT_AS[hold] };
}
