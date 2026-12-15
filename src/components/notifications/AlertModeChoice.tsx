'use client';

import { Toggle } from '@/components/Toggle';
import { snoozeEndLabel } from '@/lib/alert-prefs';
import { ALERTS_CHOICES, ONLY_IMPORTANT, type AlertsChoice } from '@/lib/alerts-control';

import { kitLabelClass } from '@/components/ScreenKit';

/** One control, using the account menu's labels and preserving a timed snooze. */
export function AlertModeChoice({
  choice,
  snoozedUntil,
  busy,
  onChoose,
}: {
  choice: AlertsChoice | null;
  /** When a running snooze ends. A choice leaves it running. */
  snoozedUntil?: string | null;
  busy: boolean;
  onChoose: (choice: AlertsChoice) => void;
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
    <section className="terminal-panel space-y-2 rounded-panel px-4 py-3" aria-labelledby="alert-mode-heading">
      <h2 id="alert-mode-heading" className={kitLabelClass}>
        Alerts
      </h2>
      <div role="group" aria-labelledby="alert-mode-heading" className="flex flex-wrap gap-2">
        {ALERTS_CHOICES.map((entry) => (
          <button
            key={entry.value}
            type="button"
            aria-pressed={choice === entry.value}
            disabled={busy}
            onClick={() => onChoose(entry.value)}
            className={`min-h-11 rounded-full border px-4 py-2 text-sub max-[375px]:px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus disabled:opacity-40 ${
              choice === entry.value ? 'border-transparent bg-blue-tint font-semibold text-blue-info' : 'border-line-strong text-ink-2 hover:bg-well'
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
    </section>
  );
}

export function ImportantAlerts({ important, muted, busy, onImportant }: {
  important: boolean;
  muted: boolean;
  busy: boolean;
  onImportant: (on: boolean) => void;
}) {
  return (
    <li className="flex min-h-[52px] items-center justify-between gap-3 border-b border-line py-2">
      <span className="min-w-0">
        <span className="block text-body font-medium text-ink">{ONLY_IMPORTANT.label}</span>
        <span className="block text-xs text-ink-3">{ONLY_IMPORTANT.line}</span>
      </span>
      <Toggle checked={important} onChange={onImportant} label={ONLY_IMPORTANT.label} disabled={busy || muted} largeTarget onClassName="bg-blue" offClassName="bg-line-strong" />
    </li>
  );
}
