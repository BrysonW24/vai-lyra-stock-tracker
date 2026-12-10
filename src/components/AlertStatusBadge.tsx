'use client';

import { ALERT_MODES, useAlertPrefs } from '@/lib/alert-prefs';
import { isSupabaseConfigured } from '@/lib/supabase/client';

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
  const { activeMode, statusLabel, isMuted, tempMuted } = useAlertPrefs();
  const meta = ALERT_MODES.find((m) => m.value === activeMode) ?? ALERT_MODES[0];
  const open = () => window.dispatchEvent(new Event(OPEN_ACCOUNT_MENU_EVENT));
  // A phone gets a full 44px tap target; the pill keeps its size from 640px up.
  const pill = 'flex shrink-0 items-center gap-1.5 rounded-cell border px-2 py-1.5 text-[11px] font-medium transition hover:brightness-110 max-sm:min-h-11 max-sm:px-2.5 max-sm:text-xs';
  const quiet = 'border-line-strong bg-panel text-ink-2';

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

  if (isMuted) {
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
    <button type="button" onClick={open} title={`Alerts: ${statusLabel} - tap to change`} className={`${pill} ${meta.tone}`}>
      <span className="relative flex h-1.5 w-1.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: meta.dot }} />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: meta.dot }} />
      </span>
      {statusLabel}
    </button>
  );
}
