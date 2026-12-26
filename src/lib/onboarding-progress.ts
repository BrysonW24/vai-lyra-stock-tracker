/**
 * Resumable onboarding. We checkpoint the in-progress onboarding (the chosen path, every answer
 * entered, the current step, and the phase) to localStorage on each change, so a user who leaves
 * and comes back picks up exactly where they left off instead of starting over. Cleared on
 * completion. Per account on this device (localStorage); the durable per-user mirror is the Supabase
 * onboarding_progress row written at finish.
 */
import type { OnboardingState } from './onboarding';
import { SETUP_PATHS } from './onboarding';
import { profileAnswered } from './onboarding-save';
import { accountHere, isVisitor, readOwn, removeOwn, writeOwn } from './device-owner';

const KEY = 'lyra.onboarding.progress';

export type OnboardingPhase = 'brought' | 'reveal' | 'primer' | 'questionnaire' | 'homescreen' | 'complete';

export interface OnboardingProgress {
  state: OnboardingState;
  currentStep: number;
  phase: OnboardingPhase;
  savedAt: string;
  /** Begun with nobody signed in. An account it came along to checks it before it resumes. */
  visitor?: boolean;
}

export function saveOnboardingProgress(progress: OnboardingProgress): void {
  writeOwn(KEY, JSON.stringify(isVisitor() ? { ...progress, visitor: true } : progress));
}

/**
 * Load a resumable checkpoint, or null when there's nothing valid to resume. A checkpoint is only
 * resumable if it isn't complete, has a state + a known path, and its step still exists in that
 * path (so a removed step - e.g. the AI step we moved out - never strands a returning user).
 */
export function loadOnboardingProgress(): OnboardingProgress | null {
  const saved = read();
  return saved?.visitor && accountHere() ? null : saved;
}

function read(): OnboardingProgress | null {
  try {
    const raw = readOwn(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as OnboardingProgress;
    if (!p?.state || p.phase === 'complete') return null;
    const path = p.state.path;
    if (!path || !(path in SETUP_PATHS)) return null;
    if (!SETUP_PATHS[path].steps.includes(p.currentStep)) return null;
    return p;
  } catch {
    return null;
  }
}

export function clearOnboardingProgress(): void {
  removeOwn(KEY);
}

/** True when a setup begun by a visitor came along to this account (device-owner.ts) and nobody has settled it. */
export const broughtByVisitor = (): boolean => accountHere() !== null && Boolean(read()?.visitor);

/**
 * Settles that setup. An account with no setup of its own gets it, opening on what it has, and nothing is saved to the
 * account before the reader says so. An account that has one, or cannot say, starts fresh.
 */
export async function settleBrought(): Promise<void> {
  const id = accountHere();
  let none = false;
  try {
    const response = await fetch('/api/onboarding', { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    const body = (await response.json()) as { ok?: boolean; profile?: unknown; strategy?: unknown; strategyUnread?: boolean };
    none = response.ok && body?.ok === true && body.profile === null && !body.strategy && !body.strategyUnread;
  } catch {
    /* not known, so it is not brought */
  }
  if (accountHere() !== id) return;
  const saved = read();
  if (!saved?.visitor) return;
  const { completedSteps, portfolio, watchlist, profile } = saved.state;
  const answered = completedSteps.length > 0 || portfolio.length > 0 || watchlist.length > 0 || profileAnswered(profile);
  if (none && answered) saveOnboardingProgress({ ...saved, visitor: undefined, phase: 'brought' });
  else clearOnboardingProgress();
}
