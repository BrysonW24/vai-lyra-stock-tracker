'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { LocalTime } from '@/components/LocalTime';
import { Sentences } from '@/components/Sentences';
import { scanAge, type ScanAge } from '@/lib/scan-freshness';

const never = () => () => {};

/**
 * Under 640px the header has no room for its Live / Stale mark, so a phone said nothing when the scan
 * behind the page was hours old or had stopped early. This strip says it in words, with the time, in the
 * same amber strip the offline notice uses. It draws nothing while the scan is fresh, and nothing from
 * 640px up, where the header's mark already says it.
 *
 * `start` is the server's answer (AppShell), so the strip is in the first HTML. It used to be worked out only
 * once the browser took over, so on a phone it arrived late and pushed every page down. After that the browser's
 * own clock decides: only a scan crossing the two-hour line in that moment can change what is drawn.
 */
export function ScanAgeStrip({ run, start = null }: { run: { status: string; finishedAt: string }; start?: ScanAge | null }) {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  const age = inBrowser ? scanAge(run) : start;
  if (!age) return null;
  // One sentence to a line, through the kit. Not a live region: the strip is there from the first read of the
  // page, and the offline notice beside it is the one that announces a change.
  const lines: ReactNode[] =
    age.kind === 'old'
      ? [<>Scores and setups are from <LocalTime iso={age.at} />.</>]
      : age.kind === 'failed'
        ? [age.at ? <>It stopped at <LocalTime iso={age.at} />.</> : null, 'Scores may be from an earlier scan.']
        : age.kind === 'skipped'
          ? ['Scores are from an earlier scan.']
          : ['Scores appear after the first one.'];
  const headline =
    age.kind === 'old'
      ? `The last scan finished ${age.age} ago.`
      : age.kind === 'failed'
        ? 'The last scan did not finish.'
        : age.kind === 'skipped'
          ? 'No scan has run lately.'
          : 'No scan has finished yet.';
  return (
    <div role="note" data-testid="scan-age" className="border-b border-accent-border bg-accent-tint px-4 py-2 text-sub text-ink-2 sm:hidden">
      <p>
        <Sentences headline={headline} lines={lines} headlineClassName="text-body text-ink" />
      </p>
    </div>
  );
}
