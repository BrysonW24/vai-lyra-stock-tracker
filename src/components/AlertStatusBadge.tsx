'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { readAccountSnooze, useAlertPrefs } from '@/lib/alert-prefs';
import { alertsChoiceEntry } from '@/lib/alerts-control';
import { alertStatus } from '@/lib/alert-status';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';

/** Fired when the badge is tapped, so the account (gecko) menu opens to the controls. */
export const OPEN_ACCOUNT_MENU_EVENT = 'lyra:account-menu-open';

/** The least time between account reads triggered by focus, reconnect or an auth change. */
const READ_EVERY_MS = 30_000;

/**
 * Header badge saying at a glance whether alerts are on. Tapping it opens the account (gecko) menu,
 * where the Alerts control lives (On, Quiet hours, Muted - src/lib/alerts-control.ts).
 *
 * The word is the shared one (src/lib/alert-status.ts), so Home and Notifications say the same:
 * Briefs only, Alerts off, Not set or Alerts on. "Alerts on" covers On and Quiet hours alike: quiet
 * hours hold alerts overnight, they do not stop them, so the tooltip gives the saved times
 * ("Alerts on, quiet 23:00 to 06:00") rather than a bare "Quiet hours" that reads as on now.
 *
 * Alerts being off is a choice, not a fault (audit V4-011): it reads "Alerts off" in the same
 * neutral grey in both themes, with no red dot, and the tooltip says how to turn them on.
 */
export function AlertStatusBadge() {
  const soloMode = !isSupabaseConfigured();
  const { prefs, statusLabel, isMuted, tempMuted, important } = useAlertPrefs();
  // An account with no chosen mode sends no single-stock pings: neutral, not Live green.
  const status = alertStatus({
    briefsOnly: prefs.briefsOnly === true,
    muted: isMuted && !tempMuted,
    snoozed: tempMuted,
    stockAlertsOff: prefs.stockAlertsOff === true,
    modeChosen: prefs.modeChosen,
    quietHoursEnabled: prefs.quietHoursEnabled,
    quietStart: prefs.quietStart,
    quietEnd: prefs.quietEnd,
  });
  // Briefs only and a switched-off account read like Muted: grey, no ping, the word from the helper.
  const off = status.word === 'Briefs only' || (status.word === 'Alerts off' && !isMuted);
  const unset = !prefs.modeChosen && !isMuted && !off;
  // Until the account answers, the device default (Live) is a guess, not a fact: stay neutral.
  // 'signed-out' and 'failed' are different reasons for the same neutral badge, and both can change
  // without a reload: signing in, coming back to the tab, or the network returning.
  const [state, setState] = useState<'checking' | 'signed-out' | 'failed' | 'ok'>(soloMode ? 'ok' : 'checking');
  const [reason, setReason] = useState(false);
  // Solo: the tap says what Solo means. A phone never shows the hover title (audit V4-137).
  const [soloNote, setSoloNote] = useState(false);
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
  // The failure words are for a read that failed; while the first read is still going it says so.
  const whyText = signedOut ? 'Sign in to set up alerts' : state === 'checking' ? 'Checking your alert settings' : 'Could not read your alert settings. Tap to retry.';
  const open = () => window.dispatchEvent(new Event(OPEN_ACCOUNT_MENU_EVENT));
  // A phone gets a full 44px tap target and a little more room; the pill keeps its size from 640px up.
  const pill = 'flex shrink-0 items-center gap-1.5 rounded-cell border px-2 py-1.5 text-xs font-medium transition hover:brightness-110 max-sm:min-h-11 max-sm:min-w-11 max-sm:justify-center max-sm:px-2.5 sm:max-xl:min-h-11';
  const quiet = 'border-line-strong bg-panel text-ink-2';
  const meta = unset || pending ? { dot: '#8b93a1', tone: quiet } : alertsChoiceEntry('on');
  const word = status.word;
  const choiceText = `${status.title}${important && status.on ? ', only the important ones' : ''}`;

  if (soloMode) {
    return (
      <span className="relative inline-flex">
        <button
          type="button"
          onClick={() => setSoloNote((shown) => !shown)}
          aria-expanded={soloNote}
          title="Solo: signals show in the app only; no background notification delivery"
          className={`${pill} ${quiet}`}
        >
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ink-3" />
          Solo
        </button>
        {soloNote && (
          <>
            <span className="fixed inset-0 z-40" onClick={() => setSoloNote(false)} aria-hidden />
            <span
              role="status"
              data-solo-note
              className="absolute right-0 top-full z-50 mt-1 block w-56 max-w-[calc(100vw-1.5rem)] rounded-cell border border-line-strong bg-chrome p-2.5 text-left text-xs leading-snug text-ink-2 shadow-2xl"
            >
              Everything is saved on this device. Solo sends no alerts.
            </span>
          </>
        )}
      </span>
    );
  }

  const onTap = () => {
    if (!pending) return open();
    // A neutral badge says why on tap (a phone has no hover), and a failed read tries again.
    setReason(true);
    window.setTimeout(() => setReason(false), 6000);
    if (state === 'failed') void check(true);
  };

  // Only once the account has answered: while checking, signed out or after a failed read the badge
  // stays the neutral "Alerts" below, since the device's saved mode may be another account's.
  if (off && !pending) {
    return (
      <span className="relative">
        <button type="button" onClick={open} title={`${status.title} - tap to change`} className={`${pill} ${quiet}`}>
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ink-3" />
          <span className="max-[359px]:sr-only">{status.word}</span>
        </button>
      </span>
    );
  }

  if (isMuted && !pending) {
    // "Muted 12m" becomes "Alerts off 12m": the time left on a snooze is kept.
    const label = tempMuted ? statusLabel.replace(/^Muted/, 'Alerts off') : 'Alerts off';
    return (
      <span className="relative">
        <button type="button" onClick={open} title={`${label}${status.briefsOnly ? ', briefs stopped too' : ''} - tap to turn them on`} className={`${pill} ${quiet}`}>
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ink-3" />
          {/* Row 471: under 360px the word yields its room to the header search; the dot stays, and screen readers still hear it. */}
          <span className="max-[359px]:sr-only">{label}</span>
        </button>
      </span>
    );
  }

  return (
    <span className="relative">
      <button
        type="button"
        onClick={onTap}
        title={pending ? `Alerts: ${whyText}` : `${choiceText} - tap to change`}
        className={`${pill} ${meta.tone}`}
      >
        <span className="relative flex h-1.5 w-1.5">
          {!isMuted && !unset && !pending && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: meta.dot }} />
          )}
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: meta.dot }} />
        </span>
        <span className="max-[359px]:sr-only">{pending ? 'Alerts' : word}</span>
      </button>
      {pending && reason && (
        <span role="status" className="absolute right-0 top-full z-50 mt-1 w-56 rounded-cell border border-line-strong bg-panel px-2 py-1.5 text-xs text-ink-2 shadow-lg">
          {whyText}
        </span>
      )}
    </span>
  );
}
