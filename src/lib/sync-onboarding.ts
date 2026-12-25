'use client';

import { accountSave } from '@/lib/account-save';
import { deviceTimezone } from './timezone';
import type { OperatorProfile, AlertPreferences, StrategySelection } from './onboarding';
import type { CapitalToSave } from './onboarding-save';

export interface OnboardingSyncResult {
  ok: boolean;
  demo?: boolean;
  error?: string;
  /** A first run met a saved mute, quiet, custom or briefs-only choice and left it as it was. */
  keptAlertChoice?: boolean;
  /** The saved status word that was kept: 'Alerts off', 'Briefs only' or 'Alerts on'. */
  alertStatus?: string;
}

/**
 * Sync operator profile + capital + strategy + alert preferences to the backend. Only the sections
 * passed are written.
 * Non-throwing, but returns the outcome so callers can surface real persistence failures.
 */
export async function syncOperatorProfile(
  profile: OperatorProfile | undefined,
  completionPct?: number,
  extras?: { capital?: CapitalToSave; alerts?: AlertPreferences; firstAlerts?: boolean; strategy?: StrategySelection },
): Promise<OnboardingSyncResult> {
  try {
    const response = await accountSave('/api/onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, completionPct, capital: extras?.capital, alerts: extras?.alerts, firstAlerts: extras?.firstAlerts, strategy: extras?.strategy, timezone: deviceTimezone() }),
    });

    const data = await response.json().catch(() => ({ ok: false, error: `Bad response (HTTP ${response.status})` }));

    if (data?.demo) return { ok: false, demo: true };

    if (!response.ok || !data?.ok) {
      const error = data?.error || `HTTP ${response.status}`;
      console.warn('[onboarding sync] error:', error);
      return { ok: false, error };
    }

    return data.keptAlertChoice === true ? { ok: true, keptAlertChoice: true, alertStatus: typeof data.alertStatus === 'string' ? data.alertStatus : undefined } : { ok: true };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.warn('[onboarding sync] network error:', error);
    return { ok: false, error };
  }
}

/**
 * Client helper that saves account settings to the backend.
 * It never throws: it answers true when the account took the save, false when it did not.
 */
export async function syncAccountProfile(data: {
  displayName?: string;
  email?: string;
  baseCurrency?: string;
  timezone?: string;
  theme?: string;
  defaultTimeframe?: string;
}): Promise<boolean> {
  try {
    const response = await fetch('/api/account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Only what the caller sends: a save never adds this device's zone or any default over a saved value.
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      const error = await response.json();
      console.warn('[account sync] HTTP error:', error);
      // The device's copy is kept; the caller says the account was not reached.
      return false;
    }

    const result = await response.json();
    if (result.demo) {
      // Demo mode - no network available, that's fine.
      return true;
    }

    if (!result.ok) {
      console.warn('[account sync] API error:', result.error);
      return false;
    }

    console.debug('[account sync] Synced successfully');
    return true;
  } catch (err) {
    console.warn('[account sync] Network error:', err instanceof Error ? err.message : String(err));
    return false;
  }
}
