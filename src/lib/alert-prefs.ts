'use client';

import { accountSave } from '@/lib/account-save';
import { alertsChoice, alertsChoiceLabel, onlyImportant } from '@/lib/alerts-control';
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
  /**
   * False when the account has never been given a mode by the reader: it gets no single-stock
   * pings, so the badge must not say "Live" from the device default. Set from the account read.
   */
  modeChosen: boolean;
  /** The account's delivery is briefings only: no stock alerts, only the scheduled briefs. From the account read. */
  briefsOnly?: boolean;
  /** The account's alerts switch is off. From the account read. */
  stockAlertsOff?: boolean;
}

export const ALERT_DEFAULTS: AlertPrefs = {
  mode: 'live',
  quietHoursEnabled: true,
  quietStart: '22:00',
  quietEnd: '07:00',
  mutedUntil: null,
  modeChosen: true,
};

/**
 * The modes an account can hold. The reader sees none of these words: the Alerts control
 * (src/lib/alerts-control.ts) shows On, Quiet hours or Muted, and Quiet is its own switch.
 * Custom is no longer offered; it always sent the same as Live, and a stored one is left as it is.
 */
const STORED_MODES: readonly AlertMode[] = ['live', 'quiet', 'muted', 'custom'];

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

/** Whether this device holds alert settings the reader (or a past setup) put there, not just the defaults. */
export function hasStoredAlertPrefs(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Commit a prefs patch outside React (onboarding finish seeds the demo prefs this way -
 * previously onboarding alert choices went nowhere in demo mode). Read-modify-write against
 * storage so other listeners see the committed value; returns the committed prefs.
 */
function commitAlertPrefs(patch: Partial<AlertPrefs>, sync = true): { prefs: AlertPrefs; storageOk: boolean } {
  const next = { ...loadAlertPrefs(), ...patch, ...('mode' in patch ? { modeChosen: true } : {}) };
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
  if (sync && (touchesMute || touchesQuiet)) {
    const preferences: Record<string, unknown> = {};
    if (touchesMute) {
      preferences.muteAll = next.mode === 'muted';
      // Only a mode the reader picked is sent. Single-stock alerts start once the account holds a
      // chosen mode, so a snooze must not write the device's default as if it had been picked.
      if ('mode' in patch) preferences.alertMode = next.mode;
      // The snooze likewise: a mode choice must not end one, including one set on another device.
      if ('mutedUntil' in patch) preferences.mutedUntil = next.mutedUntil !== null ? new Date(next.mutedUntil).toISOString() : null;
    }
    if (touchesQuiet) {
      // Same columns the notifications page writes and the router reads - the AccountMenu quiet
      // hours are now real, not a localStorage-only ghost (audit V6 split-brain fix).
      preferences.quietHoursEnabled = next.quietHoursEnabled;
      preferences.quietStart = next.quietStart;
      preferences.quietEnd = next.quietEnd;
    }
    try {
      void accountSave('/api/notifications', {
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

/** The device half only, for a caller that writes the account itself and reports what happened. */
export function saveAlertPrefsOnDevice(patch: Partial<AlertPrefs>): boolean {
  return commitAlertPrefs(patch, false).storageOk;
}

/** When a snooze ends, as a reader reads it: "Tue 9:30 am". */
export function snoozeEndLabel(until: number | string): string {
  return new Date(until).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Stores the device zone so quiet hours follow the reader, not the Sydney default. */
export async function syncTimezone(zone: string): Promise<void> {
  try {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ preferences: { timezone: zone } }),
    });
  } catch {
    /* tried again the next time the menu opens */
  }
}

type QuietHours = Pick<AlertPrefs, 'quietHoursEnabled' | 'quietStart' | 'quietEnd'>;

const quietHoursOf = ({ quietHoursEnabled, quietStart, quietEnd }: AlertPrefs): QuietHours => ({ quietHoursEnabled, quietStart, quietEnd });

const sameQuietHours = (a: QuietHours, b: QuietHours) =>
  a.quietHoursEnabled === b.quietHoursEnabled && a.quietStart === b.quietStart && a.quietEnd === b.quietEnd;

/** The account decides what is sent, so this device follows its snooze, whether another one set or ended it. */
/** True only when the account answered with its preferences; a refusal, offline or demo reply is false. */
export async function readAccountSnooze(): Promise<boolean> {
  const before = loadAlertPrefs().mutedUntil;
  const modeBefore = loadAlertPrefs().mode;
  const quietBefore = quietHoursOf(loadAlertPrefs());
  try {
    const state = (await (await fetch('/api/notifications', { cache: 'no-store' })).json()) as {
      snoozedUntil?: string | null;
      briefingsOnly?: boolean;
      preferences?: {
        instantAlerts?: boolean;
        perStockPings?: boolean;
        alertMode?: string;
        muteAll?: boolean;
        timezone?: string;
        quietHoursEnabled?: boolean;
        quietStart?: string;
        quietEnd?: string;
      };
    };
    // A refusal or a demo reply says nothing about a snooze.
    if (state.snoozedUntil === undefined) return false;
    const account = state.preferences;
    if (account) {
      // The account's own test: a mode counts once chosen, and Muted is a choice.
      const chosen = account.perStockPings === true || account.alertMode === 'muted';
      if (loadAlertPrefs().modeChosen !== chosen) saveAlertPrefsOnDevice({ modeChosen: chosen });
      // A chosen mode is the account's: this device shows it, so the badge never says Alerts on for an
      // account that is muted. A mute with no end time is Muted whatever mode it sits over, as the
      // dispatcher reads it (muteAll also counts a running snooze, which is not Muted).
      // Left alone if the reader changed it here meanwhile.
      const accountMode =
        account.muteAll === true && state.snoozedUntil === null ? 'muted' : STORED_MODES.find((mode) => mode === account.alertMode);
      if ((chosen || accountMode === 'muted') && accountMode && loadAlertPrefs().mode !== accountMode && loadAlertPrefs().mode === modeBefore) {
        saveAlertPrefsOnDevice({ mode: accountMode });
      }
      // Quiet hours are the account's as well: the Alerts control says Quiet hours or On from them, so
      // it must not go by this device's default. Left alone if the reader changed them here meanwhile.
      if (typeof account.quietHoursEnabled === 'boolean') {
        const here = quietHoursOf(loadAlertPrefs());
        const theirs = {
          quietHoursEnabled: account.quietHoursEnabled,
          quietStart: account.quietStart ?? here.quietStart,
          quietEnd: account.quietEnd ?? here.quietEnd,
        };
        if (sameQuietHours(here, quietBefore) && !sameQuietHours(here, theirs)) saveAlertPrefsOnDevice(theirs);
      }
      // Briefings only and the alerts switch decide the header's word (src/lib/alert-status.ts), so it
      // says what Home and Notifications say. Only the account sets them; this device never does.
      const delivery = { briefsOnly: state.briefingsOnly === true, stockAlertsOff: account.instantAlerts === false };
      const held = loadAlertPrefs();
      if (Boolean(held.briefsOnly) !== delivery.briefsOnly || Boolean(held.stockAlertsOff) !== delivery.stockAlertsOff) saveAlertPrefsOnDevice(delivery);
      // Quiet hours run on the stored zone, which only a save used to write.
      const zone = deviceTimezone();
      if (zone && account.timezone !== zone) await syncTimezone(zone);
    }
    const until = state.snoozedUntil ? Date.parse(state.snoozedUntil) : null;
    // Left alone if the reader changed it here while the account was being read.
    if (until !== before && loadAlertPrefs().mutedUntil === before) saveAlertPrefsOnDevice({ mutedUntil: until });
    return true;
  } catch {
    /* the device keeps what it has */
    return false;
  }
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

  // The Alerts control's words (src/lib/alerts-control.ts), so the badge says what the menu and
  // Notifications say: On, Quiet hours or Muted.
  const choice = alertsChoice(prefs);
  const statusLabel = isMuted
    ? tempMuted
      ? `Muted ${Math.max(1, Math.round((prefs.mutedUntil! - now) / 60000))}m`
      : 'Muted'
    : choice === null
      ? 'Not set'
      : alertsChoiceLabel(choice);

  return { prefs, update, now, tempMuted, isMuted, activeMode, choice, important: onlyImportant(prefs), muteFor, statusLabel };
}
