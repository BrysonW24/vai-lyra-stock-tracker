'use client';

import Link from 'next/link';

/**
 * Where setup finishes for someone whose account already holds an alert choice (muted, quiet, custom or
 * briefs only). Setup saved everything else and left that choice alone, so this says so before Home, with
 * the one place to change it.
 */
export function AlertsKeptNotice({ onDone }: { onDone: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4 py-8">
      <h1 className="text-xl font-semibold text-ink-title">Your setup is saved</h1>
      <p className="text-sm leading-relaxed text-ink-2" role="status">
        Your alerts stay as you left them, so setup did not change them. You can change them in Notifications.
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
