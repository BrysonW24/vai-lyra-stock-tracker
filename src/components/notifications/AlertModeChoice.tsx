'use client';

import { Toggle } from '@/components/Toggle';
import { snoozeEndLabel } from '@/lib/alert-prefs';
import { ALERTS_CHOICES, ONLY_IMPORTANT, type AlertsChoice } from '@/lib/alerts-control';

/**
 * The Alerts control on the Notifications page: On, Quiet hours, Muted, the same three words and
 * state as the account menu (src/lib/alerts-control.ts, Lyra-comms' ruling N1).
 *
 * The only-the-important-ones switch sits under it until the page gets its "More alerts" sheet,
 * where the render puts it. Single-stock alerts are off until a choice is made, and this is where a
 * reader is told and chooses. `choice` is null for an account that never chose.
 */
export function AlertModeChoice({
  choice,
  important,
  snoozedUntil,
  busy,
  onChoose,
  onImportant,
}: {
  choice: AlertsChoice | null;
  /** The stored Quiet mode: only portfolio risk, strong setups, levels and summaries. */
  important: boolean;
  /** When a running snooze ends. A choice leaves it running. */
  snoozedUntil?: string | null;
  busy: boolean;
  onChoose: (choice: AlertsChoice) => void;
  onImportant: (on: boolean) => void;
}) {
  const snoozeEnds = snoozedUntil ? snoozeEndLabel(snoozedUntil) : null;
  const muted = choice === 'muted';
  // One sentence a line.
  const lines = snoozeEnds
    ? [`Snoozed until ${snoozeEnds}.`, 'Your choice here keeps the snooze.']
    : muted
      ? ['Your alerts are muted.', 'Tap On or Quiet hours to turn them back on.']
      : choice === null
        ? ['Alerts about a single stock are off until you choose On or Quiet hours.', 'Levels you set yourself still arrive.']
        : [];
  return (
    <section className="space-y-2 border-t border-line pt-3" aria-labelledby="alert-mode-heading">
      <h3 id="alert-mode-heading" className="text-sm font-semibold text-ink-title">
        Alerts
      </h3>
      <div role="group" aria-labelledby="alert-mode-heading" className="grid grid-cols-3 gap-1.5">
        {ALERTS_CHOICES.map((entry) => (
          <button
            key={entry.value}
            type="button"
            aria-pressed={choice === entry.value}
            disabled={busy}
            onClick={() => onChoose(entry.value)}
            className={`min-h-11 rounded-cell border px-2 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus disabled:opacity-40 ${
              choice === entry.value ? 'border-accent-border bg-accent-tint text-accent' : 'border-line text-ink-title hover:border-line-strong'
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>
      {lines.length > 0 && (
        <p className="text-sm leading-relaxed text-ink-2">
          {lines.map((sentence) => (
            <span key={sentence} className="block">
              {sentence}
            </span>
          ))}
        </p>
      )}
      <div className="flex items-center justify-between gap-3 pt-1">
        <span className="min-w-0">
          <span className="block text-[13px] font-medium text-ink">{ONLY_IMPORTANT.label}</span>
          <span className="block text-sm leading-snug text-ink-2">{ONLY_IMPORTANT.line}</span>
        </span>
        {/* Muted sends nothing, so there is nothing to narrow: the switch waits until alerts are back on. */}
        <Toggle checked={important} onChange={onImportant} label={ONLY_IMPORTANT.label} disabled={busy || muted} largeTarget />
      </div>
    </section>
  );
}
