import { scanCoverageText } from '@/lib/scan-coverage';
import type { DashboardData } from '@/types/scanner';

/** Public scanner coverage. Solo's daily-price universe has a different producer. */
export function ScanCoverageLine({ data, className = '' }: { data: Pick<DashboardData, 'mode'> & { latestRun?: DashboardData['latestRun'] }; className?: string }) {
  return (
    <p className={`text-xs leading-relaxed text-ink-3 ${className}`} data-scan-coverage>
      {data.mode === 'supabase'
        ? scanCoverageText(data.latestRun?.coverage)
        : 'Solo uses a separate daily-session list; its price-only count is unavailable.'}
    </p>
  );
}
