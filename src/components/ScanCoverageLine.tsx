import { LocalTime } from '@/components/LocalTime';
import { scanCoverageText } from '@/lib/scan-coverage';
import type { DashboardData } from '@/types/scanner';

/** Public scanner coverage. Solo's scores have a different producer, with no such counts: it says so in plain words. */
export function ScanCoverageLine({ data, className = '' }: { data: Pick<DashboardData, 'mode'> & { latestRun?: DashboardData['latestRun'] }; className?: string }) {
  return (
    <p className={`text-xs leading-relaxed text-ink-3 ${className}`} data-scan-coverage>
      {data.mode === 'supabase'
        ? scanCoverageText(data.latestRun?.coverage)
        : 'Solo scores its own list of names from daily prices.'}
      {data.mode === 'supabase' && data.latestRun?.coverage && data.latestRun.finishedAt ? <> Finished <LocalTime iso={data.latestRun.finishedAt} />.</> : null}
    </p>
  );
}
