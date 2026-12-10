'use client';

import { useEffect, useState } from 'react';
import { ALERT_MODES, readAccountSnooze, useAlertPrefs } from '@/lib/alert-prefs';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';

/** Fired when the badge is tapped, so the account (gecko) menu opens to the controls. */
export const OPEN_ACCOUNT_MENU_EVENT = 'lyra:account-menu-open';

/**
 * Header badge showing the current alert mode (Live, Quiet, Custom) so you can see at a glance
 * that alerts are live. Tapping it opens the account (gecko) menu, where the mode controls live.
 *
 * Alerts being off is a choice, not a fault (audit V4-011): it reads "Alerts off" in the same
 * neutral grey in both themes, with no red dot, and the tooltip says how to turn them on.
 */
export function AlertStatusBadge() {
  const soloMode = !isSupabaseConfigured();
  const { prefs, activeMode, statusLabel, isMuted, tempMuted } = useAlertPrefs();
  // An account with no chosen mode sends no single-stock pings: neutral, not Live green.
  const unset = !prefs.modeChosen && !isMuted;
  // Until the account read returns, the device default (Live) is a guess, not a fact: show a neutral
  // placeholder rather than a brief green Live that may be wrong.
  const [settled, setSettled] = useState(soloMode);
  // The account decides what is sent: read it once where the badge lives, so a fresh load or a new
  // device does not say Live for an account with no pings, and the device zone reaches quiet hours.
  useEffect(() => {
    // Signed in only: a signed-out visitor has no account to read, and the call would be a 401.
    const client = isSupabaseConfigured() ? createSupabaseBrowserClient() : null;
    if (!client) return;
    let live = true;
    const done = () => {
      if (live) setSettled(true);
    };
    void client.auth
      .getSession()
      .then(async ({ data }) => {
        if (live && data.session) await readAccountSnooze();
      })
      .catch(() => undefined)
      .then(done);
    return () => {
      live = false;
    };
  }, []);
  const pending = !settled;
  const open = () => window.dispatchEvent(new Event(OPEN_ACCOUNT_MENU_EVENT));
  // A phone gets a full 44px tap target; the pill keeps its size from 640px up.
  const pill = 'flex shrink-0 items-center gap-1.5 rounded-cell border px-2 py-1.5 text-[11px] font-medium transition hover:brightness-110 max-sm:min-h-11 max-sm:px-2.5 max-sm:text-xs';
  const quiet = 'border-line-strong bg-panel text-ink-2';
  const meta = unset || pending ? { dot: '#8b93a1', tone: quiet } : (ALERT_MODES.find((m) => m.value === activeMode) ?? ALERT_MODES[0]);

  if (soloMode) {
    return (
      <button
        type="button"
        onClick={open}
        title="Solo: in-console signals only; no background notification delivery"
        className={`${pill} ${quiet}`}
      >
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ink-3" />
        Solo
      </button>
    );
  }

  if (isMuted && !pending) {
    // "Muted 12m" becomes "Alerts off 12m": the time left on a snooze is kept.
    const label = tempMuted ? statusLabel.replace(/^Muted/, 'Alerts off') : 'Alerts off';
    return (
      <button type="button" onClick={open} title={`${label} - tap to turn them on`} className={`${pill} ${quiet}`}>
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ink-3" />
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={open}
      title={pending ? 'Alerts: checking your account' : `Alerts: ${statusLabel} - tap to change`}
      className={`${pill} ${meta.tone}`}
    >
      <span className="relative flex h-1.5 w-1.5">
        {!unset && !pending && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: meta.dot }} />
        )}
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: meta.dot }} />
      </span>
      {pending ? 'Alerts' : statusLabel}
    </button>
  );
}
