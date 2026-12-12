'use client';

import { snoozeEndLabel, type AlertMode } from '@/lib/alert-prefs';

export type ChoosableMode = Exclude<AlertMode, 'muted'>;

/** What each mode sends, as the router decides it (src/lib/notifications/router.ts). */
const CHOICES: ReadonlyArray<{ mode: ChoosableMode; label: string; sends: string }> = [
  { mode: 'live', label: 'Live', sends: 'Signal alerts and price moves for single stocks as they happen, plus your summaries.' },
  { mode: 'quiet', label: 'Quiet', sends: 'Only portfolio risk, strong signal setups, levels you set and scheduled summaries.' },
  { mode: 'custom', label: 'Custom', sends: 'The same as Live, trimmed by the switches and quiet hours you set below.' },
];

/**
 * Single-stock alerts are off until a mode is chosen, and this is where a reader is told and chooses.
 * `chosen` is the account's own record: the default mode shown elsewhere is not a choice.
 */
export function AlertModeChoice({
  mode,
  chosen,
  muted,
  snoozedUntil,
  busy,
  onChoose,
}: {
  mode: AlertMode;
  chosen: boolean;
  muted: boolean;
  /** When a running snooze ends. Choosing a mode leaves it running. */
  snoozedUntil?: string | null;
  busy: boolean;
  onChoose: (mode: ChoosableMode) => void;
}) {
  const selected = chosen && (!muted || snoozedUntil) ? mode : null;
  const snoozeEnds = snoozedUntil ? snoozeEndLabel(snoozedUntil) : null;
  return (
    <section className="space-y-2 border-t border-line pt-3" aria-labelledby="alert-mode-heading">
      <h3 id="alert-mode-heading" className="text-sm font-semibold text-ink-title">
        Alerts about a single stock
      </h3>
      <p className="text-sm leading-relaxed text-ink-2">
        {snoozeEnds
          ? `Your alerts are snoozed until ${snoozeEnds}. Choosing a mode keeps the snooze, and the mode applies after it.`
          : muted
            ? 'Your alerts are muted. Choose a mode to turn them back on.'
            : chosen
              ? 'Your alert mode decides which of these reach you.'
              : 'Alerts about a single stock are off unless you choose an alert mode. Levels you set yourself still arrive.'}
      </p>
      <div className="grid gap-1.5 sm:grid-cols-3">
        {CHOICES.map((choice) => (
          <button
            key={choice.mode}
            type="button"
            aria-pressed={selected === choice.mode}
            disabled={busy}
            onClick={() => onChoose(choice.mode)}
            className={`min-h-11 rounded-cell border px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus disabled:opacity-40 ${
              selected === choice.mode ? 'border-accent-border bg-accent-tint' : 'border-line hover:border-line-strong'
            }`}
          >
            <span className={`block text-sm font-semibold ${selected === choice.mode ? 'text-accent' : 'text-ink-title'}`}>{choice.label}</span>
            <span className="block text-sm leading-snug text-ink-2">{choice.sends}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
