'use client';

import type { LabResult } from '@/lib/models/lab';
import { scoreColor } from './scale';

/**
 * DomainProfileBars - the average shape of the whole run across the 10 domains. For each domain it
 * averages the real score over the names that actually cover it, and shows how many of the surfaced
 * names carry that domain (coverage), so a domain that is strong-but-thinly-covered never reads the
 * same as a domain that is strong across the board. A domain covered by nobody is drawn as an explicit
 * gap, never a zero. This is the run's fingerprint: where the batch is strong, weak, or data-starved.
 */

export function DomainProfileBars({ results, focus = [] }: { results: LabResult[]; focus?: string[] }) {
  const ew = results.filter((r) => r.ew);
  if (!ew.length) return null;
  const order = ew[0].ew!.domains.map((d) => ({ key: d.key, label: d.label }));

  const rows = order.map((d) => {
    const covered = ew
      .map((r) => r.ew!.domains.find((x) => x.key === d.key))
      .filter((x) => x && x.coverage !== 'unavailable' && x.score != null) as { score: number }[];
    const avg = covered.length ? covered.reduce((s, x) => s + (x.score ?? 0), 0) / covered.length : null;
    return { ...d, avg, coveredCount: covered.length, total: ew.length };
  });

  return (
    <div className="space-y-2">
      {rows.map((r) => (
        // The name sits on its own line so a long one ("Technical structure") wraps instead of being cut.
        <div key={r.key}>
          <div className="flex items-baseline justify-between gap-2 text-small">
            <span className={`min-w-0 break-words ${focus.includes(r.key) ? 'font-semibold text-blue-info' : 'text-ink-2'}`}>{r.label}</span>
            <span className="shrink-0 font-mono text-ink-3">
              {r.avg != null ? Math.round(r.avg) : '-'}
              <span className="ml-2 text-ink-dim" title="names covering this domain">
                {r.coveredCount}/{r.total}
              </span>
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink/[0.06]">
            {r.avg != null ? (
              <div className="h-full rounded-full" style={{ width: `${Math.round(r.avg)}%`, backgroundColor: scoreColor(r.avg, 0.85) }} />
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
