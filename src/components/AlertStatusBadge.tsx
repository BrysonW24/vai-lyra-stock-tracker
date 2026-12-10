'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ALERT_MODES, readAccountSnooze, useAlertPrefs } from '@/lib/alert-prefs';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';

/** Fired when the badge is tapped, so the account (gecko) menu opens to the controls. */
export const OPEN_ACCOUNT_MENU_EVENT = 'lyra:account-menu-open';

/** The least time between account reads triggered by focus, reconnect or an auth change. */
const READ_EVERY_MS = 30_000;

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
  // Until the account answers, the device default (Live) is a guess, not a fact: stay neutral.
  // 'signed-out' and 'failed' are different reasons for the same neutral badge, and both can change
  // without a reload: signing in, coming back to the tab, or the network returning.
  const [state, setState] = useState<'checking' | 'signed-out' | 'failed' | 'ok'>(soloMode ? 'ok' : 'checking');
  const [reason, setReason] = useState(false);
  const lastRead = useRef(0);
  // The account the badge last read. A different one, or none, drops whatever the last account showed.
  const userRef = useRef<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const check = useCallback(async (force = false) => {
    // Every focus and auth event lands here: at most one read every 30 seconds (a tap to retry is forced).
    const now = Date.now();
    if (!force && now - lastRead.current < READ_EVERY_MS) return;
    lastRead.current = now;
    // Signed in only: a signed-out visitor has no account to read, and the call would be a 401.
    const client = isSupabaseConfigured() ? createSupabaseBrowserClient() : null;
    if (!client) return;
    // A failed refresh keeps a badge that has already settled; 'failed' is only for a first read that never answered.
    const failed = () => setState((current) => (current === 'ok' ? 'ok' : 'failed'));
    try {
      const { data } = await client.auth.getSession();
      if (!data.session) {
        userRef.current = null;
        return setState('signed-out');
      }
      const id = data.session.user?.id ?? null;
      if (id !== userRef.current) {
        // Another account on this browser: the device's saved mode is the last one's, so show nothing until this one answers.
        userRef.current = id;
        setState('checking');
      }
      // A failed, offline or demo reply is not an answer: stay neutral rather than settle on Live.
      if (await readAccountSnooze()) setState('ok');
      else failed();
    } catch {
      failed();
    }
  }, []);
  useEffect(() => {
    if (soloMode) return;
    void check();
    const again = () => void check();
    window.addEventListener('focus', again);
    window.addEventListener('online', again);
    const client = createSupabaseBrowserClient();
    // Signing in must show at once, so an auth change is not throttled while the badge is not yet settled.
    const sub = client?.auth.onAuthStateChange?.((event, session) => {
      if (event === 'SIGNED_OUT' || !session) {
        // At once, with no throttle and no read: the last account's mode must not stay on screen.
        userRef.current = null;
        setState('signed-out');
        return;
      }
      const id = session.user?.id ?? null;
      if (id !== userRef.current) {
        // A different account: neutral until it answers, and read now whatever the throttle says.
        setState('checking');
        void check(true);
        return;
      }
      void check(stateRef.current !== 'ok');
    });
    return () => {
      window.removeEventListener('focus', again);
      window.removeEventListener('online', again);
      sub?.data?.subscription?.unsubscribe();
    };
  }, [check, soloMode]);
  const signedOut = state === 'signed-out';
  const pending = state !== 'ok';
  const whyText = signedOut ? 'Sign in to set up alerts' : 'Could not read your alert settings. Tap to retry.';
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
        className="flex shrink-0 items-center gap-1.5 rounded-cell border border-line-strong bg-panel px-2 py-1.5 text-xs font-medium text-ink-2 transition hover:brightness-110 max-sm:min-h-11"
      >
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ink-3" />
        Solo
      </button>
    );
  }

  const onTap = () => {
    if (!pending) return window.dispatchEvent(new Event(OPEN_ACCOUNT_MENU_EVENT));
    // A neutral badge says why on tap (a phone has no hover), and a failed read tries again.
    setReason(true);
    window.setTimeout(() => setReason(false), 6000);
    if (state === 'failed') void check(true);
  };
  return (
    <span className="relative">
      <button
        type="button"
        onClick={onTap}
        title={pending ? `Alerts: ${whyText}` : `Alerts: ${statusLabel} - tap to change`}
        className={`flex shrink-0 items-center gap-1.5 rounded-cell border px-2 py-1.5 text-xs font-medium transition hover:brightness-110 max-sm:min-h-11 ${meta.tone}`}
      >
        <span className="relative flex h-1.5 w-1.5">
          {!isMuted && !unset && !pending && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: meta.dot }} />
          )}
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: meta.dot }} />
        </span>
        {pending ? 'Alerts' : statusLabel}
      </button>
      {pending && reason && (
        <span role="status" className="absolute right-0 top-full z-50 mt-1 w-56 rounded-cell border border-line-strong bg-panel px-2 py-1.5 text-xs text-ink-2 shadow-lg">
          {whyText}
        </span>
      )}
    </span>
  );
}
