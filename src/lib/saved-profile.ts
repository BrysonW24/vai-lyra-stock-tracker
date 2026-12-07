/**
 * The setup answers already saved for this person, for re-opening the profile question: the account's
 * row when signed in, this device's record otherwise. Null when there is nothing to show.
 */
import type { OperatorProfile } from '@/lib/onboarding';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { isSupabaseConfigured } from '@/lib/supabase/client';

function fromDevice(): OperatorProfile | null {
  const summary = loadOnboardingSummary();
  if (!summary) return null;
  if (summary.profile) return summary.profile;
  // Records written before the full answers were kept hold only these.
  const { tradedBefore, experienceLevel, riskComfort } = summary;
  if (!experienceLevel && !riskComfort && tradedBefore !== 'no') return null;
  return { tradedBefore, experienceLevel, riskComfort };
}

export async function loadSavedProfile(): Promise<OperatorProfile | null> {
  if (!isSupabaseConfigured()) return fromDevice();
  try {
    const res = await fetch('/api/onboarding', { cache: 'no-store' });
    // Signed out on a deploy with accounts: the demo tour, which keeps its answers on the device.
    if (res.status === 401) return fromDevice();
    const body = await res.json();
    return res.ok && body?.ok ? (body.profile ?? null) : null;
  } catch {
    return null;
  }
}
