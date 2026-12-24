import type { ScanHealth } from '@/app/api/health/scanner';
import { LocalTime } from '@/components/LocalTime';

const labels: Record<ScanHealth['status'], [string, string]> = {
  current: ['Current', 'Every enabled US name has a score for the latest completed hourly bar.'],
  delayed: ['Delayed', 'The scan is running behind the hourly schedule.'],
  stale: ['Stale', 'The scan or its prices are overdue.'],
  missing: ['Missing', 'There is too little saved data to check the scan.'],
  partial: ['Partial', 'The scan does not cover the full list at the same time.'],
  failed: ['Failed', 'The scan or the check of its saved scores failed.'],
  invalid: ['Unverified', 'The scan records disagree or cannot be verified.'],
  sample: ['Sample', 'Solo uses daily prices and labelled examples.'],
};

export function ScanHealthPanel({ scan }: { scan: ScanHealth }) {
  const [label, said] = labels[scan.status];
  const tooNew = scan.tooNew ?? 0;
  const message = scan.status === 'current' && tooNew
    ? 'Every US name with enough history has a score for the latest completed hourly bar.' : said;
  return (
    <section className="terminal-panel space-y-1 rounded-panel p-4" aria-label="US hourly scan">
      <h2 className="text-base font-semibold">US hourly scan · {label}</h2>
      <p className="text-sub text-ink-2">{message}</p>
      {scan.verifiedScores !== null && scan.enabled !== null && (
        <p className="text-sub text-ink-2">{scan.verifiedScores === 1 ? '1 score checked' : `${scan.verifiedScores} scores checked`}</p>
      )}
      {tooNew > 0 && scan.verifiedScores !== null && (
        <p className="text-sub text-ink-2">
          {tooNew === 1 ? '1 name is priced but too new to score yet.' : `${tooNew} names are priced but too new to score yet.`}
        </p>
      )}
      {scan.barAt && <p className="text-xs text-ink-3">Price bar opened <LocalTime iso={scan.barAt} /></p>}
      {scan.savedBarAt && <p className="text-xs text-ink-3">Last shared saved bar opened <LocalTime iso={scan.savedBarAt} />. The latest scan is incomplete.</p>}
      {scan.completedAt && <p className="text-xs text-ink-3">Run finished <LocalTime iso={scan.completedAt} /></p>}
      {scan.status !== 'sample' && <p className="text-xs text-ink-3">Checked <LocalTime iso={scan.checkedAt} /></p>}
      <p className="text-xs text-ink-3">This check excludes Australian quotes and annual reports.</p>
    </section>
  );
}
