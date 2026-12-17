'use client';

import { Action } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';

/** The sentence for the saved status word (src/lib/alert-status.ts): off and briefs only are named, anything else is not called off. */
export function keptSentence(status: string): string {
  if (status === 'Alerts off') return 'Your alerts are still off, as you left them.';
  if (status === 'Briefs only') return 'You are still on briefs only, as you set it.';
  return 'Your alerts stay as you set them.';
}

/**
 * Where setup finishes for someone whose account already holds an alert choice (muted, quiet, custom or
 * briefs only). Setup saved everything else and left that choice alone, so this says so before Home, with
 * the one place to change it.
 */
export function AlertsKeptNotice({ status, onDone }: { status: string; onDone: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4 py-8">
      <h1 className="text-xl font-semibold text-ink-title">Your setup is saved</h1>
      <p className="text-sm leading-relaxed text-ink-2" role="status">
        <Sentences headline={keptSentence(status)} lines={['You can change this in Notifications.']} plain />
      </p>
      <Action block onClick={onDone}>Go to Home</Action>
      <Action block quiet href="/account/notifications">Open Notifications</Action>
    </main>
  );
}
