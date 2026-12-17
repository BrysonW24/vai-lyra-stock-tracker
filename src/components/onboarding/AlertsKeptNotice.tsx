'use client';

import Link from 'next/link';
import { Sentences } from '@/components/Sentences';

/**
 * Where setup finishes for someone whose account already holds an alert choice (muted, quiet, custom or
 * briefs only). Setup saved everything else and left that choice alone, so this says so before Home, with
 * the one place to change it.
 */
/** The sentence for the saved status word (src/lib/alert-status.ts): off and briefs only are named, anything else is not called off. */
export function keptSentence(status: string): string {
  if (status === 'Alerts off') return 'Your alerts are still off, as you left them.';
  if (status === 'Briefs only') return 'You are still on Briefs only, as you left them.';
  return 'Your alerts stay as you set them.';
}

export function AlertsKeptNotice({ status, onDone }: { status: string; onDone: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4 py-8">
      <h1 className="text-xl font-semibold text-ink-title">Your setup is saved</h1>
      <p className="text-sm leading-relaxed text-ink-2" role="status">
        <Sentences headline={keptSentence(status)} lines={['Setup did not change them.', 'You can change them in Notifications.']} plain />
      </p>
      <Link
        href="/account/notifications"
        className="inline-flex min-h-11 items-center justify-center rounded-cell border border-line-strong px-4 text-sm font-medium text-ink-title"
      >
        Open Notifications
      </Link>
      <button
        type="button"
        onClick={onDone}
        className="inline-flex min-h-11 items-center justify-center rounded-cell bg-accent px-4 text-sm font-semibold text-ground"
      >
        Go to Home
      </button>
    </main>
  );
}
