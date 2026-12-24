import { Notice } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';
import { runTime } from '@/lib/emerging-winner/run-time';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

/** No list to show: say which - no run yet, no run with a complete result, or not switched on for this site. */
export function NoRun({ queue }: { queue: EmergingWinnerQueue }) {
  if (queue.empty?.reason === 'no_run') {
    return <Notice kind="info" headline="No run yet" lines={['The Emerging Winner model has not logged a run yet.', 'It is set to run on weekday nights.']} />;
  }
  if (queue.empty?.reason === 'unfinished') {
    return (
      <Notice
        kind="info"
        headline="No complete run yet"
        lines={[`The latest run, started ${runTime(queue.empty.runAt)}, has no complete result yet.`, 'Lyra shows a run only once it is whole.']}
      />
    );
  }
  return <Notice kind="info" headline="Not running here" lines={['The Emerging Winner model is not switched on for this site.']} />;
}

/** The render's failed frame, in its words: what could not be read, and that nothing stands in for it. */
export function RunUnread() {
  return (
    <section aria-label="Data unavailable" className="space-y-3">
      <Notice kind="trouble" headline="Data unavailable" lines={['Lyra could not read the Emerging Winner run.', 'Nothing is shown in its place.']} />
      <TryAgain />
    </section>
  );
}
