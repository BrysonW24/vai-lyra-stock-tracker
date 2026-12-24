import { loadOnboardingSummary } from '@/lib/onboarding-summary';

/**
 * The level a reader chose on Your learning path, kept on this device beside their lesson progress.
 * It is Learn's own choice: it never rewrites the setup answers, which also shape how the AI words
 * its answers. Until a level is chosen here, the level is the one given in setup. "Clear this device"
 * removes it with everything else (it starts with lyra.), and the local copy carries it
 * (account.ts LOCAL_COPY_KEYS).
 */
export const LEARN_LEVEL_KEY = 'lyra.learn.level';
export const LEARN_LEVEL_CHANGED = 'lyra:learn-level-changed';

export type LearnLevel = 'beginner' | 'intermediate' | 'advanced';

const LEVELS: readonly LearnLevel[] = ['beginner', 'intermediate', 'advanced'];

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** A setup answer as one of Learn's three levels: professional reads as advanced, nothing as beginner. */
export function levelFromSetup(level?: string): LearnLevel {
  if (level === 'advanced' || level === 'professional') return 'advanced';
  if (level === 'intermediate') return 'intermediate';
  return 'beginner';
}

/** The level chosen on the learning path, or null when none has been chosen on this device. */
export function chosenLearnLevel(store: Storage | null = storage()): LearnLevel | null {
  try {
    const raw = store?.getItem(LEARN_LEVEL_KEY);
    return LEVELS.includes(raw as LearnLevel) ? (raw as LearnLevel) : null;
  } catch {
    return null;
  }
}

/** The reader's level: the one chosen on the learning path, else the one from their setup answers. */
export function loadLearnLevel(store: Storage | null = storage()): LearnLevel {
  return chosenLearnLevel(store) ?? levelFromSetup(loadOnboardingSummary()?.experienceLevel);
}

/** Keeps the chosen level on this device. False when the device would not store it. */
export function saveLearnLevel(level: LearnLevel, store: Storage | null = storage()): boolean {
  try {
    if (!store) return false;
    store.setItem(LEARN_LEVEL_KEY, level);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(LEARN_LEVEL_CHANGED));
    return true;
  } catch {
    return false;
  }
}
