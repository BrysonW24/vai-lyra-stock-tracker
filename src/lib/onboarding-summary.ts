/**
 * A tiny snapshot of what the user chose in onboarding, saved on finish so the command
 * centre can personalise itself instead of nagging "New here?" forever. Browser-local;
 * demo-mode only (Supabase users get the server-backed setup row).
 */
import type { CapitalContext, OperatorProfile, StrategySelection } from '@/lib/onboarding';
import type { Beat } from '@/lib/onboarding-beat';
import { readOwn, writeOwn } from '@/lib/device-owner';

export interface OnboardingSummary {
  onboarded: boolean;
  tradedBefore: 'yes' | 'no';
  portfolioCount: number;
  watchlistCount: number;
  experienceLevel?: 'beginner' | 'intermediate' | 'advanced' | 'professional';
  /** Risk appetite from the operator profile - drives the copilot's tone. */
  riskComfort?: 'conservative' | 'balanced' | 'aggressive' | 'experimental';
  /** Every setup answer, so the profile question can re-open on what was chosen. */
  profile?: OperatorProfile;
  /** Solo-only operating constraints sent transiently with BYOK requests; never server-persisted. */
  capital?: CapitalContext;
  /** The strategy chosen, so the strategy question can re-open on it (row 424). */
  strategy?: StrategySelection;
  /**
   * The setup questions passed with "Skip for now" and not answered since (rows 514, 523, 451).
   * Home lists them under "Finish setting up". Absent on a setup finished before skipping existed.
   */
  skipped?: Beat[];
}

const KEY = 'lyra.onboarding.summary';
export const ONBOARDING_SUMMARY_CHANGED_EVENT =
  'lyra:onboarding-summary-changed';

export function loadOnboardingSummary(): OnboardingSummary | null {
  try {
    const raw = readOwn(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnboardingSummary>;
    if (
      parsed?.onboarded !== true ||
      (parsed.tradedBefore !== 'yes' && parsed.tradedBefore !== 'no') ||
      !Number.isInteger(parsed.portfolioCount) ||
      !Number.isInteger(parsed.watchlistCount)
    ) {
      return null;
    }
    return parsed as OnboardingSummary;
  } catch {
    return null;
  }
}

export function saveOnboardingSummary(summary: OnboardingSummary): boolean {
  if (!writeOwn(KEY, JSON.stringify(summary))) return false;
  window.dispatchEvent(new Event(ONBOARDING_SUMMARY_CHANGED_EVENT));
  return true;
}

/** A question skipped on the first run has now been answered: it leaves the "Finish setting up" list. */
export function markSetupAnswered(beat: Beat): void {
  const summary = loadOnboardingSummary();
  if (!summary?.skipped?.includes(beat)) return;
  saveOnboardingSummary({ ...summary, skipped: summary.skipped.filter((b) => b !== beat) });
}

