'use client';

import { deviceTimezone } from '@/lib/timezone';
import { useEffect, useState } from 'react';

/**
 * Alert preferences - the operator-facing alert mode + quiet hours.
 * Persisted to localStorage (demo-safe) and shared across the header status badge and the
 * account-menu controls via a same-tab custom event, so changing the mode in one place
 * updates the other instantly.
 *
 * The parts the dispatch router ACTUALLY enforces sync SERVER-SIDE: any change to
 * mode / mutedUntil PATCHes user_alert_preferences.mute_all / alert_mode / muted_until, and any
 * change to the quiet-hours fields PATCHes quiet_hours_enabled / quiet_start / quiet_end - the
 * SAME columns the router reads before any channel sends (dispatch.ts). localStorage remains the
 * optimistic cache; for a signed-out/demo session the PATCH 401s harmlessly and the badge is the
 * whole story. (2026-07-27 audit V6 fix: quiet hours used to write localStorage only, so the
 * control silently did nothing server-side - the "split-brain" with the notifications page. The
 * old Custom "frequency" and "scope" dropdowns were removed at the same time: the router has no
 * concept of either, so they were dead controls that looked interactive.)
 */

export type AlertMode = 'live' | 'quiet' | 'muted' | 'custom';

/**
 * Map the onboarding alert choices to the enforced AlertMode (audit V7: this decision lived inline in
 * the onboarding page's handleFinish with no test). Any instant alert -> 'live'; digest-only -> 'quiet';
 * nothing chosen -> 'muted'. In Solo/demo (localMode) the device has no background delivery, so the
 * mode is 'muted' regardless - the choices still seed the in-app controls, they just cannot push.
 */
export function resolveOnboardingAlertMode(opts: {
  localMode: boolean;
  strongSetupAlerts?: boolean;
  watchlistTriggerAlerts?: boolean;
  portfolioRiskAlerts?: boolean;
  dailyDigest?: boolean;
}): AlertMode {
  if (opts.localMode) return 'muted';
  const anyInstant = Boolean(opts.strongSetupAlerts || opts.watchlistTriggerAlerts || opts.portfolioRiskAlerts);
  if (anyInstant) return 'live';
  if (opts.dailyDigest) return 'quiet';
  return 'muted';
}

export interface AlertPrefs {
  mode: AlertMode;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  mutedUntil: number | null;
}

export const ALERT_DEFAULTS: AlertPrefs = {
  mode: 'live',
  quietHoursEnabled: true,
  quietStart: '22:00',
  quietEnd: '07:00',
  mutedUntil: null,
};

/** Each mode carries its own colour - Live green, Quiet blue, Muted red, Custom purple. */
export const ALERT_MODES: { value: AlertMode; label: string; hint: string; dot: string; tone: string }[] = [
  { value: 'live', label: 'Live', hint: 'Alert as setups change (respecting cooldown)', dot: '#43d18b', tone: 'border-positive/30 bg-positive-tint text-positive' },
  { value: 'quiet', label: 'Quiet', hint: 'Only portfolio risk & strong setups', dot: '#60a5fa', tone: 'border-blue-info/40 bg-blue-tint text-blue-info' },
  { value: 'muted', label: 'Muted', hint: 'No alerts until you turn them back on', dot: '#f0758a', tone: 'border-negative/40 bg-negative/10 text-negative-soft' },
  { value: 'custom', label: 'Custom', hint: 'Set your quiet hours below', dot: '#a78bfa', tone: 'border-pending/40 bg-pending/10 text-pending' },
];

const KEY = 'lyra.alertPrefs';
const EVENT = 'lyra:alertprefs';

export function loadAlertPrefs(): AlertPrefs {
  if (typeof window === 'undefined') return ALERT_DEFAULTS;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return { ...ALERT_DEFAULTS, ...(JSON.parse(raw) as Partial<AlertPrefs>) };
  } catch {
    /* ignore */
  }
  return ALERT_DEFAULTS;
}

