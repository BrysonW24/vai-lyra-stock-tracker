import Link from 'next/link';
import { Inbox } from 'lucide-react';
import { Notice } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';
import { relativeTime } from '@/lib/format';

/**
 * The honest stand-in when a live read failed. It exists so a failure is never drawn as an empty
 * book ("you hold nothing") or filled with sample rows. Drawn as the kit's red notice with a
 * full-width Try again, the same as /filings' failed read (#1073).
 */
export function DataUnavailable({ what = 'your data' }: { what?: string }) {
  return (
    <section aria-label="Data unavailable" className="mx-auto max-w-xl space-y-[12px]">
      <Notice
        kind="trouble"
        headline="Data unavailable"
        lines={[`Lyra could not load ${what} just now.`, 'Nothing has been lost or changed, and nothing here is a sample.']}
      />
      <TryAgain />
    </section>
  );
}

/** A live feed with no rows: not an error, and not a reason to show examples. */
export function NothingSyncedYet({
  what,
  checkedAt = null,
  next,
}: {
  what: string;
  /** When the feed was last read. Left out when nothing records it, so no time is invented. */
  checkedAt?: string | null;
  /** Where to go instead, so the page is not a dead end. */
  next?: { href: string; label: string };
}) {
  return (
    <section className="terminal-panel mx-auto max-w-xl rounded-panel p-5 text-center">
      <Inbox size={22} className="mx-auto text-ink-3" />
      <h2 className="mt-2 text-sm font-semibold text-ink">No {what} yet</h2>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-3">
        Nothing has synced for this page yet, and no examples are shown in its place.
      </p>
      {checkedAt && <p className="mt-1 text-xs text-ink-3">Last checked {relativeTime(checkedAt)}.</p>}
      {next && (
        <Link
          href={next.href}
          className="mt-3 inline-flex min-h-11 items-center justify-center rounded-md border border-line-strong px-4 text-sm font-medium text-ink transition hover:border-accent"
        >
          {next.label}
        </Link>
      )}
    </section>
  );
}

/** Home and Radar handle failed reads inline. Small Caps keeps its written research when prices are unavailable. */
const DATA_ROUTES = [
  '/portfolio', '/watchlist', '/wire', '/plan', '/trades', '/tickers', '/twin', '/charts',
  '/comparison', '/simulation', '/strategy-lab', '/paper-bot', '/saved',
];

export function needsLiveData(pathname: string): boolean {
  return DATA_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}
