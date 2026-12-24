import { LocalTime } from '@/components/LocalTime';
import { scanCoverageText } from '@/lib/scan-coverage';
import type { DashboardData } from '@/types/scanner';

/** When the run finished. A run stored without its finish carries its start time there (lib/data.ts), which is not one. */
function finishOf(run: DashboardData['latestRun'] | undefined): string | null {
  return run?.finishedAt && run.finishedAt !== run.startedAt ? run.finishedAt : null;
}

/** Public scanner coverage. Solo's scores have a different producer, with no such counts: it says so in plain words. */
export function ScanCoverageLine({ data, className = '' }: { data: Pick<DashboardData, 'mode'> & { latestRun?: DashboardData['latestRun'] }; className?: string }) {
  const finished = data.mode === 'supabase' && data.latestRun?.coverage ? finishOf(data.latestRun) : null;
  return (
    <p className={`text-xs leading-relaxed text-ink-3 ${className}`} data-scan-coverage>
      {data.mode === 'supabase'
        ? scanCoverageText(data.latestRun?.coverage)
        : 'Solo scores its own list of names from daily prices.'}
      {finished ? <> Finished <LocalTime iso={finished} />.</> : null}
    </p>
  );
}