/**
 * Commit a prefs patch outside React (onboarding finish seeds the demo prefs this way -
 * previously onboarding alert choices went nowhere in demo mode). Read-modify-write against
 * storage so other listeners see the committed value; returns the committed prefs.
 */
function commitAlertPrefs(patch: Partial<AlertPrefs>): { prefs: AlertPrefs; storageOk: boolean } {
  const next = { ...loadAlertPrefs(), ...patch };
  let storageOk = false;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
    storageOk = true;
  } catch {
    /* reported to callers that need a verified local commit */
  }
  if (storageOk) window.dispatchEvent(new Event(EVENT));
  // Server sync for the parts the dispatch router actually enforces: mute state (mute_all /
  // alert_mode / muted_until) and quiet hours (quiet_hours_enabled / quiet_start / quiet_end). Only
  // sends the fields the patch touched; fire-and-forget (a 401 in demo/signed-out is expected).
  const touchesMute = 'mode' in patch || 'mutedUntil' in patch;
  const touchesQuiet = 'quietHoursEnabled' in patch || 'quietStart' in patch || 'quietEnd' in patch;
  if (touchesMute || touchesQuiet) {
    const preferences: Record<string, unknown> = {};
    if (touchesMute) {
      preferences.muteAll = next.mode === 'muted';
      // The router enforces quiet/muted server-side (alert_mode column) - Live/Custom
      // change nothing there, but syncing the mode keeps the account's truth current.
      preferences.alertMode = next.mode;
      preferences.mutedUntil = next.mutedUntil !== null ? new Date(next.mutedUntil).toISOString() : null;
    }
    if (touchesQuiet) {
      // Same columns the notifications page writes and the router reads - the AccountMenu quiet
      // hours are now real, not a localStorage-only ghost (audit V6 split-brain fix).
      preferences.quietHoursEnabled = next.quietHoursEnabled;
      preferences.quietStart = next.quietStart;
      preferences.quietEnd = next.quietEnd;
    }
    try {
      void fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ preferences: { ...preferences, timezone: deviceTimezone() } }),
      }).catch(() => {});
    } catch {
      /* never let a sync failure break the local save */
    }
  }
  return { prefs: next, storageOk };
}

export function saveAlertPrefs(patch: Partial<AlertPrefs>): AlertPrefs {
  return commitAlertPrefs(patch).prefs;
}

/** Onboarding uses this stricter variant so Solo never claims completion after a rejected write. */
export function saveAlertPrefsWithStatus(patch: Partial<AlertPrefs>): boolean {
  return commitAlertPrefs(patch).storageOk;
}

/** Shared alert-prefs state: read, update, and the derived status used by the header badge. */
export function useAlertPrefs() {
  const [prefs, setPrefs] = useState<AlertPrefs>(ALERT_DEFAULTS);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const read = () => setPrefs(loadAlertPrefs());
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const update = (patch: Partial<AlertPrefs>) => {
    setPrefs(saveAlertPrefs(patch));
  };

  const tempMuted = prefs.mutedUntil !== null && prefs.mutedUntil > now;
  const isMuted = prefs.mode === 'muted' || tempMuted;
  const activeMode: AlertMode = tempMuted ? 'muted' : prefs.mode;

  const muteFor = (ms: number | 'tomorrow') => {
    if (ms === 'tomorrow') {
      const d = new Date();
      d.setHours(24, 0, 0, 0);
      update({ mutedUntil: d.getTime() });
    } else {
      update({ mutedUntil: now + ms });
    }
  };

  const statusLabel = isMuted
    ? tempMuted
      ? `Muted ${Math.max(1, Math.round((prefs.mutedUntil! - now) / 60000))}m`
      : 'Muted'
    : prefs.mode.charAt(0).toUpperCase() + prefs.mode.slice(1);

  return { prefs, update, now, tempMuted, isMuted, activeMode, muteFor, statusLabel };
}
