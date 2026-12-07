import Link from 'next/link';
import { APP_VERSION, APP_VERSION_DATE, formatVersionDate } from '@/lib/version';

/**
 * The current app version (optionally with its release date) as a small pill, linking to the in-app
 * changelog (/whats-new). Shown on the landing page so you can tell at a glance whether the deploy has
 * updated, and in the app. Follows the theme.
 */
export function VersionBadge({ showDate = false, className = '' }: { showDate?: boolean; className?: string }) {
  return (
    <Link
      href="/whats-new"
      title={`Released ${formatVersionDate(APP_VERSION_DATE)} - see what's new`}
      className={`inline-flex items-center gap-1 rounded-full border border-line-strong bg-panel px-2 py-0.5 font-mono text-[10px] tracking-wide text-ink-2 transition hover:border-blue ${className}`}
    >
      <span className="text-positive">●</span>
      v{APP_VERSION}
      {showDate && <span className="text-ink-3">· {formatVersionDate(APP_VERSION_DATE)}</span>}
    </Link>
  );
}
