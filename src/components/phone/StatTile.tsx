import type { ReactNode } from 'react';

/**
 * Phone stat tile (phone standard section 5): eyebrow, one figure, one line of support. Never more
 * than two across, so the grid is fixed at two columns on a phone; four or more figures belong in a
 * list instead. The eyebrow is nowrap, so write it short enough for a 320px tile (about 14 characters).
 */
export function StatTileGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{children}</div>;
}

const TONE = { neutral: 'text-ink', positive: 'text-positive', negative: 'text-negative', accent: 'text-accent' } as const;

export function StatTile({
  eyebrow,
  value,
  sub,
  tone = 'neutral',
  loading = false,
}: {
  eyebrow: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: keyof typeof TONE;
  /** Phone standard 3a: until the data has arrived the figure is a skeleton, never a placeholder value. */
  loading?: boolean;
}) {
  return (
    <div className="terminal-panel flex min-w-0 flex-col rounded-cell px-3 py-2.5" aria-busy={loading || undefined}>
      <p className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-3">{eyebrow}</p>
      {loading ? (
        <>
          <span data-skeleton className="mt-1 block h-6 w-16 animate-pulse rounded bg-well" />
          <span className="sr-only">Loading</span>
        </>
      ) : (
        <>
          <p className={`mt-0.5 truncate font-mono text-xl font-semibold tabular-nums ${TONE[tone]}`}>{value}</p>
          {sub != null && <p className="truncate text-xs text-ink-3">{sub}</p>}
        </>
      )}
    </div>
  );
}
