import { Notice } from '@/components/ScreenKit';
import { runTime } from '@/lib/emerging-winner/run-time';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

/** No list to show: say which - no run yet, a run that ranked nobody, a run not yet whole, or not switched on for this site. */
export function NoRun({ queue }: { queue: EmergingWinnerQueue }) {
  if (queue.empty?.reason === 'no_run') {
    return <Notice kind="info" headline="No run yet" lines={['The Emerging Winner model has not logged a run yet.', 'It is set to run on weekday nights.']} />;
  }
  if (queue.empty?.reason === 'no_rows') {
    return (
      <Notice
        kind="info"
        headline="The latest run ranked nobody"
        lines={[`The model's run of ${runTime(queue.empty.runAt)} logged no names.`, 'It is set to run on weekday nights.']}
      />
    );
  }
  if (queue.empty?.reason === 'unfinished') {
    return (
      <Notice
        kind="info"
        headline="The latest run has not finished"
        lines={[`The run that started ${runTime(queue.empty.runAt)} has not finished writing its names.`, 'Lyra shows a run only once it is whole.']}
      />
    );
  }
  return <Notice kind="info" headline="Not running here" lines={['The Emerging Winner model is not switched on for this site.']} />;
}
