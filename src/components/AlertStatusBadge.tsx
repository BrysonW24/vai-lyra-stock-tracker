'use client';

import { useEffect, useState } from 'react';
import { ALERT_MODES, readAccountSnooze, useAlertPrefs } from '@/lib/alert-prefs';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';

/** Fired when the badge is tapped, so the account (gecko) menu opens to the controls. */
export const OPEN_ACCOUNT_MENU_EVENT = 'lyra:account-menu-open';

/**
 * Header badge showing the current alert mode and its colour (Live green, Quiet blue,
 * Muted red, Custom purple) so you can see at a glance that alerts are live. Tapping it
 * opens the account (gecko) menu, where the mode controls live.
 */
export function AlertStatusBadge() {
  const soloMode = !isSupabaseConfigured();
  const { prefs, activeMode, statusLabel, isMuted } = useAlertPrefs();
  // An account with no chosen mode sends no single-stock pings: neutral, not Live green.
  const unset = !prefs.modeChosen && !isMuted;
  // Until the account read returns, the device default (Live) is a guess, not a fact: show a neutral
  // placeholder rather than a brief green Live that may be wrong.
  const [settled, setSettled] = useState(soloMode);
  const [signedOut, setSignedOut] = useState(false);
  // The account decides what is sent: read it once where the badge lives, so a fresh load or a new
  // device does not say Live for an account with no pings, and the device zone reaches quiet hours.
  useEffect(() => {
    // Signed in only: a signed-out visitor has no account to read, and the call would be a 401.
    const client = isSupabaseConfigured() ? createSupabaseBrowserClient() : null;
    if (!client) return;
    let live = true;
    void client.auth
      .getSession()
      .then(async ({ data }) => {
        if (!live) return;
        // Signed out: there is no account to read, the device value is all there is.
        // A visitor with no account has no alerts: stay neutral ("Alerts"), never the device default Live.
        if (!data.session) return setSignedOut(true);
        // A failed, offline or demo reply is not an answer: the badge stays neutral rather than
        // settle on a device default (Live) that may be wrong for this account.
        if (await readAccountSnooze()) setSettled(true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const pending = !settled || signedOut;
  const meta = unset || pending
    ? { dot: '#8b93a1', tone: 'border-line-strong bg-panel text-ink-2' }
    : (ALERT_MODES.find((m) => m.value === activeMode) ?? ALERT_MODES[0]);

  if (soloMode) {
    return (
      <button
        type="button"
        onClick={() =>
          window.dispatchEvent(new Event(OPEN_ACCOUNT_MENU_EVENT))
        }
        title="Solo: in-console signals only; no background notification delivery"
        className="flex shrink-0 items-center gap-1.5 rounded-cell border border-line-strong bg-panel px-2 py-1.5 text-[11px] font-medium text-ink-2 transition hover:brightness-110"
      >
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ink-3" />
        Solo
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_ACCOUNT_MENU_EVENT))}
      title={signedOut ? 'Alerts: sign in to set up alerts' : pending ? 'Alerts: could not read your account yet' : `Alerts: ${statusLabel} - tap to change`}
      className={`flex shrink-0 items-center gap-1.5 rounded-cell border px-2 py-1.5 text-[11px] font-medium transition hover:brightness-110 ${meta.tone}`}
    >
      <span className="relative flex h-1.5 w-1.5">
        {!isMuted && !unset && !pending && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: meta.dot }} />
        )}
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: meta.dot }} />
      </span>
      {pending ? 'Alerts' : statusLabel}
    </button>
  );
}
