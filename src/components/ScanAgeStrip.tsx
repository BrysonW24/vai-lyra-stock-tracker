'use client';

import { useSyncExternalStore } from 'react';
import { LocalTime } from '@/components/LocalTime';
import { scanAge } from '@/lib/scan-freshness';

const never = () => () => {};

/**
 * Under 640px the header has no room for its Live / Stale mark, so a phone said nothing when the scan
 * behind the page was hours old or had stopped early. This strip says it in words, with the time, in the
 * same amber strip the offline notice uses. It draws nothing while the scan is fresh, and nothing from
 * 640px up, where the header's mark already says it.
 *
 * The age is read from the browser's clock only: the server's clock is a moment earlier, and a scan on
 * the two-hour line would be drawn on one side and not the other.
 */
export function ScanAgeStrip({ run }: { run: { status: string; finishedAt: string } }) {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  if (!inBrowser) return null;
  const age = scanAge(run);
  if (!age) return null;
  return (
    <div role="status" data-testid="scan-age" className="border-b border-accent-border bg-accent-tint px-4 py-2 text-sub text-ink-2 sm:hidden">
      <p>
        {age.kind === 'old' ? (
          <>
            <b className="block text-body font-semibold text-ink">The last scan finished {age.age} ago.</b>{' '}
            <span className="block">
              Scores and setups are from <LocalTime iso={age.at} />.
            </span>
          </>
        ) : age.kind === 'failed' ? (
          <>
            <b className="block text-body font-semibold text-ink">The last scan did not finish.</b>{' '}
            {age.at ? (
              <span className="block">
                It stopped at <LocalTime iso={age.at} />.
              </span>
            ) : null}{' '}
            <span className="block">Scores may be from an earlier scan.</span>
          </>
        ) : age.kind === 'skipped' ? (
          <>
            <b className="block text-body font-semibold text-ink">No scan has run lately.</b>{' '}
            <span className="block">Scores are from an earlier scan.</span>
          </>
        ) : (
          <>
            <b className="block text-body font-semibold text-ink">No scan has finished yet.</b>{' '}
            <span className="block">Scores appear after the first one.</span>
          </>
        )}
      </p>
    </div>
  );
}
